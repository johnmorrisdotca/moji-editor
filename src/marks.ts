/**
 * The small faults that are hard to see by eye: ends that stick out of the line they join, strokes that nearly touch,
 * lines that are nearly level or upright, and points that are nearly in one place. Pure: the pages and the tests use it.
 */
import { type Contour, dist, formatNumber, isLine, type Pt, pointOnSegment, segmentCount, segmentNodes } from "./geometry.ts";
import type { Doc } from "./model.ts";

export type MarkKind = "tip" | "gap" | "level" | "close";
export type Mark = { kind: MarkKind; at: Pt; size: number; text: string };

/** In units of a 1000-unit em: what is small enough to be a slip and not a choice. */
export const LIMITS = { least: 3, tip: 30, gap: 30, close: 8, degrees: 2, line: 40 };
const MAX_NODES = 256;
const MAX_MARKS = 128;
const CURVE_STEPS = 24;

type Poly = Pt[];
type Part = { poly: Poly; x0: number; y0: number; x1: number; y1: number };
type Piece = { parts: Part[]; half: number; trim: [number, number] | null; path: Pt[]; along: number[]; closed: boolean };

function flatten(c: Contour): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < segmentCount(c); i++) {
    const [a, b] = segmentNodes(c, i);
    const steps = isLine(a, b) ? 1 : CURVE_STEPS;
    for (let k = out.length ? 1 : 0; k <= steps; k++) out.push(k === 0 ? a : k === steps ? b : pointOnSegment(a, b, k / steps));
  }
  return out.filter((p, i) => !i || dist(p, out[i - 1] as Pt) > 1e-6).map((p) => ({ x: p.x, y: p.y }));
}

function part(poly: Poly): Part {
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  return { poly, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** A convex shape cut to the heights a flat cut leaves. */
function cut(poly: Poly, trim: [number, number] | null): Poly {
  if (!trim) return poly;
  let out = poly;
  for (const [y, side] of [
    [trim[0], 1],
    [trim[1], -1],
  ] as const) {
    const next: Poly = [];
    out.forEach((p, i) => {
      const q = out[(i + 1) % out.length] as Pt;
      const [dp, dq] = [(p.y - y) * side, (q.y - y) * side];
      if (dp >= 0) next.push(p);
      if (dp * dq < 0) next.push({ x: p.x + ((q.x - p.x) * dp) / (dp - dq), y });
    });
    out = next;
  }
  return out;
}

function lengths(path: Pt[]): number[] {
  let sum = 0;
  return path.map((p, i) => {
    if (i) sum += dist(path[i - 1] as Pt, p);
    return sum;
  });
}

/** The ink of a path as the browser strokes it: a box for each short piece, a round join between, flat ends. */
function inkOf(path: Pt[], half: number, trim: [number, number] | null, closed: boolean): Part[] {
  const parts: Part[] = [];
  const add = (poly: Poly) => {
    const kept = cut(poly, trim);
    if (kept.length > 2) parts.push(part(kept));
  };
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1] as Pt, path[i] as Pt];
    const d = dist(a, b);
    if (d < 1e-6) continue;
    const n = { x: (-(b.y - a.y) / d) * half, y: ((b.x - a.x) / d) * half };
    add([
      { x: a.x + n.x, y: a.y + n.y },
      { x: b.x + n.x, y: b.y + n.y },
      { x: b.x - n.x, y: b.y - n.y },
      { x: a.x - n.x, y: a.y - n.y },
    ]);
  }
  for (let i = closed ? 0 : 1; i < path.length - 1; i++) {
    const p = path[i] as Pt;
    add(
      Array.from({ length: 24 }, (_, k) => ({
        x: p.x + half * Math.cos((k * Math.PI) / 12),
        y: p.y + half * Math.sin((k * Math.PI) / 12),
      })),
    );
  }
  return parts;
}

function piece(c: Contour, width: number, trim: [number, number] | null): Piece | null {
  const path = flatten(c);
  if (path.length < 2) return null;
  const half = width / 2;
  const parts = inkOf(path, half, trim, c.closed);
  return parts.length ? { parts, half, trim, path, along: lengths(path), closed: c.closed } : null;
}

function toSegment(p: Pt, a: Pt, b: Pt): { d: number; on: Pt } {
  const [vx, vy] = [b.x - a.x, b.y - a.y];
  const l = vx * vx + vy * vy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l)) : 0;
  const on = { x: a.x + vx * t, y: a.y + vy * t };
  return { d: dist(p, on), on };
}

function inside(p: Pt, poly: Poly): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i] as Pt, poly[(i + 1) % poly.length] as Pt];
    const s = Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    if (s && sign && s !== sign) return false;
    sign ||= s;
  }
  return true;
}

/** How far a point is outside the nearest of the shapes; 0 inside one. Anything farther than `reach` is `reach`. */
function outside(p: Pt, parts: Part[], reach: number): number {
  let best = reach;
  for (const q of parts) {
    if (p.x < q.x0 - best || p.x > q.x1 + best || p.y < q.y0 - best || p.y > q.y1 + best) continue;
    if (inside(p, q.poly)) return 0;
    for (let i = 0; i < q.poly.length; i++) best = Math.min(best, toSegment(p, q.poly[i] as Pt, q.poly[(i + 1) % q.poly.length] as Pt).d);
  }
  return best;
}

type Near = { d: number; a: Pt; b: Pt };

function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const turn = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
}

/** The nearest places of two sets of shapes, when nearer than `reach`; a distance of 0 when they touch. */
function between(one: Part[], two: Part[], reach: number, budget: { edges: number }): Near | null {
  let best: Near | null = null;
  let limit = reach;
  for (const p of one)
    for (const q of two) {
      if (p.x0 > q.x1 + limit || q.x0 > p.x1 + limit || p.y0 > q.y1 + limit || q.y0 > p.y1 + limit) continue;
      budget.edges -= p.poly.length * q.poly.length;
      if (budget.edges < 0) return null;
      for (const [from, to, flip] of [
        [p.poly, q.poly, false],
        [q.poly, p.poly, true],
      ] as const)
        for (const v of from) {
          if (inside(v, to)) return { d: 0, a: v, b: v };
          for (let i = 0; i < to.length; i++) {
            const [a, b] = [to[i] as Pt, to[(i + 1) % to.length] as Pt];
            const { d, on } = toSegment(v, a, b);
            if (d < limit) {
              limit = d;
              best = flip ? { d, a: on, b: v } : { d, a: v, b: on };
            }
          }
        }
      for (let i = 0; i < p.poly.length; i++)
        for (let j = 0; j < q.poly.length; j++) {
          const [a, b] = [p.poly[i] as Pt, p.poly[(i + 1) % p.poly.length] as Pt];
          if (crosses(a, b, q.poly[j] as Pt, q.poly[(j + 1) % q.poly.length] as Pt)) return { d: 0, a, b: a };
        }
    }
  return best;
}

/** A point of the line at a distance along it from its start. */
function pointAt(p: Piece, want: number): Pt {
  const i = Math.max(
    1,
    p.along.findIndex((v) => v >= want - 1e-9),
  );
  const [a, b] = [p.path[i - 1] as Pt, p.path[i] as Pt];
  const t = (want - (p.along[i - 1] as number)) / ((p.along[i] as number) - (p.along[i - 1] as number));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** The two ends of an open line: the end point, the way it points, a way back along it, and its own ink far enough back. */
function ends(p: Piece, far: number) {
  if (p.closed) return [];
  const total = p.along.at(-1) as number;
  return [true, false].map((start) => {
    const at = (start ? p.path[0] : p.path.at(-1)) as Pt;
    const next = (start ? p.path[1] : p.path.at(-2)) as Pt;
    const d = dist(next, at);
    const way = { x: (at.x - next.x) / d, y: (at.y - next.y) / d };
    const back = (by: number) => pointAt(p, start ? Math.min(by, total) : Math.max(0, total - by));
    const kept = p.path.filter((_, i) => (start ? (p.along[i] as number) > far : total - (p.along[i] as number) > far));
    const rest = total > far ? inkOf(start ? [back(far), ...kept] : [...kept, back(far)], p.half, p.trim, false) : [];
    return { at, way, back, rest };
  });
}

const n0 = (v: number) => formatNumber(v, v < 10 ? 1 : 0);

function inkMarks(pieces: Piece[], unit: number): Mark[] {
  const marks: Mark[] = [];
  const budget = { edges: 100_000 };
  const tip = LIMITS.tip * unit;
  const gap = LIMITS.gap * unit;
  const short = new Set<string>();
  pieces.forEach((p, i) => {
    const others = pieces.flatMap((q, j) => (j === i ? [] : q.parts));
    ends(p, p.half * 3 + tip).forEach((end) => {
      const around = [...others, ...end.rest];
      const n = { x: -end.way.y * p.half, y: end.way.x * p.half };
      const corners = [1, -1].map((s) => ({ x: end.at.x + n.x * s, y: end.at.y + n.y * s }));
      const seen = corners.filter((c) => !p.trim || (c.y >= p.trim[0] - 0.5 && c.y <= p.trim[1] + 0.5));
      if (!seen.length) return;
      // The end joins other ink when the line runs through it just short of its end.
      const joins =
        [0, tip / 2, tip].some((far) => outside(end.back(far), around, 1) === 0) || seen.some((c) => outside(c, around, 1) === 0);
      if (joins) {
        let worst: { size: number; at: Pt } | null = null;
        for (const c of seen) {
          const size = outside(c, around, tip + unit);
          if (size > LIMITS.least * unit && size <= tip && (!worst || size > worst.size)) worst = { size, at: c };
        }
        if (worst) marks.push({ kind: "tip", at: worst.at, size: worst.size, text: `end sticks out ${n0(worst.size)}` });
        return;
      }
      const cap: Part[] = [
        part(
          cut(
            [
              corners[0] as Pt,
              corners[1] as Pt,
              { x: (corners[1] as Pt).x - end.way.x, y: (corners[1] as Pt).y - end.way.y },
              { x: (corners[0] as Pt).x - end.way.x, y: (corners[0] as Pt).y - end.way.y },
            ],
            p.trim,
          ),
        ),
      ];
      pieces.forEach((q, j) => {
        if (marks.length >= MAX_MARKS || budget.edges <= 0) return;
        const near = between(cap, j === i ? end.rest : q.parts, gap, budget);
        if (!near || near.d <= unit) return;
        short.add(`${Math.min(i, j)}:${Math.max(i, j)}`);
        marks.push({ kind: "gap", at: mid(near), size: near.d, text: `gap ${n0(near.d)}` });
      });
    });
  });
  pieces.forEach((p, i) => {
    pieces.forEach((q, j) => {
      if (marks.length >= MAX_MARKS || budget.edges <= 0 || j <= i || short.has(`${i}:${j}`)) return;
      const near = between(p.parts, q.parts, gap, budget);
      if (near && near.d > unit) marks.push({ kind: "gap", at: mid(near), size: near.d, text: `gap ${n0(near.d)}` });
    });
  });
  return marks;
}

const mid = (n: Near): Pt => ({ x: (n.a.x + n.b.x) / 2, y: (n.a.y + n.b.y) / 2 });

function lineMarks(contours: Contour[], unit: number): Mark[] {
  const marks: Mark[] = [];
  for (const c of contours)
    for (let i = 0; i < segmentCount(c); i++) {
      const [a, b] = segmentNodes(c, i);
      if (!isLine(a, b) || dist(a, b) < LIMITS.line * unit) continue;
      const [dx, dy] = [Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
      const off = Math.min(dx, dy);
      if (off < 0.05 || (Math.atan2(off, Math.max(dx, dy)) * 180) / Math.PI > LIMITS.degrees) continue;
      marks.push({
        kind: "level",
        at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        size: off,
        text: `${dy < dx ? "nearly level" : "nearly upright"}: ${n0(off)} off`,
      });
    }
  return marks;
}

function pointMarks(contours: Contour[], unit: number): Mark[] {
  const nodes = contours.flatMap((c) => c.nodes.map((n, i) => ({ n, c, i })));
  const marks: Mark[] = [];
  for (const [i, p] of nodes.entries()) {
    for (let j = i + 1; j < nodes.length; j++) {
      const q = nodes[j] as (typeof nodes)[number];
      const d = dist(p.n, q.n);
      if (d > LIMITS.close * unit) continue;
      const apart = Math.abs(p.i - q.i);
      const neighbours = p.c === q.c && (apart === 1 || (p.c.closed && apart === p.c.nodes.length - 1));
      // Two lines that end on the very same point are joined there on purpose.
      if (d < 0.05 && !neighbours) continue;
      // A tiny curve with handles is a shape of its own, as round a small dot.
      if (neighbours && !isLine(...segmentNodes(p.c, apart === 1 ? p.i : q.i))) continue;
      marks.push({ kind: "close", at: mid({ d, a: p.n, b: q.n }), size: d, text: `two points ${n0(d)} apart` });
      if (marks.length === MAX_MARKS) return marks;
    }
  }
  return marks;
}

/** Bound the work on each redraw, including curves that expand into many pieces of ink. */
export function marksOf(doc: Doc, upm = 1000): Mark[] {
  const unit = upm / 1000;
  const contours: Contour[] = [];
  let nodes = 0;
  let steps = 0;
  if (doc.strokes.length > MAX_NODES) return [];
  for (const s of doc.strokes) {
    for (const c of s.contours) {
      nodes += c.nodes.length;
      if (nodes > MAX_NODES || contours.length === MAX_NODES) return [];
      contours.push(c);
      if (s.width > 0) {
        for (let i = 0; i < segmentCount(c); i++) steps += isLine(...segmentNodes(c, i)) ? 1 : CURVE_STEPS;
      }
    }
  }
  const pieces: Piece[] = [];
  if (steps <= 512) {
    for (const s of doc.strokes) {
      if (s.width <= 0) continue;
      for (const c of s.contours) {
        const p = piece(c, s.width, s.trim);
        if (p) pieces.push(p);
      }
    }
  }
  // One place says one thing once.
  const marks: Mark[] = [];
  for (const m of [...inkMarks(pieces, unit), ...lineMarks(contours, unit), ...pointMarks(contours, unit)]) {
    if (marks.some((o) => o.kind === m.kind && dist(o.at, m.at) < 4 * unit)) continue;
    marks.push(m);
    if (marks.length === MAX_MARKS) break;
  }
  return marks;
}
