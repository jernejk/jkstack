#!/usr/bin/env python3
"""Serve one live timeline read-only from an allow-list (Python stdlib only).

  python3 live/serve.py <timeline folder> [--port 8471] [--bind 127.0.0.1] [--page live-timeline.html] [--host NAME]

Only these paths answer:
  /  and  /<page>                            the page
  /live/events.json front.json pulse.json media.json   what the page reads (a ?query is ignored); never cached
  /live/media/<file>                         a picture, clip or sound that vault.py put there; clips can be sought (HTTP Range)
  /live/thumbs|full|shots/<file>             a picture: png, jpg, jpeg, webp or gif
  /live/front/<name>.html                    an html block, only inside the page's own sandboxed frame
A file name is plain: no folders, not starting with ".". Everything else is 404: the vault, the keeper's config, signals and
drafts, the scripts, the work's own files (so evidence links show but don't open), folder listings. GET and HEAD only.
The timeline folder is opened once, at start-up. Below it each path is opened one component at a time, never through a symlink,
and only a regular file answers, so replacing a folder with a link later changes nothing.
A request must name this machine: an IP address, localhost, *.ts.net, *.local, or a --host you add. That keeps a web page
elsewhere from reading the feed through a name it controls. Bind to loopback (the default). To see the page on your phone put
your own private route in front of it, for example `tailscale serve`; never one that is open to the internet.
"""
import argparse
import ipaddress
import os
import re
import socketserver
import stat
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

IMAGES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif"}
MEDIA = {**IMAGES, ".avif": "image/avif", ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".m4a": "audio/mp4",
         ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".flac": "audio/flac", ".aac": "audio/aac"}
NAME = r"[A-Za-z0-9][A-Za-z0-9._-]{0,150}"
SHOT, CLIP, OWN = re.compile(rf"/live/(thumbs|full|shots)/({NAME})"), re.compile(rf"/live/media/({NAME})"), re.compile(r"/live/front/([\w-]{1,80}\.html)")
DATA = ("events.json", "front.json", "pulse.json", "media.json")
FRAMED = ("default-src 'none'; img-src 'self' data:; media-src 'self' data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; "
          "base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts")
SAFE_OPEN = hasattr(os, "O_NOFOLLOW") and os.open in os.supports_dir_fd  # not on Windows: there the path is checked instead
CLOEXEC = getattr(os, "O_CLOEXEC", 0)


def page_name_ok(name):
    """The page-name rule init.py and serve.py share: one path component (no "/", no NUL) that ends in .html and does not
    start with ".". Spaces and other characters are fine ("Team Timeline.html"), as init.py has always allowed."""
    return (isinstance(name, str) and name.endswith(".html") and not name.startswith(".")
            and "/" not in name and "\0" not in name)


def image_route(path):
    """(parts under the timeline folder, content type) when the server answers this URL path as an image, else None.
    ingest.py asks the same question before it gives an image a `full` link."""
    m = SHOT.fullmatch(path)
    ext = Path(m[2]).suffix.lower() if m else ""
    return (["live", m[1], m[2]], IMAGES[ext]) if ext in IMAGES else None


def host_ok(value, extra=()):
    name = re.sub(r":\d+$", "", (value or "").strip().lower()).strip("[]")
    if name in ("localhost", *extra) or name.endswith((".ts.net", ".local", ".localhost")):
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


def open_root(folder):
    """The timeline folder, opened once: a directory descriptor, or on Windows its resolved path."""
    return os.open(folder, os.O_RDONLY | os.O_DIRECTORY | CLOEXEC) if SAFE_OPEN else Path(folder).resolve(strict=True)


def open_under(root, parts):
    """A descriptor for root/parts[0]/…/parts[-1] when it is a regular file reached without any symlink, else None."""
    if not SAFE_OPEN:
        try:
            path = root
            for part in parts:
                path = path / part
                if path.is_symlink():
                    return None
            return os.open(path, os.O_RDONLY | getattr(os, "O_BINARY", 0)) if path.resolve() == path and path.is_file() else None
        except OSError:
            return None
    fds, fd = [], None
    try:
        for part in parts[:-1]:
            fds.append(os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW | CLOEXEC, dir_fd=fds[-1] if fds else root))
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK | CLOEXEC, dir_fd=fds[-1] if fds else root)
        if stat.S_ISREG(os.fstat(fd).st_mode):
            fd, out = None, fd
            return out
        return None
    except OSError:
        return None
    finally:
        for d in fds + ([fd] if fd is not None else []):
            os.close(d)


def servable(folder, parts):
    """True when a server started on `folder` would answer the file at `parts` (same opens as a request)."""
    try:
        root = open_root(folder)
    except OSError:
        return False
    try:
        fd = open_under(root, parts)
        if fd is None:
            return False
        os.close(fd)
        return True
    finally:
        if SAFE_OPEN:
            os.close(root)


def span(header, size):
    """(first, last) for a single byte range, None when there is none to honour, False when it lies outside the file."""
    m = re.fullmatch(r"bytes=(\d*)-(\d*)", (header or "").strip())
    if not m or not (m[1] or m[2]):
        return None
    first, last = (int(m[1]), int(m[2]) if m[2] else size - 1) if m[1] else (max(0, size - int(m[2])), size - 1)
    return (first, min(last, size - 1)) if first <= last and first < size else False


class Handler(BaseHTTPRequestHandler):
    server_version = "live-timeline"
    sys_version = ""
    protocol_version = "HTTP/1.1"
    timeout = 30

    def route(self):
        path = unquote(urlsplit(self.path).path)
        page = self.server.page
        if path in ("/", "/" + page):
            return [page], "text/html; charset=utf-8", "no-cache"
        if path.startswith("/live/") and path[6:] in DATA:
            return ["live", path[6:]], "application/json; charset=utf-8", "no-store"
        img = image_route(path)
        if img:
            return img[0], img[1], "private, max-age=3600"
        m = CLIP.fullmatch(path)
        kind = MEDIA.get(Path(m[1]).suffix.lower()) if m else None
        if kind:
            return ["live", "media", m[1]], kind, "private, max-age=86400"
        m = OWN.fullmatch(path)
        return (["live", "front", m[1]], "text/html; charset=utf-8", "no-cache") if m else None

    def head(self, status, ctype, size, cache, **more):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for k, v in {"Content-Security-Policy": "frame-ancestors 'none'", "Cross-Origin-Resource-Policy": "same-origin", **{k.replace("_", "-"): v for k, v in more.items()}}.items():
            self.send_header(k, v)
        self.end_headers()

    def answer(self, body):
        hit = self.route() if host_ok(self.headers.get("Host"), self.server.hosts) else None
        fd = open_under(self.server.root, hit[0]) if hit else None
        if fd is None:
            self.head(404, "text/plain; charset=utf-8", 10, "no-store")
            if body:
                self.wfile.write(b"Not found\n")
            return
        with os.fdopen(fd, "rb") as f:
            size, (_, ctype, cache) = os.fstat(f.fileno()).st_size, hit
            more = {"Content-Security-Policy": FRAMED} if hit[0][1:2] == ["front"] else {}
            if hit[0][1:2] == ["media"]:
                more["Cross-Origin-Resource-Policy"] = "cross-origin"  # an html block has its own origin; the names carry a hash nobody can guess
            seek = ctype.startswith(("video/", "audio/"))
            part = span(self.headers.get("Range"), size) if seek else None
            if part is False:
                return self.head(416, ctype, 0, "no-store", Content_Range=f"bytes */{size}")
            first, last = part or (0, size - 1)
            if seek:
                more["Accept-Ranges"] = "bytes"
            if part:
                more["Content-Range"] = f"bytes {first}-{last}/{size}"
            left = last - first + 1
            self.head(206 if part else 200, ctype, left, cache, **more)
            if not body:
                return
            f.seek(first)
            while left > 0:
                block = f.read(min(left, 1 << 18))
                if not block:
                    self.close_connection = True  # the file shrank while it was read
                    return
                self.wfile.write(block)
                left -= len(block)

    def run(self, body):
        try:
            self.answer(body)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True

    def do_GET(self):
        self.run(True)

    def do_HEAD(self):
        self.run(False)

    def log_request(self, code="-", size="-"):
        path = urlsplit(self.path).path if isinstance(self.path, str) else "?"
        sys.stderr.write(f"{self.log_date_time_string()} {self.command} {path} {code}\n")
        sys.stderr.flush()


class Quiet(Handler):
    def log_request(self, code="-", size="-"):
        pass

    def log_message(self, format, *args):
        pass


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def server_bind(self):
        """Without the lookup of this machine's full name that HTTPServer adds: nothing needs it, and it can take half a minute on a Mac."""
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        """A browser that hangs up is no error worth a traceback."""
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def make(folder, page="live-timeline.html", port=8471, bind="127.0.0.1", hosts=(), quiet=False):
    """A server that is bound and checked but not started; watch.py runs one in a thread."""
    if not page_name_ok(page):
        raise ValueError(f"--page {page!r}: give one .html file name in the timeline folder (no folders, not starting with '.')")
    folder = Path(folder).expanduser().resolve()
    root = open_root(folder)
    for parts in ([page], ["live", "events.json"]):
        fd = open_under(root, parts)
        if fd is None:
            raise ValueError(f"{folder} has no {'/'.join(parts)} as a regular file (symlinks are not served)")
        os.close(fd)
    httpd = Server((bind, port), Quiet if quiet else Handler)
    httpd.root, httpd.page, httpd.hosts = root, page, tuple(h.lower() for h in hosts)
    return httpd


def start(*args, **kw):
    httpd = make(*args, quiet=True, **kw)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("folder")
    ap.add_argument("--port", type=int, default=8471)
    ap.add_argument("--bind", default="127.0.0.1")
    ap.add_argument("--page", default="live-timeline.html")
    ap.add_argument("--host", action="append", default=[], help="one more host name this server may be reached by")
    a = ap.parse_args()
    try:
        httpd = make(a.folder, a.page, a.port, a.bind, a.host)
    except (OSError, ValueError) as exc:
        sys.exit(str(exc))
    sys.stderr.write(f"serving {a.folder} on http://{a.bind}:{httpd.server_port}/\n")
    sys.stderr.flush()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
