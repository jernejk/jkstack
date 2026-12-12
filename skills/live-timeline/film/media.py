"""Local media stage. Only imported after the reviewed edit has been rebuilt and matched."""
import base64
import json
import math
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from inputs import HERE, Refused


def tool(name):
    exe = shutil.which(name)
    if not exe:
        raise Refused(f"Missing local {name}. No tools were installed.")
    return str(Path(exe).absolute())


def execute(command, cwd, payload=None):
    proc = subprocess.run(command, cwd=cwd, input=payload, capture_output=True, timeout=1800)
    if proc.returncode:
        if "render.cjs" in str(command):
            problem = re.search(rb"layout exceeds shot \d+", proc.stderr)
            if problem:
                raise Refused(problem[0].decode() + ". Use shorter text or a different cut.")
            raise Refused("Local renderer failed. Check Node Playwright, Chromium, image decoding and FFmpeg.")
        raise Refused("Media processing failed. Check local FFmpeg/ffprobe and disk space.")
    return proc


def ffmpeg(folder, *options, meter=False):
    return execute([tool("ffmpeg"), "-hide_banner", "-nostdin", "-n", "-v", "info" if meter else "error",
                    "-filter_threads", "1", "-filter_complex_threads", "1", "-threads", "2", *options], folder)


def chapters(edit, folder):
    cuts = []
    for s in edit["shots"]:
        if cuts and cuts[-1]["part"] == s["part"]:
            continue
        name = s["chapter"] or f"Part {s['part']:02}"
        cuts.append({"part": s["part"], "start": s["start"] if cuts else 0, "name": name})
    # Cover belongs to part one, including on players that collapse very short chapters.
    cuts = cuts[1:]
    cuts[0]["start"] = 0
    text = ";FFMETADATA1\n"
    for i, cut in enumerate(cuts):
        end = cuts[i + 1]["start"] if i + 1 < len(cuts) else edit["frames"]
        name = re.sub(r"([\\=;#])", r"\\\1", cut["name"])
        text += f"[CHAPTER]\nTIMEBASE=1/{edit['fps']}\nSTART={cut['start']}\nEND={end}\ntitle={name}\n"
    (folder / "parts.txt").write_text(text, encoding="utf-8", newline="\n")
    return cuts


def sound(folder, edit, pcm):
    seconds = edit["frames"] // edit["fps"]
    inputs, graph, tracks = [], [], []
    if edit["recipe"]["score"]:
        inputs += ["-f", "f32le", "-ar", "48000", "-ac", "2", "-i", "score.f32"]
        graph.append("[0:a]volume=" + ("0.16" if pcm else "1") + "[music]")
        tracks.append("[music]")
    if pcm:
        (folder / "voice.pcm").write_bytes(pcm)
        info = edit["narration"]
        inputs += ["-f", "s16le", "-ar", str(info["rate"]), "-ac", str(info["channels"]), "-i", "voice.pcm"]
        graph.append(f"[{len(tracks)}:a]highpass=f=65,loudnorm=I=-19:TP=-3:LRA=10,aresample=48000,"
                     f"aformat=channel_layouts=stereo,apad=whole_dur={seconds}[voice]")
        tracks.append("[voice]")
    if not tracks:
        return False
    graph.append("".join(tracks) + f"amix=inputs={len(tracks)}:normalize=0:duration=longest,atrim=duration={seconds}[mix]")
    ffmpeg(folder, *inputs, "-filter_complex", ";".join(graph), "-map", "[mix]", "-ar", "48000",
           "-ac", "2", "-c:a", "pcm_f32le", "-threads", "1", "mix.wav")
    norm = "loudnorm=I=-17:TP=-2.5:LRA=10"
    stats = ffmpeg(folder, "-i", "mix.wav", "-af", norm + ":print_format=json",
                   "-f", "null", "-", meter=True).stderr.decode(errors="replace")
    measured = json.loads(stats[stats.rfind("{"):stats.rfind("}") + 1])
    if not all(math.isfinite(float(v)) for k, v in measured.items() if k.startswith("input_")):
        raise Refused("Silent or unmeasurable soundtrack.")
    params = (f":measured_I={measured['input_i']}:measured_LRA={measured['input_lra']}"
              f":measured_TP={measured['input_tp']}:measured_thresh={measured['input_thresh']}"
              f":offset={measured['target_offset']}:linear=true")
    ffmpeg(folder, "-i", "mix.wav", "-af", norm + params + ",aresample=48000", "-t", str(seconds),
           "-map_metadata", "-1", "-ar", "48000", "-c:a", "aac", "-b:a", "224k", "-threads", "1", "mix.m4a")
    return True


def inspect(folder, edit, has_audio, cuts):
    path = "timeline.mp4"
    meta = json.loads(execute([tool("ffprobe"), "-v", "error", "-show_streams", "-show_chapters",
                               "-show_format", "-of", "json", path], folder).stdout)
    video = next(t for t in meta["streams"] if t["codec_type"] == "video")
    audio = [t for t in meta["streams"] if t["codec_type"] == "audio"]
    duration = edit["frames"] / edit["fps"]
    with (folder / path).open("rb") as first:
        header = first.read(1024 * 1024)
    if (video["codec_name"] != "h264" or video["pix_fmt"] != "yuv420p"
            or [video["width"], video["height"]] != edit["size"]
            or int(video["nb_frames"]) != edit["frames"] or video["avg_frame_rate"] != str(edit["fps"]) + "/1"
            or not 0 < header.find(b"moov") < header.find(b"mdat")
            or len(meta["chapters"]) != len(cuts)
            or any(c.get("tags", {}).get("title") != cut["name"]
                   or abs(float(c["start_time"]) - cut["start"] / edit["fps"]) > .01
                   for c, cut in zip(meta["chapters"], cuts))
            or len(audio) != int(has_audio)
            or any(t["codec_name"] != "aac" or abs(float(t["duration"]) - duration) > .05 for t in audio)):
        raise Refused("Encoded streams, chapter times, fast start or duration failed verification.")
    report = {"video": "H.264 yuv420p", "fastStart": True, "fps": edit["fps"], "frames": edit["frames"],
              "seconds": duration, "size": edit["size"], "audio": "silent", "parts": len(cuts)}
    if has_audio:
        log = ffmpeg(folder, "-i", path, "-map", "0:a", "-af", "ebur128=peak=true", "-f", "null", "-",
                     meter=True).stderr.decode(errors="replace")
        lufs = float(re.findall(r"\bI:\s+([-\d.]+) LUFS", log)[-1])
        peak = float(re.findall(r"Peak:\s+([-\d.]+) dBFS", log)[-1])
        report.update(audio="AAC stereo 48 kHz", integratedLUFS=lufs, truePeakDBTP=peak)
        if peak > -1.5 or not -21 <= lufs <= -15:
            raise Refused("Audio level outside the review range. Check the narration mix.")
    raw = sheets(folder, edit)
    stride = 96 * 54
    flat, frozen, longest, prev, motion = [], 0, 0, None, []
    for i in range(0, len(raw), stride):
        frame = raw[i:i + stride]
        if max(frame) - min(frame) < 22:
            flat.append(i // stride)
        if prev:
            delta = sum(abs(a - b) for a, b in zip(prev, frame)) / stride
            motion.append(delta)
            frozen = frozen + 1 if delta < .025 else 0
            longest = max(longest, frozen)
        prev = frame
    if len(raw) != edit["frames"] * stride or flat or longest >= 2 * edit["fps"]:
        raise Refused("Frame scan found flat, missing or frozen pictures.")
    report.update(flatFrames=len(flat), longestNearStillFrames=longest,
                  meanFrameChange=round(sum(motion) / len(motion), 3))
    return report


def sheets(folder, edit):
    """Decode the delivery once. Split midpoint frames off the full motion scan."""
    mids = [s["start"] + s["frames"] // 2 for s in edit["shots"]]
    frames = "+".join(f"eq(n\\,{n})" for n in mids)
    graph = ["[0:v]split[all][stills]", "[all]scale=96:54,format=gray[scan]",
             f"[stills]select={frames},split[s390][s844]"]
    outputs = []
    for w in (390, 844):
        cols = (4 if edit["recipe"]["portrait"] else 2) if w == 390 else 2
        rows = math.ceil(len(mids) / cols)
        graph.append(f"[s{w}]scale={w}:-2,tile={cols}x{rows}:padding=4:color=0x131c2a[out{w}]")
        outputs += ["-map", f"[out{w}]", "-frames:v", "1", "-q:v", "2",
                    "-threads", "1", "-update", "1", f"sheet-{w}.jpg"]
    return ffmpeg(folder, "-i", "timeline.mp4", "-filter_complex", ";".join(graph), *outputs,
                  "-map", "[scan]", "-threads", "1", "-f", "rawvideo", "-").stdout


def produce(dest, edit, pixels, pcm, captions, proof):
    node = tool("node")
    encoder = None if proof else tool("ffmpeg")
    if not proof:
        tool("ffprobe")
    payload = json.dumps({"edit": edit, "proof": proof, "ffmpeg": encoder,
                          "images": {k: base64.b64encode(v).decode("ascii") for k, v in pixels.items()}}).encode()
    # Work in a private sibling. A failed encode never touches an existing delivery.
    with tempfile.TemporaryDirectory(prefix=".film-", dir=dest.parent) as tmp:
        folder = Path(tmp)
        execute([node, str(HERE / "render.cjs")], folder, payload)
        if proof:
            outputs = sorted(folder.glob("shot-*.jpg"))
            if len(outputs) != len(edit["shots"]):
                raise Refused("Proof is incomplete.")
        else:
            cuts = chapters(edit, folder)
            audio = sound(folder, edit, pcm)
            mix = ["-i", "mix.m4a", "-map", "0:v", "-map", "2:a"] if audio else ["-map", "0:v"]
            # Import only the locally generated chapter file. A blanket -map_metadata -1
            # also removes chapter titles in some FFmpeg versions.
            ffmpeg(folder, "-i", "picture.mp4", "-f", "ffmetadata", "-i", "parts.txt", *mix,
                   "-map_metadata", "1", "-map_metadata:s", "-1", "-map_chapters", "1",
                   "-c", "copy", "-movflags", "+faststart",
                   "-fflags", "+bitexact", "timeline.mp4")
            qa = inspect(folder, edit, audio, cuts)
            (folder / "qa.json").write_text(json.dumps(qa, indent=2) + "\n", encoding="utf-8")
            (folder / "captions.vtt").write_bytes(captions)
            outputs = [folder / p for p in ("poster.jpg", "qa.json", "sheet-390.jpg", "sheet-844.jpg",
                                            "captions.vtt", "timeline.mp4")]
        dest.mkdir(mode=0o700)
        for source in outputs:
            with source.open("rb") as src, (dest / source.name).open("xb") as target:
                shutil.copyfileobj(src, target)
