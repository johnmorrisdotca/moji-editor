import {
  type Box,
  type Contour,
  cloneContours,
  invertMatrix,
  lockedIndexes,
  type Matrix,
  markedIndexes,
  parsePath,
  serialisePath,
  strokeBounds,
  transformContours,
  unionBox,
} from "./geometry.ts";

/** One centre line as the font script has it. width is what is drawn in this weight; 0 means a filled shape. */
export type StrokeData = {
  d: string;
  weight: number;
  gain: number | null;
  width: number;
  trim: [number, number] | null;
  m: Matrix | null;
  locked?: [number, number][];
  even?: [number, number][];
};

export type GlyphData = {
  char: string;
  sides: [number, number];
  advance: number | null;
  builtAdvance: number;
  strokes: StrokeData[] | null;
  derived: boolean;
  shift?: number;
  fitY?: [number, number];
};

export type Stroke = Omit<StrokeData, "d" | "locked" | "even"> & { contours: Contour[] };
export type Doc = { mode: "skeleton" | "outline"; strokes: Stroke[]; sides: [number, number]; advance: number | null };

/** A glyph's lines, bearings and advance as a file holds them. */
export type Version = {
  strokes: (Omit<StrokeData, "m"> & { matrix?: Matrix; sourceD?: string })[];
  sides: [number, number];
  advance: number | null;
};

/** A named, saved version of a glyph. Later editing never changes it. */
export type Tag = Version & { name: string; at: string };

/**
 * strokes, sides and advance are the current draft. original is the font's own lines when the glyph was first edited.
 * tags are the saved versions; chosen names the one confirmed as final for the font.
 */
export type EditFile = Version & {
  format: "moji-editor/1" | "fude-glyphs/1";
  font: string;
  weight: string;
  codepoint: string;
  char: string;
  mode: "skeleton" | "outline";
  linked: boolean;
  original: { d: string; width: number }[];
  tags?: Tag[];
  chosen?: string;
  space: { unitsPerEm: number; baseline: number; yDown: true };
  savedAt: string;
};

export type GlyphState = "untouched" | "draft" | "confirmed" | "changed";

export function strokeFromData(s: StrokeData): Stroke {
  const contours = parsePath(s.d);
  for (const [ci, ni] of s.locked ?? []) {
    const n = contours[ci]?.nodes[ni];
    if (n) n.locked = true;
  }
  for (const [ci, ni] of s.even ?? []) {
    const n = contours[ci]?.nodes[ni];
    if (n) n.even = true;
  }
  return { contours, weight: s.weight, gain: s.gain, width: s.width, trim: s.trim, m: s.m };
}

export function docFromGlyph(g: GlyphData): Doc {
  return { mode: "skeleton", strokes: (g.strokes ?? []).map(strokeFromData), sides: [...g.sides], advance: g.advance };
}

export function docFromOutline(d: string, advance: number): Doc {
  return {
    mode: "outline",
    strokes: [{ contours: parsePath(d), weight: 0, gain: null, width: 0, trim: null, m: null }],
    sides: [0, 0],
    advance,
  };
}

export function docFromVersion(v: Version, mode: Doc["mode"]): Doc {
  return {
    mode,
    strokes: v.strokes.map((s) => strokeFromData({ ...s, m: s.matrix ?? null })),
    sides: [...v.sides],
    advance: v.advance,
  };
}

export function docFromEdit(e: EditFile): Doc {
  return docFromVersion(e, e.mode);
}

export function docToVersion(doc: Doc): Version {
  return {
    strokes: doc.strokes.map((s) => ({
      d: serialisePath(s.contours),
      width: s.width,
      weight: s.weight,
      gain: s.gain,
      trim: s.trim && [...s.trim],
      ...(lockedIndexes(s.contours).length ? { locked: lockedIndexes(s.contours) } : {}),
      ...(markedIndexes(s.contours, "even").length ? { even: markedIndexes(s.contours, "even") } : {}),
      ...(s.m ? { matrix: s.m, sourceD: serialisePath(transformContours(s.contours, invertMatrix(s.m))) } : {}),
    })),
    sides: [...doc.sides],
    advance: doc.advance,
  };
}

/** True when two versions draw the same glyph. Locked points are notes for the editor and do not count. */
export function sameShape(a: Version, b: Version): boolean {
  const key = (v: Version) => JSON.stringify([v.strokes.map((s) => [s.d, s.width, s.weight, s.gain, s.trim]), v.sides, v.advance]);
  return key(a) === key(b);
}

/** True when the font's own lines are no longer the ones this glyph's draft was first made from. */
export function fontMovedOn(file: Pick<EditFile, "original">, fontNow: Doc): boolean {
  return (
    file.original.length !== fontNow.strokes.length ||
    file.original.some((o, i) => o.d !== serialisePath((fontNow.strokes[i] as Stroke).contours) || o.width !== fontNow.strokes[i]?.width)
  );
}

/** The next free name of the form v1, v2, … across the given lists of tags. */
export function nextTagName(lists: Tag[][]): string {
  const used = new Set(lists.flat().map((t) => t.name));
  let n = 1;
  while (used.has(`v${n}`)) n++;
  return `v${n}`;
}

export const chosenTag = (e: Pick<EditFile, "tags" | "chosen">): Tag | undefined => e.tags?.find((t) => t.name === e.chosen);

/**
 * Where a glyph stands, from the edit files of its weights (undefined for a weight with no file):
 * untouched; draft (edited or tagged, nothing confirmed); confirmed (every file's draft is its confirmed tag);
 * changed (something is confirmed, and a draft has moved on from it or a weight has nothing confirmed).
 */
export function glyphState(files: (EditFile | undefined)[]): GlyphState {
  const present = files.filter((f) => f !== undefined);
  if (!present.length) return "untouched";
  const chosen = present.map(chosenTag);
  if (!chosen.some(Boolean)) return "draft";
  return present.every((f, i) => chosen[i] && sameShape(f, chosen[i])) ? "confirmed" : "changed";
}

/** What the font's own session needs to apply a confirmed glyph: the chosen tag's lines, and the lines they replace. */
export function confirmedGlyphs(files: EditFile[]) {
  return files
    .filter((f) => chosenTag(f))
    .map((f) => {
      const tag = chosenTag(f) as Tag;
      return {
        font: f.font,
        codepoint: f.codepoint,
        char: f.char,
        weight: f.weight,
        mode: f.mode,
        tag: tag.name,
        confirmedAt: tag.at,
        draftDiffers: !sameShape(f, tag),
        strokes: tag.strokes.map(({ locked: _, even: __, ...s }) => s),
        sides: tag.sides,
        advance: tag.advance,
        original: f.original,
      };
    })
    .sort((a, b) => a.codepoint.localeCompare(b.codepoint) || b.weight.localeCompare(a.weight));
}

export function cloneDoc(doc: Doc): Doc {
  return {
    mode: doc.mode,
    strokes: doc.strokes.map((s) => ({ ...s, trim: s.trim && [...s.trim], contours: cloneContours(s.contours) })),
    sides: [...doc.sides],
    advance: doc.advance,
  };
}

/**
 * kept carries what a save must never lose: the original lines written by the glyph's first save, its tags and the chosen one.
 */
export function docToEdit(
  doc: Doc,
  original: Doc,
  meta: Pick<EditFile, "font" | "weight" | "codepoint" | "char" | "linked" | "space">,
  savedAt: string,
  kept: Partial<Pick<EditFile, "original" | "tags" | "chosen">> = {},
): EditFile {
  const chosen = kept.tags?.some((t) => t.name === kept.chosen) ? kept.chosen : undefined;
  return {
    format: "moji-editor/1",
    font: meta.font,
    weight: meta.weight,
    codepoint: meta.codepoint,
    char: meta.char,
    mode: doc.mode,
    ...docToVersion(doc),
    linked: meta.linked,
    original: kept.original ?? original.strokes.map((s) => ({ d: serialisePath(s.contours), width: s.width })),
    ...(kept.tags?.length ? { tags: kept.tags } : {}),
    ...(chosen ? { chosen } : {}),
    space: meta.space,
    savedAt,
  };
}

export function docBounds(doc: Doc): Box | null {
  let box: Box | null = null;
  for (const s of doc.strokes) box = unionBox(box, strokeBounds(s.contours, s.width, s.trim));
  return box;
}

/** Where the glyph sits once built: shift moves the drawing so its left bearing is at 0; advance is the full width. */
export function docMetrics(doc: Doc): { box: Box | null; shift: number; advance: number } {
  const box = docBounds(doc);
  if (doc.mode === "outline") return { box, shift: 0, advance: doc.advance ?? 0 };
  if (!box) return { box, shift: 0, advance: doc.advance ?? 0 };
  return { box, shift: doc.sides[0] - box.x0, advance: doc.advance ?? Math.round(box.x1 - box.x0 + doc.sides[0] + doc.sides[1]) };
}

/**
 * Asanova's build squeezes a Bold glyph taller than 350 to the height of its Regular drawing.
 * Returns y' = y * sy + ty, or null when the build leaves the glyph alone.
 */
export function boldFit(regular: Doc, bold: Doc): { sy: number; ty: number } | null {
  if (bold.mode !== "skeleton" || bold.advance !== null) return null;
  const r = docBounds(regular);
  const b = docBounds(bold);
  if (!r || !b || b.y1 - b.y0 <= 350) return null;
  const sy = (r.y1 - r.y0) / (b.y1 - b.y0);
  return { sy, ty: r.y0 - b.y0 * sy };
}

/**
 * A copy of a glyph with its lines and cuts moved through y' = y * sy + ty.
 * Widths stay as the script has them: draw the strokes from the unfitted glyph inside the same transform.
 */
export function fitDoc(doc: Doc, sy: number, ty: number, near = (v: number) => v): Doc {
  const y = (v: number) => near(v * sy + ty);
  const pt = <T extends { x: number; y: number } | null>(p: T): T => (p ? { ...p, y: y(p.y) } : p);
  return {
    mode: doc.mode,
    strokes: doc.strokes.map((s) => ({
      ...s,
      trim: s.trim && ([y(s.trim[0]), y(s.trim[1])].sort((a, b) => a - b) as [number, number]),
      contours: s.contours.map((c) => ({ closed: c.closed, nodes: c.nodes.map((n) => ({ ...pt(n), in: pt(n.in), out: pt(n.out) })) })),
    })),
    sides: [...doc.sides],
    advance: doc.advance,
  };
}

/** The glyph that fitDoc was given, from what it returned, to the millionth of a unit: there and back changes nothing. */
export const unfitDoc = (doc: Doc, sy: number, ty: number): Doc => fitDoc(doc, 1 / sy, -ty / sy, (v) => Math.round(v * 1e6) / 1e6 + 0);

/** Asanova's rule for how much heavier a stroke is in Bold. */
export function boldGain(weight: number): number {
  return weight >= 138 ? 1.3 : weight >= 104 ? 1.235 : 1.17;
}

/** True when two weights draw the same centre lines, so one edit can serve both. */
export function sameLines(a: Doc, b: Doc): boolean {
  return (
    a.strokes.length === b.strokes.length &&
    a.strokes.every((s, i) => serialisePath(s.contours) === serialisePath((b.strokes[i] as Stroke).contours))
  );
}

/** Copy the centre lines, trims and bearings of one weight onto another, keeping the other's stroke widths. */
export function copyLines(from: Doc, to: Doc, toBold: boolean): void {
  to.strokes = from.strokes.map((s, i) => {
    const old = to.strokes[i];
    const width = old
      ? old.width
      : s.width === 0
        ? 0
        : Math.round(toBold ? s.width * boldGain(s.width) : s.width / boldGain(s.width / 1.235));
    return {
      contours: cloneContours(s.contours),
      weight: old ? old.weight : toBold ? s.width : width,
      gain: old ? old.gain : toBold && s.width ? boldGain(s.width) : null,
      width,
      trim: s.trim && [...s.trim],
      m: s.m,
    };
  });
  to.sides = [...from.sides];
  to.advance = from.advance;
}
