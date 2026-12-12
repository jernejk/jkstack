#!/usr/bin/env python3
"""Plan a private timeline documentary. Proof or encode only the exact reviewed edit."""
import argparse
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

sys.dont_write_bytecode = True

from inputs import MIB, Refused, feed, file_path, local, new_folder, sha
from story import build, catalog, documents, selection


def arguments():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    commands = parser.add_subparsers(dest="command", required=True)
    for cmd, help_text in (("plan", "write a review packet using Python only"),
                           ("proof", "draw midpoint JPEGs of the approved cut"),
                           ("render", "encode the approved MP4, poster and QA sheets")):
        sub = commands.add_parser(cmd, help=help_text, allow_abbrev=False)
        sub.add_argument("run", type=Path, help="trusted work folder containing live/")
        sub.add_argument("cut", type=Path, help="private review folder, new for plan")
        sub.add_argument("--image", action="append", default=[], metavar="EVENT=PATH",
                         help="approve one exact feed-relative PNG/JPEG (repeat on each command)")
        sub.add_argument("--narration", type=Path, help="approved 16-bit PCM WAV (repeat on each command)")
        if cmd != "plan":
            sub.add_argument("output", type=Path, help="fresh directory outside the run and review")
            sub.add_argument("--approve", required=True, metavar="SHA256", help="digest printed by plan")
            continue
        sub.add_argument("--title", default="Field notes", help="public cover title, at most 42 characters")
        sub.add_argument("--event", action="append", default=[], help="select only these event IDs, repeatable")
        sub.add_argument("--limit", type=int, default=8, help="automatic event cap, 2–16")
        sub.add_argument("--measure", action="append", default=[], help="exact metric name, up to four")
        sub.add_argument("--unlinked", action="store_true", help="also include readings without an event")
        sub.add_argument("--chapters", action="store_true", help="include source chapter titles")
        sub.add_argument("--summaries", action="store_true", help="include selected event summaries")
        sub.add_argument("--score", action="store_true", help="synthesize original stereo music locally")
        sub.add_argument("--portrait", action="store_true", help="compose for 1080 × 1920")
        sub.add_argument("--synthetic", action="store_true", help="label every frame as synthetic")
        sub.add_argument("--hold", type=int, default=0, help="add 0–5 seconds to each shot")
    return parser.parse_args()


def approval(packet):
    return sha(b"".join(sha(data).encode() for data in packet.values()))


def main(args):
    run = local(args.run)
    if args.command == "plan":
        cut = new_folder(args.cut, run)
        data = feed(run, args.title)
        chosen = selection(catalog(data)[0], args.event, args.limit)
        recipe = {k: getattr(args, k) for k in (
            "title", "chapters", "summaries", "score", "portrait", "synthetic", "unlinked", "hold")}
        recipe.update(picks=[e["_index"] for e in chosen], measures=args.measure)
        edit, _, _ = build(data, run, recipe, args.image, args.narration)
        packet = documents(edit)
        cut.mkdir(mode=0o700)
        for name, raw in packet.items():
            with (cut / name).open("xb") as out:
                out.write(raw)
        print(f"{len(edit['shots'])} shots, {edit['frames'] // edit['fps']} seconds. Read review.txt and edit.json.")
        print("After reviewing all text, pixels and audio, use --approve " + approval(packet))
        return

    cut = local(args.cut)
    dest = new_folder(args.output, run, cut)
    packet = {name: file_path(cut / name, MIB).read_bytes()
              for name in ("edit.json", "review.txt", "captions.vtt")}
    if args.approve != approval(packet):
        raise Refused("Approval does not match the exact review packet.")
    recipe = json.loads(packet["edit.json"])["recipe"]
    data = feed(run, recipe["title"])
    edit, pixels, pcm = build(data, run, recipe, args.image, args.narration)
    if packet != documents(edit):
        raise Refused("Sources, assets, renderer or decisions changed. Make and review a new plan.")
    from media import produce
    produce(dest, edit, pixels, pcm, packet["captions.vtt"], args.command == "proof")
    print("Proof sheets ready." if args.command == "proof" else "Verified timeline.mp4, poster, captions and QA.")


if __name__ == "__main__":
    try:
        main(arguments())
    except Refused as exc:
        sys.exit("Film stopped. " + str(exc))
    except (OSError, ValueError, TypeError, IndexError, AttributeError, KeyError, ArithmeticError, RuntimeError,
            EOFError, re.error, wave.Error, subprocess.SubprocessError):
        sys.exit("Film stopped. Check local paths, valid inputs, tool availability and free space.")
