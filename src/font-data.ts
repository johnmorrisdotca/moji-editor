// What the page needs of a font that has been read. Pure: the server and the pages with no server both use it.
import type opentype from "opentype.js";
import type { BoldRule, cleanCentreLines, FontCompare, FontGuide, FontView, InkAlign } from "./clean.ts";
import { invertMatrix, parsePath, serialisePath, transformContours } from "./geometry.ts";
import type { GlyphData, Version } from "./model.ts";

export type Loaded = { font: opentype.Font; keyOfCp: Map<number, string>; cpOfKey: Map<string, number> };

const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
const num = (v: number) => String(Math.round(v * 100) / 100);

/** A parsed font with the key of every code point it has: two code points that share a glyph share its key. */
export function readFont(font: opentype.Font): Loaded {
  const map = font.tables.cmap.glyphIndexMap as Record<string, number>;
  const keyOfIndex = new Map<number, string>();
  const cps = Object.keys(map)
    .map(Number)
    .sort((a, b) => a - b);
  for (const cp of cps) {
    const gi = map[cp] as number;
    if (keyOfIndex.has(gi)) continue;
    const named = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(font.glyphs.get(gi).name ?? "");
    const own = named ? Number.parseInt(named[1] ?? named[2] ?? "", 16) : cp;
    keyOfIndex.set(gi, hex(map[own] === gi ? own : cp));
  }
  const keyOfCp = new Map<number, string>();
  const cpOfKey = new Map<string, number>();
  for (const cp of cps) {
    const key = keyOfIndex.get(map[cp] as number) as string;
    keyOfCp.set(cp, key);
    cpOfKey.set(key, Number.parseInt(key, 16));
  }
  return { font, keyOfCp, cpOfKey };
}

export type Described = {
  id: string;
  name: string;
  preview: string;
  references: string;
  ghostInk: InkAlign;
  view: FontView;
  compare: FontCompare;
  bold: BoldRule;
  licence: string;
  git: string;
  guides?: FontGuide[];
};
export type Found = { lines: NonNullable<ReturnType<typeof cleanCentreLines>>; from: string };

function sameDrawing(a: GlyphData, b: GlyphData) {
  const drawing = (g: GlyphData) =>
    JSON.stringify([g.strokes?.map((s) => [parsePath(s.d), s.width, s.trim]), g.sides, g.advance, g.builtAdvance, g.shift, g.fitY]);
  try {
    return drawing(a) === drawing(b);
  } catch {
    return false;
  }
}

/** Compare the font's own drawings, including the advance, before looking at any saved work. */
export function casePairs(weights: string[], found: Found | null, load: (w: string) => Loaded | null, only?: number) {
  const pairs: Record<string, string> = {};
  if (!weights.length) return pairs;
  const last = only ?? 90;
  const outlines = new Map<string, Loaded | null>();
  for (let cp = only ?? 65; cp <= last; cp++) {
    const upper = hex(cp);
    const lower = hex(cp + 32);
    const match = weights.every((w) => {
      if (found) {
        const src = found.lines.weights[w];
        const a = src?.cmap[upper];
        const b = src?.cmap[lower];
        if (!a || !b) return false;
        if (a === b) return true;
        return sameDrawing(src.glyphs[a] as GlyphData, src.glyphs[b] as GlyphData);
      }
      if (!outlines.has(w)) outlines.set(w, load(w));
      const l = outlines.get(w);
      if (!l?.keyOfCp.has(cp) || !l.keyOfCp.has(cp + 32)) return false;
      const map = l.font.tables.cmap.glyphIndexMap as Record<string, number>;
      if (map[cp] === map[cp + 32]) return true;
      const a = l.font.glyphs.get(map[cp] as number);
      const b = l.font.glyphs.get(map[cp + 32] as number);
      return a.advanceWidth === b.advanceWidth && JSON.stringify(a.path.commands) === JSON.stringify(b.path.commands);
    });
    if (match) pairs[upper] = lower;
  }
  return pairs;
}

/** A shared drawing can come from a different place in each letter's source. */
export function inSource<T extends Version & { tags?: Version[] }>(version: T, glyph: GlyphData | undefined): T {
  if (!glyph?.strokes || !Array.isArray(version.strokes)) return version;
  const strokes = version.strokes.map((s, i) => {
    const matrix = glyph.strokes?.[i]?.m;
    if (!matrix && !s.matrix && !s.sourceD) return s;
    const { matrix: _, sourceD: __, ...line } = s;
    if (!matrix) return line;
    const sourceD = serialisePath(transformContours(parsePath(s.d), invertMatrix(matrix)));
    return { ...line, matrix, sourceD };
  });
  if (!Array.isArray(version.tags)) return { ...version, strokes };
  return { ...version, strokes, tags: version.tags.map((tag) => inSource(tag, glyph)) };
}

/** The other file of a pair has its own name and character, and the same draft and versions. */
export function pairedEdit(key: string, pairs: Record<string, string>, body: unknown, found?: Found | null) {
  const [codepoint, weight] = key.split("-");
  const other = pairs[codepoint as string] ?? Object.keys(pairs).find((k) => pairs[k] === codepoint);
  if (!other) return null;
  const char = String.fromCodePoint(Number.parseInt(other, 16));
  const src = found?.lines.weights[weight as string];
  const glyph = src?.glyphs[src.cmap[other] as string] as GlyphData | undefined;
  const edit = { ...(body as Version & { tags?: Version[] }), codepoint: other, char };
  return { key: `${other}-${weight}`, body: inSource(edit, glyph) };
}

// A glyph name or a shared index in the first weight can point to a different letter in another weight.
function letterKey(cp: number, key: string): string {
  return (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122) ? hex(cp) : key;
}

/** The open font as the page takes it: its centre lines where it has them, else the outlines of the file. */
export function detailOf<T extends object>(
  f: Described,
  weights: string[],
  first: Loaded,
  found: Found | null,
  said: T,
  load: (w: string) => Loaded | null,
) {
  const os2 = first.font.tables.os2 ?? {};
  const upm = first.font.unitsPerEm;
  const baseline: number = os2.sCapHeight || Math.round(upm * 0.7);
  const base = {
    id: f.id,
    name: f.name,
    weights,
    upm,
    baseline,
    preview: f.preview,
    ghosts: f.references,
    ghostInk: f.ghostInk,
    view: f.view,
    compare: f.compare,
    bold: f.bold,
    licence: f.licence,
    git: f.git,
    ...said,
  };
  if (found) {
    const keyOfName = (name: string) => (name === "space" ? "0020" : name.startsWith("uni") ? name.slice(3) : null);
    const glyphs: Record<string, Record<string, unknown>> = {};
    const cmap: Record<string, Record<string, string>> = {};
    const chars: [number, string][] = [];
    for (const w of weights) {
      const src = found.lines.weights[w];
      if (!src) continue;
      glyphs[w] = {};
      for (const [name, g] of Object.entries(src.glyphs)) {
        const key = keyOfName(name);
        if (key) (glyphs[w] as Record<string, unknown>)[key] = g;
      }
      const names: Record<string, string> = {};
      cmap[w] = names;
      for (const [cp, name] of Object.entries(src.cmap)) {
        const key = keyOfName(name);
        if (key) names[cp] = key;
      }
      if (!chars.length) {
        for (const [cp, name] of Object.entries(names)) {
          const n = Number.parseInt(cp, 16);
          chars.push([n, letterKey(n, name)]);
        }
        chars.sort((a, b) => a[0] - b[0]);
      }
    }
    if (chars.length)
      return {
        ...base,
        mode: "skeleton",
        baseline: found.lines.capHeight ?? baseline,
        guides: f.guides ?? [],
        pairs: casePairs(weights, found, load),
        chars,
        glyphs,
        cmap,
        lines: found.from,
      };
  }
  const guides = [
    { y: baseline - first.font.ascender, label: "ascender" },
    { y: 0, label: "cap height" },
    ...(os2.sxHeight ? [{ y: baseline - os2.sxHeight, label: "x-height" }] : []),
    { y: baseline, label: "baseline" },
    { y: baseline - first.font.descender, label: "descender" },
  ];
  const pairs = casePairs(weights, null, load);
  const chars = [...first.keyOfCp].map(([cp, key]): [number, string] => [cp, letterKey(cp, key)]);
  return { ...base, mode: "outline", guides: f.guides ?? guides, chars, pairs, lines: "" };
}

/** Outlines of glyphs in editor space: y grows downwards and the cap height is at 0. */
export function outlinesOf(l: Loaded, keys: string[], baseline: number) {
  const out: Record<string, { d: string; advance: number }> = {};
  for (const key of keys) {
    const cp = Number.parseInt(key, 16);
    const gi = (l.font.tables.cmap.glyphIndexMap as Record<string, number>)[cp];
    if (gi === undefined) continue;
    const g = l.font.glyphs.get(gi);
    const parts: string[] = [];
    for (const c of g.path.commands) {
      if (c.type === "M" || c.type === "L") parts.push(`${c.type}${num(c.x)} ${num(baseline - c.y)}`);
      else if (c.type === "Q") parts.push(`Q${num(c.x1)} ${num(baseline - c.y1)} ${num(c.x)} ${num(baseline - c.y)}`);
      else if (c.type === "C")
        parts.push(`C${num(c.x1)} ${num(baseline - c.y1)} ${num(c.x2)} ${num(baseline - c.y2)} ${num(c.x)} ${num(baseline - c.y)}`);
      else parts.push("Z");
    }
    out[key] = { d: parts.join(" "), advance: g.advanceWidth ?? 0 };
  }
  return out;
}
