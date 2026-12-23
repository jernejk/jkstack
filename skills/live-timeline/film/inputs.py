"""Read the three permitted kinds of local input: validated feed, selected pixels, optional PCM."""
import hashlib
import io
import json
import os
import re
import stat
import struct
import sys
import wave
import zlib
from pathlib import Path, PureWindowsPath

# Import the packaged validator, never Python from the run.
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "scripts"))
import validate
from export_visibility import public, unsaid, visible_events

MIB = 1024 * 1024


class Refused(ValueError):
    """Fixed messages only. CLI errors must never echo input fields or denied terms."""


def sha(data):
    return hashlib.sha256(data).hexdigest()


def local(path):
    """Fail closed on ambiguous names, network paths, traversal and existing redirects."""
    path = Path(path)
    win = PureWindowsPath(path)
    if (win.drive.startswith("\\") or ".." in win.parts or (win.drive and not win.root)
            or (os.name != "nt" and ("\\" in str(path) or win.drive or str(path).startswith("//")))):
        raise Refused("Use direct local paths without traversal or network shares.")
    target = path.absolute()
    for part in reversed([target, *target.parents]):
        if part.name and (part.name.endswith((" ", ".")) or ":" in part.name
                          or re.fullmatch(r"(?i)(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?", part.name)):
            raise Refused("Reserved or ambiguous filename.")
        try:
            info = part.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise Refused("Use direct paths without links or junctions.")
    return target


def file_path(path, limit):
    path = local(path)
    info = path.stat()
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or not 0 < info.st_size <= limit:
        raise Refused("Expected a bounded, nonempty regular file without hard links.")
    return path


def new_folder(path, *protected):
    path = local(path)
    if path.exists() or not path.parent.is_dir() or any(path.is_relative_to(p) for p in protected):
        raise Refused("Choose a new directory outside the run and review, under an existing parent.")
    return path


def feed(root, title):
    live = local(root) / "live"
    source = file_path(live / "events.json", 32 * MIB)
    config = file_path(live / "keeper/config.json", MIB)
    cfg = json.loads(config.read_bytes())
    deny = cfg.get("deny") or {}
    if deny.get("wordsFile") or deny.get("wordsFromDirs"):
        raise Refused("External deny sources cannot be followed. Use a vetted offline copy with inline deny phrases.")
    state = live / "keeper/record.json"
    try:
        marked = not os.path.lexists(state) or validate.marked(json.loads(file_path(state, 64 * MIB).read_bytes()))
    except ValueError:
        marked = False
    if not marked:
        raise Refused("The record of this run is damaged or from an earlier version, so nobody can say which words were copied from messages. Record it anew.")
    errors, _, data = validate.check(source, cfg)
    if errors or data.get("schema") != 2 or not isinstance(data.get("run"), dict):
        raise Refused("Feed validation failed. Inspect schema 2 and the deny rules locally.")
    # The cover is the sole editorial text that did not pass through validate.check.
    if validate.denied(title, cfg):
        raise Refused("The editorial title contains denied text.")
    return data


def still(data):
    """Accept only bounded static PNG/JPEG. Check dimensions before browser decode."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        if len(data) < 33 or data[8:16] != b"\0\0\0\x0dIHDR":
            raise Refused("Invalid or animated PNG.")
        pos, pixels = 8, False
        while pos + 12 <= len(data):
            size, kind = struct.unpack_from(">I4s", data, pos)
            end = pos + 8 + size
            if (end + 4 > len(data) or kind == b"acTL" or (kind == b"IHDR" and pos != 8)
                    or zlib.crc32(data[pos+4:end]) != struct.unpack_from(">I", data, end)[0]):
                raise Refused("Invalid or animated PNG.")
            pixels |= kind == b"IDAT" and size > 0
            pos = end + 4
            if kind == b"IEND":
                if size or pos != len(data) or not pixels:
                    raise Refused("Invalid or animated PNG.")
                break
        else:
            raise Refused("Invalid or animated PNG.")
        w, h = struct.unpack(">II", data[16:24])
        mime = "image/png"
    elif data[:2] == b"\xff\xd8":
        pos = 2
        while pos + 9 <= len(data) and data[pos] == 255:
            kind = data[pos + 1]
            size = int.from_bytes(data[pos + 2:pos + 4], "big")
            if kind in (192, 193, 194):
                h, w = struct.unpack(">HH", data[pos + 5:pos + 9])
                break
            if size < 2 or kind in (217, 218):
                raise Refused("Invalid JPEG.")
            pos += size + 2
        else:
            raise Refused("Missing JPEG dimensions.")
        mime = "image/jpeg"
    else:
        raise Refused("Choose a static PNG or JPEG.")
    if min(w, h) < 1 or max(w, h) > 8192 or w * h > 16_000_000:
        raise Refused("Image exceeds the pixel limit.")
    return {"sha256": sha(data), "type": mime, "width": w, "height": h}


def images(root, events, choices):
    """Require the exact file and event twice. A feed alone grants no file access."""
    selected, pixels = {}, {}
    for choice in choices:
        eid, _, relative = choice.partition("=")
        event = events.get(eid)
        if (not event or eid in selected or not validate.safe_image_path(relative)
                or not re.fullmatch(r"[a-zA-Z0-9_.\-/]+", relative)
                or any(not p or p.startswith(".") or p.lower() in ("keeper", "private")
                       for p in relative.split("/"))
                or Path(relative).suffix.lower() not in (".jpg", ".jpeg", ".png")):
            raise Refused("Use one exact, safe EVENT=relative/file.png per selected event.")
        fields = [(i, field) for i, image in enumerate(event.get("images", []))
                  for field in ("path", "full") if image.get(field) == relative and public(image)]
        if not fields:
            raise Refused("Approved file must match an image on this selected event.")
        path = file_path(root / relative, 8 * MIB)
        if not path.resolve().is_relative_to(root.resolve()) or validate.private_path(path, root):
            raise Refused("Image leaves the run or enters private storage.")
        raw = path.read_bytes()
        info = still(raw)
        index, field = fields[0]
        selected[eid] = {**info, "index": index, "field": field, "selection": sha(relative.encode())}
        pixels[info["sha256"]] = raw
        if sum(map(len, pixels.values())) > 32 * MIB:
            raise Refused("Select at most 32 MiB of images per film.")
    return selected, pixels


def narration(path, seconds):
    if not path:
        return None, None
    asset = file_path(path, 64 * MIB)
    if asset.suffix.lower() != ".wav":
        raise Refused("Narration must be a reviewed PCM WAV.")
    raw = asset.read_bytes()
    with wave.open(io.BytesIO(raw)) as f:
        count, rate, channels = f.getnframes(), f.getframerate(), f.getnchannels()
        if (not 8000 <= rate <= 96000 or channels not in (1, 2) or f.getsampwidth() != 2
                or f.getcomptype() != "NONE" or not 0 < count <= rate * seconds):
            raise Refused("Use 16-bit PCM mono/stereo narration no longer than this cut.")
        pcm = f.readframes(count)
        if len(pcm) != count * channels * 2:
            raise Refused("Truncated narration.")
        return {"sha256": sha(raw), "rate": rate, "channels": channels, "samples": count}, pcm
