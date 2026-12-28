#!/usr/bin/env python3
"""
Edit mode: the site on your own computer, with drag and drop.

    python3 tools/edit.py

Opens http://localhost:8000 in the browser with an extra "Edit" button. In edit mode you
drag a project's pictures into order, in and out of carousels, and drag the categories
into order. Save renames the actual files and folders ("01 name.jpg", "02 name.jpg" ...)
and rebuilds the site's data and pages. Nothing here is part of the public site: the
editor only exists while this script runs, and only this computer can reach it.

Stop it with Ctrl+C. Options: --port 8001, --no-open
"""
import http.server
import json
import mimetypes
import os
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import sheet_to_json as sheet  # noqa: E402

ROOT = sheet.ROOT
EDITOR = Path(__file__).resolve().parent / "editor"
LOG = Path(__file__).resolve().parent / "rename-log.txt"
MEDIA_EXT = sheet.IMAGE_EXT | sheet.VIDEO_EXT
lock = threading.Lock()
REMOVED = ".removed"  # hidden folder inside the media folder, for pictures deleted in edit mode
undo_stack = []      # one entry per save: {"moves": [(old, new)], "categories": old data/categories.json or None, "display": [(file, old text, new text)]}


class Problem(Exception):
    """Something the person should read; nothing has been changed."""


# ---------------------------------------------------------------- names

bare = sheet.bare


def media_root():
    return ROOT / sheet.MEDIA_DIR


def project_folder(title):
    root = media_root()
    if root.is_dir():
        for d in sorted(root.iterdir()):
            if d.is_dir() and not d.name.startswith(".") and d.name not in sheet.NOT_PROJECTS and sheet.norm_title(d.name) == sheet.norm_title(title):
                return d
    return None


def usable(folder):
    return {f for f in folder.rglob("*") if f.is_file() and f.suffix.lower() in MEDIA_EXT
            and not any(p.startswith(".") for p in f.relative_to(folder).parts)}


def plan(title, items, removed=()):
    """Old path -> new path for one project, in the order given. Removed pictures go to
    the hidden folder under their own names."""
    folder = project_folder(title)
    if not folder:
        raise Problem(f'"{title}" has no media folder.')
    items = [i for i in items if not isinstance(i, dict) or i.get("items")]
    flat = [p for i in items for p in (i["items"] if isinstance(i, dict) else [i])]
    paths = [ROOT / p for p in [*flat, *removed]]
    if len(set(paths)) != len(paths) or set(paths) != usable(folder):
        raise Problem(f'The files of "{title}" have changed on disk since the page loaded. Reload and try again.')
    moves, digits = [], max(2, len(str(len(items))))
    for n, item in enumerate(items, 1):
        num = str(n).zfill(digits)
        if isinstance(item, dict):
            name = re.sub(r'[/\\:*?"<>|]', "", bare(str(item.get("name") or "carousel"))).strip(" .") or "carousel"
            sub, inner = folder / f"{num} {name}", max(2, len(str(len(item["items"]))))
            for k, p in enumerate(item["items"], 1):
                moves.append((ROOT / p, sub / f"{str(k).zfill(inner)} {bare(Path(p).name)}"))
        else:
            moves.append((ROOT / item, folder / f"{num} {bare(Path(item).name)}"))
    taken = set()
    for p in removed:
        rel = (ROOT / p).relative_to(folder)
        to, n = media_root() / REMOVED / folder.name / rel, 2
        while to.exists() or to in taken:
            to, n = to.with_name(f"{rel.stem} ({n}){rel.suffix}"), n + 1
        taken.add(to)
        moves.append((ROOT / p, to))
    return folder, moves


def display_text(folder, looks, moves):
    """What display.txt should say, using the names the pictures have after the save."""
    files = {str(a): b.relative_to(folder).as_posix() for a, b in moves if folder in b.parents}
    keys = [sheet.display_key(r) for r in files.values()]
    lines = []
    for src, look in looks.items():
        rel = files.get(str(ROOT / src))
        x, y = (max(-40.0, min(40.0, float(look.get(k) or 0))) for k in ("padX", "padY"))
        says = []
        if x or y:
            says.append((f"{x:g}" if x == y else f"{x:g} x {y:g}")
                        + (f" {'black' if look.get('padColor') == 'black' else 'white'}" if max(x, y) > 0 else ""))
        if look.get("featured") is False:
            says.append("not featured")
        if not rel or not says:
            continue
        # without the ordering number, so the line survives renumbering, unless two pictures would share it
        name = "/".join(bare(x) for x in rel.split("/")) if keys.count(sheet.display_key(rel)) == 1 else rel
        lines.append((rel, f"{name} = {', '.join(says)}"))
    if not lines:
        return None
    return ("# How single pictures are shown. Written by edit mode; can also be edited by hand\n"
            "# (then run: python3 tools/sheet_to_json.py). The number is a percentage of the width:\n"
            "#   cover.jpg = 8 white    adds a white edge (or black)\n"
            "#   cover.jpg = 8 x 2 white   8 left and right, 2 top and bottom\n"
            "#   cover.jpg = -5         trims all four sides\n"
            "#   cover.jpg = not featured           stays off the homepage\n"
            "#   cover.jpg = 8 white, not featured  both\n\n"
            + "\n".join(t for _, t in sorted(lines)) + "\n")


def text_of(f):
    return f.read_text(encoding="utf-8", errors="replace") if f.is_file() else None


def write_display(changes):
    for f, text in changes:
        if text is None:
            f.unlink(missing_ok=True)
        else:
            f.write_text(text, encoding="utf-8")


def move_all(moves, tops):
    """Rename in two steps, through a temporary folder, so swapped names can't collide.
    If anything fails, everything goes back to where it was."""
    if not moves:
        return
    hold = media_root() / f".reordering-{secrets.token_hex(4)}"
    hold.mkdir()
    done = []
    try:
        parked = []
        for i, (a, b) in enumerate(moves):
            t = hold / str(i)
            a.rename(t)
            done.append((a, t))
            parked.append((t, b))
        for t, b in parked:
            b.parent.mkdir(parents=True, exist_ok=True)
            if b.exists():
                raise OSError(f"{b.name} is already there")
            t.rename(b)
            done.append((t, b))
    except OSError as e:
        for a, b in reversed(done):
            a.parent.mkdir(parents=True, exist_ok=True)
            b.rename(a)
        tidy(tops)
        hold.rmdir()
        raise Problem(f"Couldn't rename the files ({e}). Nothing was changed.")
    hold.rmdir()
    tidy(tops)


def tidy(tops):
    """Remove folders inside a project that are left empty."""
    for top in tops:
        for d in sorted((d for d in top.rglob("*") if d.is_dir()), key=lambda d: -len(d.parts)):
            left = list(d.iterdir())
            if all(f.name == ".DS_Store" for f in left):
                for f in left:
                    f.unlink()
                d.rmdir()
    bin_ = media_root() / REMOVED
    if bin_.is_dir() and bin_ not in tops:
        tidy([bin_])
        if not any(f.name != ".DS_Store" for f in bin_.iterdir()):
            for f in bin_.iterdir():
                f.unlink()
            bin_.rmdir()


def rebuild():
    r = subprocess.run([sys.executable, "-B", str(Path(sheet.__file__).resolve())], capture_output=True, text=True, cwd=ROOT)
    if r.returncode:
        raise Problem("Your changes were saved, but rebuilding the site failed:\n" + (r.stderr or r.stdout)[-600:])


def write_log(moves, what):
    if moves:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(f"\n{time.strftime('%Y-%m-%d %H:%M:%S')}  {what}\n")
            for a, b in moves:
                f.write(f"  {a.relative_to(media_root())}  ->  {b.relative_to(media_root())}\n")


# ---------------------------------------------------------------- requests from the page

def save(data):
    projects = {p["slug"]: p for p in json.loads(sheet.OUT.read_text(encoding="utf-8"))["projects"]}
    moves, tops, display, removed = [], [], [], 0
    for change in data.get("projects", []):
        if change["slug"] not in projects:
            raise Problem("That project isn't in the site's data any more. Reload and try again.")
        gone = change.get("removed") or []
        folder, m = plan(projects[change["slug"]]["title"], change["items"], gone)
        removed += len(gone)
        if "looks" in change:
            f = folder / sheet.DISPLAY
            old, new = text_of(f), display_text(folder, change["looks"], m)
            if old != new:
                display.append((f, old, new))
        moves += [(a, b) for a, b in m if a != b]
        tops.append(folder)
    old_cats, cats = sheet.load_categories(), sheet.load_categories()
    if data.get("categories") is not None:
        order = [str(c) for c in data["categories"]]
        # categories without a published project aren't shown; they keep their place at the end
        cats["order"] = order + [c for c in cats["order"] if c not in order]
    cats["projects"] = {**cats["projects"], **{str(c): [str(t) for t in titles] for c, titles in (data.get("projectOrder") or {}).items()}}
    if cats == old_cats:
        old_cats = None
    move_all(moves, tops)
    write_display([(f, new) for f, _, new in display])
    if old_cats is not None:
        sheet.save_categories(cats)
    if moves or display or old_cats is not None:
        undo_stack.append({"moves": moves, "tops": tops, "categories": old_cats, "display": display})
        write_log(moves, "saved")
        rebuild()
    return {"renamed": len(moves) - removed, "removed": removed}


def undo():
    if not undo_stack:
        raise Problem("There is nothing to undo.")
    last = undo_stack[-1]
    back = [(b, a) for a, b in last["moves"]]
    if any(not a.is_file() for a, _ in back):
        raise Problem("Some of those files have been moved or renamed since, so this can't be undone.")
    if any(text_of(f) != new for f, _, new in last["display"]):
        raise Problem("A display.txt file has been changed since, so this can't be undone.")
    move_all(back, last["tops"])
    write_display([(f, old) for f, old, _ in last["display"]])
    if last["categories"] is not None:
        sheet.save_categories(last["categories"])
    undo_stack.pop()
    write_log(back, "undone")
    rebuild()
    return {"renamed": len(back)}


SETTING_TYPES = {"pad": int, "lead": int, "motion": ("animate", "snap"), "layout": ("single", "split"),
                 "marker": ("number", "checker", "off"), "compact": bool, "homemove": bool, "fade": bool, "ahead": bool}


def save_settings(data):
    """The settings panel's choices, for every visitor."""
    out = {}
    for k, kind in SETTING_TYPES.items():
        v = data.get(k)
        if isinstance(kind, tuple) and v in kind or kind is bool and isinstance(v, bool):
            out[k] = v
        elif kind is int and isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v <= 150:
            out[k] = int(v)
    if re.fullmatch(r"#[0-9a-fA-F]{6}", str(data.get("bg") or "")):
        out["bg"] = data["bg"].lower()
    sheet.SETTINGS.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    rebuild()
    return {"saved": True}


def state():
    projects = json.loads(sheet.OUT.read_text(encoding="utf-8"))["projects"]
    return {"undo": bool(undo_stack), "media": sheet.MEDIA_DIR,
            "folders": {p["slug"]: (f.relative_to(ROOT).as_posix() if (f := project_folder(p["title"])) else None) for p in projects}}


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def local(self):
        """Only pages opened from this computer, at this address."""
        host = self.headers.get("Host", "").rsplit(":", 1)[0]
        origin = self.headers.get("Origin")
        return host in ("localhost", "127.0.0.1") and (not origin or origin == f"http://{self.headers.get('Host')}")

    def reply(self, code, body, kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_POST(self):
        size = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(min(size, 5_000_000))
        if not self.local() or self.headers.get("X-Edit") != "1":
            return self.reply(403, {"error": "Not allowed."})
        action = {"/__edit/save": lambda: save(json.loads(body)), "/__edit/undo": undo,
                  "/__edit/settings": lambda: save_settings(json.loads(body))}.get(self.path)
        if not action:
            return self.reply(404, {"error": "Unknown request."})
        with lock:
            try:
                self.reply(200, action())
            except Problem as e:
                self.reply(409, {"error": str(e)})
            except SystemExit as e:
                self.reply(409, {"error": str(e)})
            except Exception as e:  # noqa: BLE001  (shown in the page instead of a silent failure)
                self.reply(500, {"error": f"{type(e).__name__}: {e}"})

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self.local():
            return self.reply(403, b"Not allowed.", "text/plain")
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path == "/__edit/state":
            return self.reply(200, state())
        if path in ("/__edit/edit.js", "/__edit/edit.css"):
            f = EDITOR / path.rsplit("/", 1)[1]
            return self.reply(200, f.read_bytes(), "text/javascript" if f.suffix == ".js" else "text/css")
        base = sheet.BASE_PATH
        if base != "/" and path.startswith(base):
            path = "/" + path[len(base):]
        f = (ROOT / path.lstrip("/")).resolve()
        if ROOT.resolve() not in (f, *f.parents):
            return self.reply(403, b"Not allowed.", "text/plain")
        code = 200
        if f.is_dir():
            f = f / "index.html"
        if not f.is_file() and f.with_name(f.name + ".html").is_file():
            f = f.with_name(f.name + ".html")          # /matrix -> matrix.html, as on GitHub Pages
        if not f.is_file():
            f, code = ROOT / "404.html", 404
            if not f.is_file():
                return self.reply(404, b"Not found.", "text/plain")
        if f.suffix == ".html":
            html = f.read_text(encoding="utf-8").replace("</head>", "<script>window.EDIT_MODE = true;</script>\n</head>", 1)
            html = html.replace("  <!-- Phone layout:", (EDITOR / "settings.html").read_text(encoding="utf-8") + "\n  <!-- Phone layout:", 1)
            html = html.replace(
                "</body>", '<link rel="stylesheet" href="/__edit/edit.css"><script src="/__edit/edit.js"></script>\n</body>')
            return self.reply(code, html.encode(), "text/html; charset=utf-8")
        self.file(f)

    def file(self, f):
        """A file as it is, in parts when asked for (Safari needs that for video)."""
        size = f.stat().st_size
        start, end, code = 0, size - 1, 200
        m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range", ""))
        if m and (m[1] or m[2]) and size:
            if m[1]:
                start, end = int(m[1]), min(int(m[2] or size - 1), size - 1)
            else:
                start = max(0, size - int(m[2]))
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            code = 206
        self.send_response(code)
        self.send_header("Content-Type", mimetypes.guess_type(f.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        if code == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with open(f, "rb") as src:
                src.seek(start)
                left = end - start + 1
                while left > 0 and (chunk := src.read(min(262144, left))):
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True


def main():
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else 8000
    if not media_root().is_dir():
        print(f'Note: there is no "{sheet.MEDIA_DIR}" folder next to index.html, so there are no pictures to rearrange yet.')
    server = None
    for p in range(port, port + 20):
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", p), Handler)
            break
        except OSError:
            continue
    if not server:
        sys.exit(f"No free port near {port}. Try --port with another number.")
    server.daemon_threads = True
    url = f"http://localhost:{server.server_address[1]}/"
    print(f"Edit mode is running at {url}  (stop with Ctrl+C)")
    if "--no-open" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
