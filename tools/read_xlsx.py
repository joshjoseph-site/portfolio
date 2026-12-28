"""Read a sheet from an .xlsx file with plain Python, nothing to install.
Used by sheet_to_json.py. Text set in italics comes back as <em>...</em>.

    rows(path) -> list of rows, each a list of values (text, number, True/False, date or None)
"""
import datetime as dt
import re
import zipfile
from xml.etree import ElementTree as ET

M = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
R = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"


def _on(node):
    """<i/> means yes, <i val="0"/> means no."""
    return node is not None and node.get("val", "1") not in ("0", "false")


def _italic(text):
    """Mark text as italic, line by line, leaving outer spaces outside."""
    return "\n".join(re.sub(r"^(\s*)(.*?)(\s*)$", lambda m: f"{m[1]}<em>{m[2]}</em>{m[3]}" if m[2] else m[0], line)
                     for line in text.split("\n"))


def _pieces(node):
    """Text of a cell as [(text, italic?)]; None = as the whole cell is formatted."""
    out = []
    for child in node:
        if child.tag == M + "t":
            out.append((child.text or "", None))
        elif child.tag == M + "r":
            pr = child.find(M + "rPr")
            out.append(("".join(t.text or "" for t in child.findall(M + "t")), None if pr is None else _on(pr.find(M + "i"))))
    return out


def _text(pieces, cell_italic):
    joined = []      # neighbouring pieces with the same slant belong together
    for text, it in pieces:
        it = cell_italic if it is None else it
        if joined and joined[-1][1] == it:
            joined[-1][0] += text
        elif text:
            joined.append([text, it])
    return "".join(_italic(t) if it else t for t, it in joined)


def _column(ref):
    n = 0
    for c in re.match(r"[A-Z]+", ref)[0]:
        n = n * 26 + ord(c) - 64
    return n - 1


def _styles(z):
    """For each cell style: (is it a date?, is it italic?)"""
    if "xl/styles.xml" not in z.namelist():
        return []
    root = ET.fromstring(z.read("xl/styles.xml"))
    formats = {f.get("numFmtId"): f.get("formatCode", "") for f in root.iter(M + "numFmt")}
    fonts = [_on(f.find(M + "i")) for f in root.findall(f"{M}fonts/{M}font")]
    out = []
    for xf in root.findall(f"{M}cellXfs/{M}xf"):
        num = xf.get("numFmtId", "0")
        code = re.sub(r'"[^"]*"|\\.|\[[^\]]*\]', "", formats.get(num, ""))
        date = 14 <= int(num) <= 22 or bool(re.search(r"[dmy]", code, re.I))
        font = int(xf.get("fontId", 0))
        out.append((date, font < len(fonts) and fonts[font]))
    return out


def _sheets(z):
    """Paths of the worksheets, in tab order."""
    links = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    book = ET.fromstring(z.read("xl/workbook.xml"))
    for s in book.iter(M + "sheet"):
        target = links[s.get(R + "id")]
        yield target.lstrip("/") if target.startswith("/") else "xl/" + target


def _rows(z, path, strings, styles, epoch):
    out = []
    for row in ET.fromstring(z.read(path)).iter(M + "row"):
        at = int(row.get("r", len(out) + 1)) - 1
        while len(out) <= at:
            out.append([])
        cells = out[at]
        for c in row.findall(M + "c"):
            i = _column(c.get("r")) if c.get("r") else len(cells)
            style = int(c.get("s", 0))
            date, italic = styles[style] if style < len(styles) else (False, False)
            kind, v = c.get("t", "n"), c.find(M + "v")
            raw = v.text if v is not None else None
            if kind == "s" and raw is not None:
                value = _text(strings[int(raw)], italic)
            elif kind == "inlineStr":
                value = _text(_pieces(c.find(M + "is")), italic)
            elif kind == "str":
                value = _text([(raw or "", None)], italic)
            elif raw is None or kind == "e":
                value = None
            elif kind == "b":
                value = raw == "1"
            else:
                value = float(raw)
                if date:
                    value = epoch + dt.timedelta(days=value)
                elif value.is_integer():
                    value = int(value)
            while len(cells) <= i:
                cells.append(None)
            cells[i] = value
    return out


def rows(path):
    with zipfile.ZipFile(path) as z:
        strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            strings = [_pieces(si) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(M + "si")]
        pr = ET.fromstring(z.read("xl/workbook.xml")).find(M + "workbookPr")
        old_mac = pr is not None and pr.get("date1904") in ("1", "true")
        epoch = dt.datetime(1904, 1, 1) if old_mac else dt.datetime(1899, 12, 30)
        styles, first = _styles(z), None
        for sheet in _sheets(z):
            found = _rows(z, sheet, strings, styles, epoch)
            first = found if first is None else first
            # the first tab that has a Title column
            if found and any(str(v or "").strip().lower() == "title" for v in found[0]):
                return found
        return first or []
