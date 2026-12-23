import {
  type Box,
  type Contour,
  cloneContours,
  invertMatrix,
  lockedIndexes,
  type Matrix,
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

export type Stroke = Omit<StrokeData, "d" | "locked"> & { contours: Contour[] };
export type Doc = { mode: "skeleton" | "outline"; strokes: Stroke[]; sides: [number, number]; advance: number | null };

export type EditFile = {
  format: "fude-glyphs/1";
  font: string;
  weight: string;
  codepoint: string;
  char: string;
  mode: "skeleton" | "outline";
  strokes: (Omit<StrokeData, "m"> & { matrix?: Matrix; sourceD?: string })[];
  sides: [number, number];
  advance: number | null;
  linked: boolean;
  original: { d: string; width: number }[];
  space: { unitsPerEm: number; baseline: number; yDown: true };
  savedAt: string;
};

export function strokeFromData(s: StrokeData): Stroke {
  const contours = parsePath(s.d);
  for (const [ci, ni] of s.locked ?? []) {
    const n = contours[ci]?.nodes[ni];
    if (n) n.locked = true;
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

export function docFromEdit(e: EditFile): Doc {
  return {
    mode: e.mode,
    strokes: e.strokes.map((s) => strokeFromData({ ...s, m: s.matrix ?? null })),
    sides: [...e.sides],
    advance: e.advance,
  };
}

export function cloneDoc(doc: Doc): Doc {
  return {
    mode: doc.mode,
    strokes: doc.strokes.map((s) => ({ ...s, trim: s.trim && [...s.trim], contours: cloneContours(s.contours) })),
    sides: [...doc.sides],
    advance: doc.advance,
  };
}

export function docToEdit(
  doc: Doc,
  original: Doc,
  meta: Pick<EditFile, "font" | "weight" | "codepoint" | "char" | "linked" | "space">,
  savedAt: string,
): EditFile {
  return {
    format: "fude-glyphs/1",
    font: meta.font,
    weight: meta.weight,
    codepoint: meta.codepoint,
    char: meta.char,
    mode: doc.mode,
    strokes: doc.strokes.map((s) => ({
      d: serialisePath(s.contours),
      width: s.width,
      weight: s.weight,
      gain: s.gain,
      trim: s.trim,
      ...(lockedIndexes(s.contours).length ? { locked: lockedIndexes(s.contours) } : {}),
      ...(s.m ? { matrix: s.m, sourceD: serialisePath(transformContours(s.contours, invertMatrix(s.m))) } : {}),
    })),
    sides: doc.sides,
    advance: doc.advance,
    linked: meta.linked,
    original: original.strokes.map((s) => ({ d: serialisePath(s.contours), width: s.width })),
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
