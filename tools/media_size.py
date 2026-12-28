"""Read the displayed width and height of a picture or video from its file header.
Plain Python, nothing to install. Used by sheet_to_json.py.

    size(path) -> (width, height), or None if the file can't be read
"""
import struct


def size(path):
    try:
        with open(path, "rb") as f:
            head = f.read(32)
            f.seek(0)
            if head[:2] == b"\xff\xd8":
                r = _jpeg(f)
            elif head[:8] == b"\x89PNG\r\n\x1a\n":
                r = struct.unpack(">II", head[16:24])
            elif head[:4] == b"GIF8":
                r = struct.unpack("<HH", head[6:10])
            elif head[:4] == b"RIFF" and head[8:12] == b"WEBP":
                r = _webp(head)
            elif head[:4] == b"\x1aE\xdf\xa3":
                r = _webm(f)
            elif head[4:8] == b"ftyp" and head[8:12] in (b"avif", b"avis"):
                r = _avif(f)
            elif head[4:8] in (b"ftyp", b"moov", b"mdat", b"wide", b"free", b"skip"):
                r = _mp4(f)
            else:
                r = None
    except (OSError, struct.error, IndexError, ValueError):
        return None
    return (int(r[0]), int(r[1])) if r and r[0] > 0 and r[1] > 0 else None


def _jpeg(f):
    f.seek(2)
    turned = False
    while True:
        b = f.read(1)
        if not b:
            return None
        if b != b"\xff":
            continue
        while b == b"\xff":
            b = f.read(1)
        if not b:
            return None
        m = b[0]
        if m in (0x00, 0x01) or 0xD0 <= m <= 0xD8:
            continue
        if m in (0xD9, 0xDA):
            return None
        n = struct.unpack(">H", f.read(2))[0] - 2
        if 0xC0 <= m <= 0xCF and m not in (0xC4, 0xC8, 0xCC):
            _, h, w = struct.unpack(">BHH", f.read(5))
            return (h, w) if turned else (w, h)
        if m == 0xE1:
            data = f.read(n)
            if data[:6] == b"Exif\0\0":
                turned = _exif_turned(data[6:])
        else:
            f.seek(n, 1)


def _exif_turned(t):
    """True when the camera's orientation tag swaps width and height."""
    try:
        e = "<" if t[:2] == b"II" else ">"
        at = struct.unpack(e + "I", t[4:8])[0]
        for i in range(struct.unpack(e + "H", t[at:at + 2])[0]):
            p = at + 2 + i * 12
            if struct.unpack(e + "H", t[p:p + 2])[0] == 0x0112:
                return struct.unpack(e + "H", t[p + 8:p + 10])[0] in (5, 6, 7, 8)
    except struct.error:
        pass
    return False


def _webp(b):
    kind = b[12:16]
    if kind == b"VP8X":
        return (1 + int.from_bytes(b[24:27], "little"), 1 + int.from_bytes(b[27:30], "little"))
    if kind == b"VP8L":
        v = int.from_bytes(b[21:25], "little")
        return ((v & 0x3FFF) + 1, ((v >> 14) & 0x3FFF) + 1)
    if kind == b"VP8 ":
        w, h = struct.unpack("<HH", b[26:30])
        return (w & 0x3FFF, h & 0x3FFF)


def _boxes(f, start, end):
    """Boxes of an MP4/MOV file between two positions: (type, content start, end)."""
    while start + 8 <= end:
        f.seek(start)
        n, kind = struct.unpack(">I4s", f.read(8))
        skip = 8
        if n == 1:
            n, skip = struct.unpack(">Q", f.read(8))[0], 16
        elif n == 0:
            n = end - start
        if n < skip:
            return
        yield kind, start + skip, min(start + n, end)
        start += n


def _mp4(f):
    end = f.seek(0, 2)
    for kind, a, b in _boxes(f, 0, end):
        if kind != b"moov":
            continue
        for kind2, a2, b2 in _boxes(f, a, b):
            if kind2 != b"trak":
                continue
            for kind3, a3, b3 in _boxes(f, a2, b2):
                if kind3 == b"tkhd":
                    f.seek(a3)
                    d = f.read(b3 - a3)
                    p = 52 if d[0] == 1 else 40
                    mb = struct.unpack(">i", d[p + 4:p + 8])[0]
                    ma = struct.unpack(">i", d[p:p + 4])[0]
                    w, h = struct.unpack(">II", d[p + 36:p + 44])
                    w, h = w / 65536, h / 65536
                    if w and h:   # sound tracks have no size
                        return (h, w) if abs(mb) > abs(ma) else (w, h)


def _avif(f):
    d = f.read(262144)
    best, i = None, d.find(b"ispe")
    while i != -1:
        w, h = struct.unpack(">II", d[i + 8:i + 16])
        if not best or w * h > best[0] * best[1]:
            best = (w, h)
        i = d.find(b"ispe", i + 4)
    i = d.find(b"irot")
    if best and i != -1 and d[i + 4] & 1:
        best = (best[1], best[0])
    return best


def _webm(f):
    end = f.seek(0, 2)

    def vint(keep):
        first = f.read(1)[0]
        n = 1
        while n <= 8 and not first & (0x80 >> (n - 1)):
            n += 1
        v = first if keep else first & (0xFF >> n)
        rest = f.read(n - 1)
        for c in rest:
            v = v << 8 | c
        unknown = not keep and v == (1 << (7 * n)) - 1
        return None if unknown else v

    def walk(a, b, path):
        out = {}
        while a < b:
            f.seek(a)
            ident = vint(True)
            n = vint(False)
            at = f.tell()
            stop = b if n is None else min(at + n, b)
            if ident == path[0]:
                if len(path) > 1:
                    r = walk(at, stop, path[1:])
                    if r:
                        return r
            elif len(path) == 1 and ident in (0xB0, 0xBA, 0x54B0, 0x54BA):
                f.seek(at)
                out[ident] = int.from_bytes(f.read(stop - at), "big")
            a = stop
        if 0xB0 in out and 0xBA in out:
            return (out[0xB0], out[0xBA])

    # Segment > Tracks > TrackEntry > Video > PixelWidth / PixelHeight
    return walk(0, end, [0x18538067, 0x1654AE6B, 0xAE, 0xE0, None])
