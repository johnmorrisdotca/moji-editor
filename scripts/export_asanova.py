"""Read a stroke-built font script (Asanova's build.py) and write its centre lines as JSON.

usage: export_asanova.py <path/to/build.py> <out.json>

The script is loaded as a module, never run as a program, its ROOT is pointed
at a scratch folder and no bytecode is cached, so nothing is written into the
font's repository.
"""

import contextlib
import importlib.util
import io
import json
import sys
import tempfile
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path


def num(v):
    r = round(v, 2)
    return str(int(r)) if r == int(r) else str(r)


def compose(first, second):
    """Matrix of `first` then `second`; each is (a, b, c, d, e, f), x' = ax + cy + e."""
    a1, b1, c1, d1, e1, f1 = first
    a2, b2, c2, d2, e2, f2 = second
    return (
        a2 * a1 + c2 * b1,
        b2 * a1 + d2 * b1,
        a2 * c1 + c2 * d1,
        b2 * c1 + d2 * d1,
        a2 * e1 + c2 * f1 + e2,
        b2 * e1 + d2 * f1 + f2,
    )


def export(build_py, out):
    src = Path(build_py).resolve()
    sys.dont_write_bytecode = True
    sys.path.insert(0, str(src.parent))
    spec = importlib.util.spec_from_file_location("moji_font_build", src)
    b = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(b)
    sk = b.sk

    class Rec(sk.Path):
        """A path that remembers the strokes it was made from (None = not expressible)."""

        items = None

        def transform(self, *m):
            out_ = Rec(sk.Path.transform(self, *m))
            m = tuple(m) + (1, 0, 0, 1, 0, 0)[len(m) :]
            if self.items is not None:
                out_.items = [dict(i, m=compose(i["m"], m) if i["m"] else m) for i in self.items]
            return out_

    orig_stroke, orig_merge, orig_trim, orig_register = b.stroke, b.merge, b.trim, b.register

    def stroke(d, weight=b.WEIGHT, gain=None):
        p = Rec(orig_stroke(d, weight, gain))
        width, used = weight, None
        if weight and b.BOLD:
            used = gain if gain is not None else 1.30 if weight >= 138 else 1.235 if weight >= 104 else 1.17
            width = round(weight * used)
        p.items = [dict(d=d, weight=weight, gain=used, width=width, trim=None, m=None)]
        return p

    def items_of(p):
        if isinstance(p, Rec):
            return p.items
        return [] if not len(p) else None

    def merge(*paths):
        p = Rec(orig_merge(*paths))
        parts = [items_of(q) for q in paths]
        p.items = None if any(i is None for i in parts) else [i for part in parts for i in part]
        return p

    def trim(path, top=0, bottom=700):
        p = Rec(orig_trim(path, top, bottom))
        items = items_of(path)
        if items is not None:
            if any(i["m"] for i in items):
                items = None
            else:
                items = [
                    dict(i, trim=(max(top, i["trim"][0]), min(bottom, i["trim"][1])) if i["trim"] else (top, bottom))
                    for i in items
                ]
        p.items = items
        return p

    def bake(item):
        """Apply an item's matrix to its centre line, width and trim."""
        m = item["m"]
        if not m:
            return dict(d=item["d"], weight=item["weight"], gain=item["gain"], width=item["width"], trim=item["trim"], m=None)
        a, b_, c, d, e, f = m
        if abs(b_) > 1e-9 or abs(c) > 1e-9:
            return None
        pen = SVGPathPen(None, ntos=num)
        parse_path(item["d"], TransformPen(pen, m))
        t = item["trim"]
        if t:
            t = tuple(sorted((d * t[0] + f, d * t[1] + f)))
        width = round(item["width"] * abs(a * d) ** 0.5, 1)
        return dict(d=pen.getCommands(), weight=width, gain=None, width=width, trim=t, m=[round(v, 6) for v in m])

    result = {"source": str(src), "weights": {}}
    current = {}

    def register(ch, path, sides=44, advance=None):
        if isinstance(path, str):
            path = stroke(b.heavy_paths.get(ch, path) if b.BOLD else path)
        items = items_of(path)
        raw = path.bounds
        orig_register(ch, path, sides, advance)
        name = ch if ch == ".notdef" else "space" if ch == " " else ("uni%04X" % ord(ch))
        final, width = b.drawings[name]
        left, right = (sides, sides) if isinstance(sides, int) else sides
        entry = dict(char=ch, sides=[left, right], advance=advance, builtAdvance=width, strokes=None, derived=False)
        if items is not None:
            baked = [bake(i) for i in items]
            if all(s is not None for s in baked):
                entry["strokes"] = baked
                entry["derived"] = any(i["m"] for i in items)
        if len(final) and raw[3] > raw[1]:
            fx0, fy0, fx1, fy1 = final.bounds
            sy = (fy1 - fy0) / (raw[3] - raw[1])
            entry["bounds"] = [round(v, 2) for v in raw]
            entry["shift"] = round(fx0 - raw[0], 2)
            entry["fitY"] = [round(sy, 5), round(b.CAP - fy1 - sy * raw[1], 3)]
        current[name] = entry

    b.stroke, b.merge, b.trim, b.register = stroke, merge, trim, register
    with tempfile.TemporaryDirectory() as scratch:
        b.ROOT = Path(scratch)
        (b.ROOT / "fonts").mkdir()
        for style in ("Regular", "Bold"):
            current = {}
            with contextlib.redirect_stdout(io.StringIO()):
                b.build(style)
            result["weights"][style] = {
                "glyphs": current,
                "cmap": {("%04X" % ord(c)): n for c, n in b.chars.items()},
            }
    result["capHeight"] = b.CAP
    Path(out).write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    for style, data in result["weights"].items():
        g = data["glyphs"].values()
        print(
            style,
            len(g), "glyphs,",
            sum(1 for e in g if e["strokes"] is not None and not e["derived"]), "direct,",
            sum(1 for e in g if e["derived"]), "derived,",
            sum(1 for e in g if e["strokes"] is None), "outline only",
        )


if __name__ == "__main__":
    export(sys.argv[1], sys.argv[2])
