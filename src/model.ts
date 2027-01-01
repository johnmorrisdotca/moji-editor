import {
  type Box,
  type Contour,
  cloneContours,
  formatNumber,
  invertMatrix,
  lockedIndexes,
  type Matrix,
  markedIndexes,
  moveNode,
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
  /** The font's lines the person kept this draft over, when the font's own drawing changed after the draft began. */
  keptOver?: { d: string; width: number }[];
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

/** A glyph's lines as `original` and `keptOver` hold them. */
export const linesOf = (doc: Doc) => doc.strokes.map((s) => ({ d: serialisePath(s.contours), width: s.width }));

/**
 * True when the font's own drawing has changed since the draft was started and the person has not said what to do about
 * this drawing. Nothing to ask when the draft already draws what the font now draws, when the draft was made from the
 * other kind of drawing (outline or centre lines), or when the font file has no such glyph.
 */
export function draftOutdated(file: EditFile | undefined, fontNow: Doc | null): boolean {
  if (!file || !fontNow || file.mode !== fontNow.mode || !fontMovedOn(file, fontNow)) return false;
  if (fontNow.mode === "outline" && fontNow.strokes.every((s) => !s.contours.length)) return false;
  const now = linesOf(fontNow);
  const same = (lines: { d: string; width: number }[] | undefined) =>
    Array.isArray(lines) && JSON.stringify(lines.map((l) => ({ d: l?.d, width: l?.width }))) === JSON.stringify(now);
  return !same(file.keptOver) && !same(file.strokes);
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

/** The font's lines as this file last knew them: the ones the draft was kept over when there are such, else where it began. */
const fontHad = (f: EditFile) => (Array.isArray(f.keptOver) ? f.keptOver : f.original);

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
        original: fontHad(f),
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
  kept: Partial<Pick<EditFile, "original" | "keptOver" | "tags" | "chosen">> = {},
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
    original: kept.original ?? linesOf(original),
    ...(kept.keptOver ? { keptOver: kept.keptOver } : {}),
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
  const width = Math.round(box.x1 - box.x0);
  const advance = doc.advance ?? Math.round((width + doc.sides[0] + doc.sides[1]) * 100) / 100;
  return { box, shift: doc.sides[0] - box.x0, advance };
}

type Both = { x: number; y: number };

/**
 * The centre of a glyph's ink and of its frame (the advance across; cap height, at 0, to the baseline down), and how far
 * the ink's is from the frame's: to the right and downwards when positive. Null for a glyph with no ink.
 */
export function centresOf(doc: Doc, baseline: number): { ink: Both; frame: Both; off: Both } | null {
  const { box, shift, advance } = docMetrics(doc);
  if (!box) return null;
  const ink = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  const frame = { x: advance / 2 - shift, y: baseline / 2 };
  const near = (v: number) => Math.round(v * 100) / 100 + 0;
  return { ink, frame, off: { x: near(ink.x - frame.x), y: near(ink.y - frame.y) } };
}

/**
 * Put the ink on the frame's centre across, leaving the advance as it is. An outline's points move. Centre lines stay:
 * the build places the ink by the left space, so the two side spaces are shared out. False when nothing changed.
 */
export function centreInk(doc: Doc, whole: boolean): boolean {
  const { box, advance } = docMetrics(doc);
  if (!box) return false;
  const near = (v: number) => (whole ? Math.round(v) : Math.round(v * 100) / 100) + 0;
  if (doc.mode === "outline") {
    const dx = near(advance / 2 - (box.x0 + box.x1) / 2);
    if (!dx) return false;
    for (const s of doc.strokes) for (const c of s.contours) for (const n of c.nodes) moveNode(n, dx, 0);
    return true;
  }
  const left = near((advance - (box.x1 - box.x0)) / 2);
  if (left === doc.sides[0]) return false;
  doc.sides = [left, Math.round((doc.sides[0] + doc.sides[1] - left) * 100) / 100];
  return true;
}

/**
 * What a side space or advance box says: a number, a sum (62+10), a change of the number there now (+10), or the same
 * as another glyph (=n, =n+10; =|n takes n's other side). Null for anything else.
 */
export function spaceValue(text: string, now: number, of: (char: string, other: boolean) => number | null): number | null {
  const typed = text.replace(/\s/g, "");
  const copy = /^=(\|?)(.)((?:[+-]\d*\.?\d+)*)$/u.exec(typed);
  const sum = copy ? null : /^([+-]?\d*\.?\d+)((?:[+-]\d*\.?\d+)*)$/.exec(typed);
  if (!copy && !sum) return null;
  const [first, rest] = sum ? [sum[1] as string, sum[2] as string] : ["", (copy as RegExpExecArray)[3] as string];
  const base = copy ? of(copy[2] as string, copy[1] === "|") : first.startsWith("+") ? now + Number(first) : Number(first);
  if (base === null) return null;
  const total = (rest.match(/[+-][\d.]+/g) ?? []).reduce((t, v) => t + Number(v), base);
  return Number.isFinite(total) && Math.abs(total) <= 1e5 ? Math.round(total * 100) / 100 + 0 : null;
}

/**
 * How a font's build makes its Bold from Regular's lines, as its font.json says it. fitTallerThan: a Bold glyph taller
 * than this is squeezed to the height of its Regular drawing. gains: [from, gain] pairs, heaviest first: a line of at
 * least `from` units in Regular is drawn `gain` times as heavy. A font that says neither has neither.
 */
export type BoldRule = { fitTallerThan?: number; gains?: [number, number][] };

/** Returns y' = y * sy + ty, or null when the build leaves the glyph alone. */
export function boldFit(regular: Doc, bold: Doc, rule: BoldRule): { sy: number; ty: number } | null {
  if (rule.fitTallerThan === undefined || bold.mode !== "skeleton" || bold.advance !== null) return null;
  const r = docBounds(regular);
  const b = docBounds(bold);
  if (!r || !b || b.y1 - b.y0 <= rule.fitTallerThan) return null;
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

/** How much heavier than in Regular a line of this Regular width is drawn in Bold; 1 where the font states no rule. */
export function boldGain(weight: number, rule: BoldRule): number {
  return (rule.gains?.find(([from]) => weight >= from) ?? rule.gains?.at(-1))?.[1] ?? 1;
}

/** The Regular width a Bold width comes from, by the same rule. */
function regularWidth(bold: number, rule: BoldRule): number {
  const found = rule.gains?.find(([from, gain]) => Math.round(bold / gain) >= from) ?? rule.gains?.at(-1);
  return Math.round(bold / (found?.[1] ?? 1));
}

/** True when two weights draw the same centre lines, so one edit can serve both. */
export function sameLines(a: Doc, b: Doc): boolean {
  return (
    a.strokes.length === b.strokes.length &&
    a.strokes.every((s, i) => serialisePath(s.contours) === serialisePath((b.strokes[i] as Stroke).contours))
  );
}

/** Copy the centre lines, trims and bearings of one weight onto another, keeping the other's stroke widths. */
export function copyLines(from: Doc, to: Doc, toBold: boolean, rule: BoldRule): void {
  to.strokes = from.strokes.map((s, i) => {
    const old = to.strokes[i];
    const width = old
      ? old.width
      : s.width === 0
        ? 0
        : toBold
          ? Math.round(s.width * boldGain(s.width, rule))
          : regularWidth(s.width, rule);
    return {
      contours: cloneContours(s.contours),
      weight: old ? old.weight : toBold ? s.width : width,
      gain: old ? old.gain : toBold && s.width ? boldGain(s.width, rule) : null,
      width,
      trim: s.trim && [...s.trim],
      m: s.m,
    };
  });
  to.sides = [...from.sides];
  to.advance = from.advance;
}

/**
 * Copy only the centre lines of one weight onto another. Each line that the other weight already has keeps its own
 * stroke width, gain and cuts, and the glyph keeps its own bearings and advance; a line it lacks comes over whole.
 */
export function copyCentreLines(from: Doc, to: Doc, toBold: boolean, rule: BoldRule): void {
  const made = cloneDoc(to);
  copyLines(from, made, toBold, rule);
  to.strokes = made.strokes.map((s, i) => {
    const old = to.strokes[i];
    return old ? { ...s, trim: old.trim && [...old.trim], m: old.m } : s;
  });
}

export type WeightsState = "in step" | "this changed" | "other changed" | "both changed";

/**
 * How two weights of one glyph stand to each other. Where the font draws both from the same centre lines (shared), they
 * are in step when the lines are still the same. Where a weight has a drawing of its own, each is compared with its own
 * original: in step when neither has changed or both have.
 */
export function compareWeights(
  mine: { now: Doc; original: Doc },
  other: { now: Doc; original: Doc },
): { shared: boolean; state: WeightsState; where: string } {
  const shared = sameLines(mine.original, other.original);
  const changed = [!sameLines(mine.now, mine.original), !sameLines(other.now, other.original)];
  const state: WeightsState =
    shared && sameLines(mine.now, other.now)
      ? "in step"
      : changed[0] && !changed[1]
        ? "this changed"
        : changed[1] && !changed[0]
          ? "other changed"
          : shared
            ? "both changed"
            : "in step";
  return { shared, state, where: state === "in step" || !shared ? "" : firstDifference(mine.now, other.now) };
}

/** The first place two glyphs' centre lines part: which line, which point, and by how much. */
export function firstDifference(a: Doc, b: Doc): string {
  if (a.strokes.length !== b.strokes.length) return `${a.strokes.length} lines here, ${b.strokes.length} there`;
  let first = "";
  let count = 0;
  a.strokes.forEach((s, si) => {
    const [p, q] = [s.contours.flatMap((c) => c.nodes), (b.strokes[si] as Stroke).contours.flatMap((c) => c.nodes)];
    if (p.length !== q.length || s.contours.length !== (b.strokes[si] as Stroke).contours.length) {
      count++;
      first ||= `line ${si + 1} has ${p.length} points here, ${q.length} there`;
      return;
    }
    p.forEach((n, ni) => {
      const m = q[ni] as (typeof q)[number];
      const moved = Math.hypot(m.x - n.x, m.y - n.y);
      const handles = (["in", "out"] as const).some(
        (h) => Math.hypot((m[h]?.x ?? m.x) - (n[h]?.x ?? n.x), (m[h]?.y ?? m.y) - (n[h]?.y ?? n.y)) > 0.005,
      );
      if (moved <= 0.005 && !handles) return;
      count++;
      first ||=
        moved > 0.005
          ? `line ${si + 1}, point ${ni + 1} is ${formatNumber(moved, 1)} away (${formatNumber(n.x - m.x, 1)} across, ${formatNumber(n.y - m.y, 1)} down)`
          : `line ${si + 1}, point ${ni + 1}: the handles differ`;
    });
  });
  return count > 1 ? `${first}, and ${count - 1} more` : first;
}

/**
 * For a glyph that is confirmed in some weights and not in others, what the others hold: no draft, a draft that is
 * still the font's own lines, or one that differs. Empty when every weight is confirmed or none is.
 */
export function unconfirmedWeights(
  files: (EditFile | undefined)[],
  weights: string[],
): { weight: string; draft: "none" | "same as font" | "differs" }[] {
  if (!files.some((f) => f && chosenTag(f))) return [];
  return weights.flatMap((weight) => {
    const f = files.find((x) => x?.weight === weight);
    if (f && chosenTag(f)) return [];
    const had = f && fontHad(f);
    const same = had && had.length === f.strokes.length && had.every((o, i) => o.d === f.strokes[i]?.d && o.width === f.strokes[i]?.width);
    return [{ weight, draft: !f ? ("none" as const) : same ? ("same as font" as const) : ("differs" as const) }];
  });
}

const pointKey = (kind: string, p: { x: number; y: number }) => `${kind}${p.x.toFixed(3)},${p.y.toFixed(3)}`;

/** Every point and handle position of a glyph, to tell later which of them have moved. */
export function pointKeys(doc: Doc): Set<string> {
  const keys = new Set<string>();
  for (const s of doc.strokes)
    for (const c of s.contours)
      for (const n of c.nodes) {
        keys.add(pointKey("p", n));
        if (n.in) keys.add(pointKey("h", n.in));
        if (n.out) keys.add(pointKey("h", n.out));
      }
  return keys;
}

/**
 * Put the points that moved since `before` on whole steps. A moved point goes to the nearest step and carries its handles
 * by the same amount; a handle moved on its own goes to the nearest step. Points that did not move keep their digits.
 * True when anything changed.
 */
export function roundMoved(doc: Doc, before: Set<string>, step = 1): boolean {
  const whole = (v: number) => Math.round(v / step) * step + 0;
  let changed = false;
  for (const s of doc.strokes)
    for (const c of s.contours)
      for (const n of c.nodes) {
        if (!before.has(pointKey("p", n))) {
          const [dx, dy] = [whole(n.x) - n.x, whole(n.y) - n.y];
          if (dx || dy) changed = true;
          n.x += dx;
          n.y += dy;
          if (n.in) n.in = { x: n.in.x + dx, y: n.in.y + dy };
          if (n.out) n.out = { x: n.out.x + dx, y: n.out.y + dy };
          n.x = whole(n.x);
          n.y = whole(n.y);
          continue;
        }
        for (const h of ["in", "out"] as const) {
          const at = n[h];
          if (!at || before.has(pointKey("h", at)) || (at.x === whole(at.x) && at.y === whole(at.y))) continue;
          n[h] = { x: whole(at.x), y: whole(at.y) };
          changed = true;
        }
      }
  return changed;
}

/** The sets of characters a glyph is measured against for width and height: its own kind, never the whole font. */
export const COMPARE_SETS = {
  capitals: { label: "Capitals", has: (cp: number) => cp >= 0x41 && cp <= 0x5a },
  small: { label: "Small letters", has: (cp: number) => cp >= 0x61 && cp <= 0x7a },
  figures: { label: "Figures", has: (cp: number) => cp >= 0x30 && cp <= 0x39 },
  kana: { label: "Kana", has: (cp: number) => (cp >= 0x3041 && cp <= 0x3096) || (cp >= 0x30a1 && cp <= 0x30fa) },
};
export type CompareSet = keyof typeof COMPARE_SETS;
export type Extreme = "widest" | "narrowest" | "tallest" | "shortest";
export const EXTREMES: Extreme[] = ["widest", "narrowest", "tallest", "shortest"];

/** Which of the glyphs has the widest, narrowest, tallest and shortest ink; the first of equals. Empty glyphs are left out. */
export function extremesOf<T extends { box: Box | null }>(glyphs: T[]): Partial<Record<Extreme, T>> {
  const out: Partial<Record<Extreme, T>> = {};
  const width = (g: T) => (g.box as Box).x1 - (g.box as Box).x0;
  const height = (g: T) => (g.box as Box).y1 - (g.box as Box).y0;
  for (const g of glyphs) {
    if (!g.box) continue;
    if (!out.widest || width(g) > width(out.widest)) out.widest = g;
    if (!out.narrowest || width(g) < width(out.narrowest)) out.narrowest = g;
    if (!out.tallest || height(g) > height(out.tallest)) out.tallest = g;
    if (!out.shortest || height(g) < height(out.shortest)) out.shortest = g;
  }
  return out;
}

/** What differs from one drawing of a glyph to another, a sentence for each kind of thing. */
export function versionDiff(a: Doc, b: Doc): string[] {
  const n = (v: number) => formatNumber(v, 2);
  const out: string[] = [];
  if (a.strokes.length !== b.strokes.length) out.push(`Lines: ${a.strokes.length} → ${b.strokes.length}`);
  const widths: string[] = [];
  const cuts: string[] = [];
  const uncounted: string[] = [];
  let moved = 0;
  let most = 0;
  let handles = 0;
  a.strokes.forEach((s, i) => {
    const t = b.strokes[i];
    if (!t) return;
    if (s.width !== t.width) widths.push(`line ${i + 1} ${n(s.width)} → ${n(t.width)}`);
    if (JSON.stringify(s.trim) !== JSON.stringify(t.trim)) cuts.push(`line ${i + 1}`);
    const shape = (x: Stroke) => x.contours.map((c) => c.nodes.length).join("+");
    if (shape(s) !== shape(t)) {
      uncounted.push(
        `Line ${i + 1} has ${shape(s)} points in the first and ${shape(t)} in the second, so its points are not compared one to one`,
      );
      return;
    }
    s.contours.forEach((c, ci) => {
      c.nodes.forEach((p, ni) => {
        const q = t.contours[ci]?.nodes[ni] as typeof p;
        const far = Math.hypot(q.x - p.x, q.y - p.y);
        if (far > 0.005) {
          moved++;
          most = Math.max(most, far);
          return;
        }
        const turned = (["in", "out"] as const).some(
          (h) => Math.hypot((q[h]?.x ?? q.x) - (p[h]?.x ?? p.x), (q[h]?.y ?? q.y) - (p[h]?.y ?? p.y)) > 0.005,
        );
        if (turned) handles++;
      });
    });
  });
  out.push(widths.length ? `Widths: ${widths.join(", ")}` : "Widths: the same");
  const sides = (["left", "right"] as const).flatMap((side, i) =>
    a.sides[i] === b.sides[i] ? [] : [`${side} ${n(a.sides[i] as number)} → ${n(b.sides[i] as number)}`],
  );
  out.push(sides.length ? `Side spaces: ${sides.join(", ")}` : "Side spaces: the same");
  const [from, to] = [docMetrics(a).advance, docMetrics(b).advance];
  out.push(from === to ? `Advance: the same, ${n(from)}` : `Advance: ${n(from)} → ${n(to)} (${to > from ? "+" : ""}${n(to - from)})`);
  out.push(moved ? `Points moved: ${moved}, by ${n(most)} units at most` : "Points moved: none");
  if (handles) out.push(`Points that stayed with a handle changed: ${handles}`);
  if (cuts.length) out.push(`Cuts differ: ${cuts.join(", ")}`);
  return [...out, ...uncounted];
}
