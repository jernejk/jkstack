#!/usr/bin/env python3
"""Back up what a run makes, before something deletes it. No model, no network.

  python3 live/vault.py                       # list what is backed up, best first
  python3 live/vault.py add promo/trailer.mp4 --caption "First cut" --role result
  python3 live/vault.py show a012 a015        # copy to live/media so the page can use them
  python3 live/vault.py poster a012 37        # the frame at 37 s stands for the clip
  python3 live/vault.py sheet a003 a004 a009  # one contact sheet, so a model looks at one picture instead of many
  python3 live/vault.py pairs                 # the same view before and after, found by file name

live/vault/ is private: whole files, one folder per day, never served. live/media/ is what the page may show: scaled pictures,
clips a browser can play, posters and waveforms. record.py calls this for what the run shows, reports, looks at or writes in its
own folders, and for everything new in a watched one. On APFS, btrfs and XFS a backup is a copy-on-write clone and costs no space until the original changes.
Limits, in keeper/config.json under "record": "maxMb" {"image": 25, "video": 500, "audio": 200} for one file, "maxGb" 20 for all of them.
What a limit kept out is listed at the end of the first command.
"""
import argparse
import contextlib
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
import validate  # noqa: E402

WORK = HERE.parent
VAULT, MEDIA = HERE / "vault", HERE / "media"
MANIFEST, PUBLIC = VAULT / "manifest.json", HERE / "media.json"
KINDS = {"image": ("png", "jpg", "jpeg", "webp", "gif", "avif"), "video": ("mp4", "webm", "mov", "m4v"),
         "audio": ("wav", "mp3", "m4a", "ogg", "flac", "aac")}
KIND_OF = {ext: kind for kind, exts in KINDS.items() for ext in exts}
HOW = {"shown": 4, "reported": 3, "looked": 2, "made": 1}  # shown to the owner beats linked in a report beats seen by an agent
RESULT = re.compile(r"trailer|promo|teaser|final|release|showcase|recap|highlight|film|demo|share|cover|result", re.I)
SCRAP = re.compile(r"tmp|temp|cache|debug|scratch|test-results|diff|frame[-_]?\d|contact|sheet|probe|crop|zoom", re.I)
SIDE = [("before", re.compile(r"(^|[/_. -])(before|baseline|old|previous|orig(inal)?)([/_. -]|$)", re.I)),
        ("after", re.compile(r"(^|[/_. -])(after|fixed|new)([/_. -]|$)", re.I))]


def kind_of(path):
    return KIND_OF.get(Path(path).suffix.lower().lstrip("."))


def looks_right(path, kind):
    """True when the first bytes are those of a picture, a clip or a sound. A file's name proves nothing, and what is copied here may be shown."""
    with open(path, "rb") as f:
        b = f.read(16)
    box = b[4:8]
    if kind == "image":
        return b.startswith((b"\x89PNG", b"\xff\xd8\xff", b"GIF8")) or (b[:4] == b"RIFF" and b[8:12] == b"WEBP") or (box == b"ftyp" and b[8:12] in (b"avif", b"avis", b"mif1"))
    if kind == "video":
        return b.startswith(b"\x1aE\xdf\xa3") or box in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip")
    return b.startswith((b"ID3", b"OggS", b"fLaC", b"ADIF")) or (b[:4] == b"RIFF" and b[8:12] == b"WAVE") or box == b"ftyp" or (b[:1] == b"\xff" and b[1:2] >= b"\xe0")


def load():
    """The manifest. "rev" goes up with every change to an item; live/media.json says which rev it was made from."""
    return validate.kept(MANIFEST) or {"v": 1, "rev": 0, "items": []}


def shown():
    """live/media.json, what the page may show."""
    try:
        return json.loads(PUBLIC.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def behind(m):
    """True when something changed in the vault since the page's list was made, also when the pass that did it was killed."""
    return shown().get("rev") != m.get("rev", 0)


def save(m):
    validate.put(MANIFEST, json.dumps(m, ensure_ascii=False, indent=1) + "\n")


def clone(src, dst):
    """Copy-on-write where the filesystem can, a plain copy elsewhere. The copy takes its place when it is whole."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    new = dst.with_name(f".{secrets.token_hex(4)}-{dst.name}")
    flag = {"darwin": ["-c"], "linux": ["--reflink=auto"]}.get(sys.platform)
    try:
        if not flag or subprocess.run(["cp", *flag, str(src), str(new)], capture_output=True).returncode:
            shutil.copyfile(src, new)
        os.replace(new, dst)
    finally:
        new.unlink(missing_ok=True)


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def tool(name):
    return shutil.which(name)


def last_packet(path):
    """The length of a clip that says nothing about it, as those that a browser records."""
    run = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=60)
    return max((float(x) for x in re.findall(r"^\d+\.\d+", run.stdout, re.M)), default=0)


def probe(path, kind):
    """Size and length, when ffprobe is installed."""
    if not tool("ffprobe"):
        return {}
    run = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,pix_fmt:format=duration",
                          "-of", "json", str(path)], capture_output=True, text=True, timeout=60)
    try:
        data = json.loads(run.stdout)
    except ValueError:
        return {}
    out, streams = {}, data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if video:
        out.update(w=video.get("width"), h=video.get("height"), codec=video.get("codec_name"))
    if kind != "image":
        out["sec"] = round(float(data.get("format", {}).get("duration") or 0) or last_packet(path), 2)
        out["sound"] = any(s.get("codec_type") == "audio" for s in streams)
    return {k: v for k, v in out.items() if v is not None}


def score(item):
    """How likely the owner wants to see this one."""
    path = item["src"]
    s = 10 * HOW.get(item.get("how"), 1) + (8 if item.get("role") == "result" else 0)
    s += 7 if RESULT.search(Path(path).name) else 0
    s -= 9 if SCRAP.search(path) else 0
    s += {"video": 6, "audio": 2}.get(item["kind"], 0)
    return s


def side_of(path):
    """"before" or "after" when the file's name says so, or else its folder. A name with both words is a comparison: neither."""
    for part in reversed(Path(path).parts[-3:]):
        sides = [name for name, rx in SIDE if rx.search(part)]
        if sides:
            return sides[0] if len(sides) == 1 else None
    return None


SCREENS = [x for r in (16 / 9, 16 / 10, 3 / 2, 4 / 3, 844 / 390, 852 / 393, 932 / 430, 956 / 440, 667 / 375, 915 / 412, 800 / 360) for x in (r, 1 / r)]


def odd_one(m):
    """A test for pictures that no screen has the shape of: a contact sheet or a crop, not a frame of the thing itself. In a run of crops nothing is odd."""
    def screen(i):
        w, h = i.get("w") or 0, i.get("h") or 1
        return any(abs(w - h * r) <= max(1.5, w * .0025) for r in SCREENS)
    pictures = [i for i in m["items"] if i["kind"] == "image"]
    usual = sum(map(screen, pictures)) >= max(8, len(pictures) * .2)
    return lambda i: usual and i["kind"] == "image" and not screen(i)


def differ(a, b):
    """(how much two pictures differ, 0 to 255; how alike their composition is, 0 to 1), or None when nothing here can look at them.
    Same view and a big difference: worth a slider. A light design turned dark keeps its composition, so the sign of the correlation does not count."""
    def tiny(i):
        at = ["-ss", str(round((i.get("sec") or 0) * .4, 2))] if i["kind"] == "video" else []
        return subprocess.run(["ffmpeg", "-v", "error", "-nostdin", *at, "-i", str(VAULT / i["file"]), "-frames:v", "1", "-vf", "scale=48:27:flags=area,format=rgb24", "-f", "rawvideo", "-"],
                              capture_output=True, timeout=60).stdout
    if not tool("ffmpeg") or a["kind"] == "audio":
        return None
    x, y = tiny(a), tiny(b)
    if not x or len(x) != len(y):
        return 0, 0
    mx, my = sum(x) / len(x), sum(y) / len(y)
    spread = (sum((p - mx) ** 2 for p in x) * sum((q - my) ** 2 for q in y)) ** .5
    return round(sum(abs(p - q) for p, q in zip(x, y)) / len(x), 1), round(abs(sum((p - mx) * (q - my) for p, q in zip(x, y)) / spread), 2) if spread else 0


def pairs(m, most=8):
    """[(before, after)] of the same view: names that differ only in the word that says which is which, or one caption given to both.
    Names can lie, so the two must also look alike and yet have changed; a caption that somebody gave to both is believed.
    Single frames before contact sheets, then the pair that changed most to the eye. Measured once and kept in the manifest."""
    found, odd = {}, odd_one(m)
    for i in m["items"]:
        if i.get("side"):
            key = i["src"]
            for _, rx in SIDE:
                key = rx.sub(lambda hit: hit[1] + "*" + hit[hit.lastindex], key)
            key = f"caption {i['caption'].lower()}" if i.get("role") in ("before", "after") and i.get("caption") else re.sub(r"\.\w+$", "", key)
            found.setdefault((i["kind"], key), {})[i["side"]] = i
    both = [(x["before"], x["after"]) for x in found.values() if len(x) == 2]
    both.sort(key=lambda p: ((p[0].get("w"), p[0].get("h")) != (p[1].get("w"), p[1].get("h")), odd(p[1]), -max(HOW.get(x.get("how"), 1) for x in p), -p[1]["mtime"]))
    for a, b in [p for p in both if (p[1].get("versus") or [None])[0] != p[0]["id"]][:40]:
        b["versus"] = [a["id"], *(differ(a, b) or ())]
    seen = lambda p: (p[1].get("versus") or [None, 0, 0])[1:] or (9, 1)  # only names to go by
    alike = lambda p: seen(p)[1] >= .3
    both.sort(key=lambda p: (odd(p[1]), not alike(p), -seen(p)[0]))
    return [p for p in both if seen(p)[0] >= 4 and (alike(p) or p[1].get("role") == "after")][:most]


def add(path, how="made", t=None, lane=None, caption=None, role=None, cfg=None, m=None, final=False):
    """Back up one file. Returns its manifest item, or None when it is not media, is gone, or is over a limit (then m["left"] says so)."""
    cfg = cfg or {}
    src = Path(path).expanduser()
    src = src if src.is_absolute() else WORK / src
    kind = kind_of(src)
    if not kind or HERE in src.resolve().parents:
        return None
    try:
        stat = src.stat()
        if not stat.st_size or not looks_right(src, kind):
            return None
    except OSError:
        return None
    own = m is None
    m = load() if own else m
    key = str(src.resolve())

    def leave(why):
        m.setdefault("left", {})[key] = f"{why}, {size(stat.st_size)}"
        if own:
            save(m)

    limit = (cfg.get("maxMb") or {}).get(kind, {"image": 25, "video": 500, "audio": 200}[kind])
    if stat.st_size > limit * 1024 * 1024:
        return leave(f"larger than {limit} MB")
    same = [i for i in m["items"] if i["src"] == key]
    known = next((i for i in same if i["bytes"] == stat.st_size and i["mtime"] == int(stat.st_mtime)), None)
    if known is None:
        sha = digest(src)
        known = next((i for i in m["items"] if i["sha"] == sha), None)
    if known is None:
        room = cfg.get("maxGb", 20) * 1024 ** 3 - sum(i["bytes"] for i in m["items"])
        if stat.st_size > room and HOW.get(how, 1) < 3:
            return leave(f"no room under {cfg.get('maxGb', 20)} GB")
        num = 1 + max([int(i["id"][1:]) for i in m["items"]] or [0])
        made = datetime.fromtimestamp(stat.st_mtime, timezone.utc)
        name = re.sub(r"[^\w.-]+", "-", src.name)
        stored = Path(made.astimezone().strftime("%Y-%m-%d")) / f"{made.astimezone():%H%M}-a{num:03d}-{name}"
        clone(src, VAULT / stored)
        known = {"id": f"a{num:03d}", "kind": kind, "src": key, "file": stored.as_posix(), "sha": sha, "bytes": stat.st_size,
                 "mtime": int(stat.st_mtime), "made": made.isoformat(timespec="seconds"), "how": how, **probe(src, kind)}
        if same:
            known["of"], known["take"] = same[0].get("of", same[0]["id"]), len(same) + 1
        side = side_of(key)
        if side:
            known["side"] = side
        m["items"].append(known)
        m.get("left", {}).pop(key, None)
        was = None
    else:
        was = dict(known)
    if HOW.get(how, 1) > HOW.get(known.get("how"), 1):
        known["how"] = how
    for field, value in (("t", t), ("lane", lane), ("caption", caption), ("role", role)):
        if value and (field in ("caption", "role") or not known.get(field)):
            known[field] = value
    if role in ("before", "after"):
        known["side"] = role
    if final:
        known["final"] = True
    known["score"] = score(known) + (5 if known.get("final") else 0)
    if known != was:
        m["rev"] = m.get("rev", 0) + 1
    if own:
        save(m)
    return known


def ffmpeg(*args, timeout=600):
    return subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *map(str, args)],
                          capture_output=True, text=True, timeout=timeout)


def convert(dst, *args):
    """ffmpeg into a new file, which takes its place when it is whole. What broke off is no clip: the next pass tries again."""
    new = dst.with_name(f".{secrets.token_hex(4)}-{dst.name}")
    try:
        run = ffmpeg(*args, new)
        if run.returncode or not new.is_file() or not new.stat().st_size:
            raise OSError(f"ffmpeg made no {dst.name}: {run.stderr.strip()[-200:]}")
        os.replace(new, dst)
    finally:
        new.unlink(missing_ok=True)


def scaled(src, dst, width):
    """A JPEG no wider than width. ffmpeg first, macOS sips second."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    if tool("ffmpeg"):
        run = ffmpeg("-i", src, "-map_metadata", -1, "-frames:v", 1, "-vf", f"scale='min({width},iw)':-2:flags=lanczos,format=yuvj420p", "-q:v", 3, dst)  # without place and camera
        if run.returncode == 0 and dst.is_file():
            return True
    if tool("sips"):
        run = subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "82", "--resampleWidth", str(width), str(src), "--out", str(dst)],
                             capture_output=True)
        return run.returncode == 0 and dst.is_file()
    return False


def title_of(path):
    """A readable name from the file name: 'battles-7.jpg' -> 'Battles 7'; a bare number takes its folder's name first."""
    p = Path(path)
    words = re.sub(r"[-_.]+", " ", p.stem).strip()
    if not re.search(r"[a-z]{3}", words, re.I):
        words = re.sub(r"[-_.]+", " ", p.parent.name) + " " + words
    return (words[:1].upper() + words[1:])[:60].strip()


def still(src, out, sec, at=None):
    """A clip's poster: the second asked for, or the busiest of a few frames, so that no title card or black frame stands for it."""
    tries = [at] if at is not None else [round(sec * p, 2) for p in ((0.2, 0.35, 0.5, 0.65, 0.8) if sec > 3 else (0.4,))]
    best = None
    for n, t in enumerate(tries):
        shot = out.with_name(f".{out.stem}-{n}.jpg")
        run = ffmpeg("-ss", t, "-i", src, "-frames:v", 1, "-vf", "scale='min(960,iw)':-2", "-q:v", 3, shot)
        if run.returncode == 0 and shot.is_file() and (best is None or shot.stat().st_size > best.stat().st_size):
            best, shot = shot, best
        if shot is not None:
            shot.unlink(missing_ok=True)
    if best:
        os.replace(best, out)


def publish(item, clip_mb=60, hide=lambda v: v):
    """Make the web copies the page uses. Returns the public record, without any path from this machine or a denied word."""
    src, base = VAULT / item["file"], f"{item['id']}-{item['sha'][:8]}"
    out = {"id": item["id"], "kind": item["kind"], "t": item.get("t") or item["made"], "name": title_of(item["src"])}
    for k in ("lane", "caption", "role", "side", "of", "take", "w", "h", "sec", "sound", "how", "score", "final"):
        if item.get(k) is not None:
            out[k] = item[k]
    if item["kind"] == "image":
        full, thumb = MEDIA / f"{base}.jpg", MEDIA / f"{base}-s.jpg"
        if src.suffix.lower() == ".gif":
            full = MEDIA / f"{base}.gif"
            if not full.exists():
                clone(src, full)
        elif not full.exists() and not scaled(src, full, 2000):
            full = MEDIA / f"{base}{src.suffix.lower()}"
            clone(src, full)
        if not thumb.exists() and not scaled(src, thumb, 560):
            thumb = full
        out.update(src=f"live/media/{full.name}", thumb=f"live/media/{thumb.name}")
    elif item["kind"] == "video":
        clip, poster = MEDIA / f"{base}.mp4", MEDIA / f"{base}-s.jpg"
        plays = src.suffix.lower() in (".mp4", ".m4v") and item.get("codec") in ("h264", None) and item["bytes"] <= clip_mb * 1024 * 1024
        if not clip.exists():
            if plays or not tool("ffmpeg"):
                clone(src, clip)
            else:
                convert(clip, "-i", src, "-map_metadata", -1, "-vf", "scale='min(1280,iw)':-2,format=yuv420p", "-c:v", "libx264", "-crf", 25, "-preset", "veryfast",
                        "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart")
        if item.get("poster") is not None:
            poster = MEDIA / f"{base}-p{item['poster']:g}-s.jpg"
        if not poster.exists() and tool("ffmpeg"):
            still(src, poster, item.get("sec") or 0, item.get("poster"))
        out["src"] = f"live/media/{clip.name}"
        if poster.exists():
            out["thumb"] = f"live/media/{poster.name}"
    else:
        sound, wave = MEDIA / f"{base}.m4a", MEDIA / f"{base}-s.png"
        if src.suffix.lower() in (".mp3", ".m4a") or not tool("ffmpeg"):
            sound = MEDIA / f"{base}{src.suffix.lower()}"
            if not sound.exists():
                clone(src, sound)
        elif not sound.exists():
            convert(sound, "-i", src, "-c:a", "aac", "-b:a", "160k")
        if not wave.exists() and tool("ffmpeg"):
            with contextlib.suppress(OSError):  # it plays without its picture, too
                convert(wave, "-i", src, "-filter_complex", "aformat=channel_layouts=mono,showwavespic=s=960x160:colors=#8a93a6:scale=cbrt", "-frames:v", 1)
        out["src"] = f"live/media/{sound.name}"
        if wave.exists():
            out["thumb"] = f"live/media/{wave.name}"
    return hide(out)


class Lost(ValueError):
    """Files that somebody asked for and that could not be prepared for the page."""


def refresh(m, want=(), auto=24, clip_mb=60, hide=None, need=()):
    """Write live/media.json: every wanted id, then the best of the rest that the owner was shown or a report links."""
    MEDIA.mkdir(parents=True, exist_ok=True)
    hide = hide or validate.hider(validate.config())
    by_id, old = {i["id"]: i for i in m["items"]}, {i["id"]: i for i in shown().get("items") or []}
    best = sorted((i for i in m["items"] if HOW.get(i.get("how"), 1) >= 3 or i.get("final")), key=lambda i: (-i.get("score", 0), i["made"]))
    twins, odd = pairs(m, 3), odd_one(m)
    mate = {i["id"]: twin["id"] for a, b in twins for i, twin in ((a, b), (b, a))}
    ids = [i for i in dict.fromkeys([*want, *old, *mate, *(i["id"] for i in best[:auto])]) if i in by_id]
    items = []
    for i in ids:
        try:
            items.append({**publish(by_id[i], clip_mb, hide), **({"mate": mate[i]} if i in mate else {}), **({"odd": True} if odd(by_id[i]) else {})})
        except (OSError, subprocess.SubprocessError):
            if i in old:
                items.append(hide(old[i]))
    lost = [i for i in need if i not in {x["id"] for x in items}]
    if lost:  # before the list is written, so that nothing new reaches the page
        raise Lost(", ".join(lost))
    items.sort(key=lambda i: i["t"])
    save(m)  # with the pairs it measured
    validate.put(PUBLIC, json.dumps({"v": 1, "rev": m.get("rev", 0), "backedUp": len(m["items"]), "items": items}, ensure_ascii=False, indent=1) + "\n")
    return items


def sheet(ids, out, cols=4, cell=420):
    """One labelled contact sheet. Reading it costs a model about as much as reading one picture."""
    m = {i["id"]: i for i in load()["items"]}
    tiles = []
    for i in ids[:cols * 5]:
        item = m.get(i)
        if not item or item["kind"] == "audio" or not tool("ffmpeg"):
            continue
        src = VAULT / item["file"]
        tile = Path(out).parent / f".tile-{i}.jpg"
        tile.parent.mkdir(parents=True, exist_ok=True)
        at = ["-ss", str(round((item.get("sec") or 0) * 0.4, 2))] if item["kind"] == "video" else []
        run = ffmpeg(*at, "-i", src, "-frames:v", 1, "-vf",
                     f"scale={cell}:{int(cell * .62)}:force_original_aspect_ratio=decrease,pad={cell}:{int(cell * .62)}:(ow-iw)/2:(oh-ih)/2:color=0x11141b", tile)
        if run.returncode == 0:
            tiles.append((i, tile))
    if not tiles:
        return []
    inputs = [x for _, tile in tiles for x in ("-i", tile)]
    rows = (len(tiles) + cols - 1) // cols
    place = "|".join(f"{(n % cols) * (cell + 6)}_{(n // cols) * (int(cell * .62) + 6)}" for n in range(len(tiles)))
    chain = f"{''.join(f'[{n}:v]' for n in range(len(tiles)))}xstack=inputs={len(tiles)}:layout={place}:fill=0x2b3342" if len(tiles) > 1 else "[0:v]null"
    run = ffmpeg(*inputs, "-filter_complex", chain, "-frames:v", 1, "-q:v", 4, out)
    for _, tile in tiles:
        tile.unlink(missing_ok=True)
    return [[i for i, _ in tiles[r * cols:(r + 1) * cols]] for r in range(rows)] if run.returncode == 0 else []


def size(n):
    return f"{n / 1024 ** 2:.1f} MB" if n > 900000 else f"{n / 1024:.0f} KB"


def line(i):
    dims = f"{i['w']}×{i['h']}" if i.get("w") else ""
    extra = " ".join(filter(None, [dims, f"{i['sec']:.0f} s" if i.get("sec") else "", i.get("how"), i.get("side"), f"take {i['take']}" if i.get("take") else "",
                                   "final" if i.get("final") else ""]))
    return f"{i['id']}  {i.get('score', 0):>3}  {(i.get('t') or i['made'])[:16]}  {i['kind']:<5} {extra}  {i.get('lane') or ''}  {i.get('caption') or Path(i['src']).name}"


def change(a):
    """The commands that write."""
    if a.cmd == "add":
        for path in a.paths:
            item = add(path, how="shown", caption=a.caption, role=a.role, lane=a.lane, cfg=validate.config().get("record"))
            print(line(item) if item else f"skipped {path}: not a picture, clip or sound, missing, empty or over the size limit")
        refresh(load())
    elif a.cmd == "poster":
        m = load()
        item = next((i for i in m["items"] if i["id"] == a.id and i["kind"] == "video"), None)
        if not item:
            sys.exit(f"no clip {a.id}")
        item["poster"] = a.sec
        m["rev"] = m.get("rev", 0) + 1
        refresh(m, [a.id])
        print(f"{a.id} now shows its frame at {a.sec:g} s")
    else:
        there = {i["id"] for i in refresh(load(), a.ids)}
        print("on the page:", " ".join(i for i in a.ids if i in there) or "none")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd")
    p = sub.add_parser("add")
    p.add_argument("paths", nargs="+")
    p.add_argument("--caption")
    p.add_argument("--role", choices=["result", "before", "after", "progress", "evidence"])
    p.add_argument("--lane")
    p = sub.add_parser("poster")
    p.add_argument("id")
    p.add_argument("sec", type=float)
    p = sub.add_parser("show")
    p.add_argument("ids", nargs="+")
    p = sub.add_parser("sheet")
    p.add_argument("ids", nargs="+")
    p.add_argument("--out", default=str(HERE / "keeper/sheet.jpg"))
    sub.add_parser("pairs")
    p = sub.add_parser("list")
    p.add_argument("--all", action="store_true")
    a = ap.parse_args()
    if a.cmd in ("add", "poster", "show"):
        import record
        with record.alone():  # the watcher may be in the middle of a pass
            change(a)
    elif a.cmd == "pairs":
        for x, y in pairs(load(), 40):
            print(line(x), "\n" + line(y), "\n")
    elif a.cmd == "sheet":
        for row in sheet(a.ids, a.out):
            print("  ".join(row))
        print(a.out)
    else:
        m = load()
        items = sorted(m["items"], key=lambda i: (-i.get("score", 0), i["made"]))
        for i in items if getattr(a, "all", False) else items[:40]:
            print(line(i))
        print(f"{len(items)} files, {size(sum(i['bytes'] for i in items))} in {VAULT}")
        for path, why in list(m.get("left", {}).items())[:20]:
            print(f"left out ({why}): {path}")


if __name__ == "__main__":
    main()
