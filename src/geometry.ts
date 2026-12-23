export type Pt = { x: number; y: number };
/** A locked point keeps its place; its handles can still be moved. An even point keeps both handles the same length. */
export type Node = { x: number; y: number; in: Pt | null; out: Pt | null; smooth: boolean; locked?: boolean; even?: boolean };
export type Contour = { nodes: Node[]; closed: boolean };
export type Matrix = [number, number, number, number, number, number];
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Hit = { contour: number; segment: number; t: number; dist: number; x: number; y: number };

const TOKEN = /([MmLlHhVvCcSsQqTtZzAa])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, Z: 0 };

export const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
const same = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6;
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function collinear(n: Node): boolean {
  if (!n.in || !n.out) return false;
  const ax = n.in.x - n.x;
  const ay = n.in.y - n.y;
  const bx = n.out.x - n.x;
  const by = n.out.y - n.y;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-6 || lb < 1e-6) return false;
  return Math.abs(ax * by - ay * bx) / (la * lb) < 0.0175 && ax * bx + ay * by < 0;
}

/** Read an SVG path string into contours. Quadratic curves become cubic ones; arcs are not supported. */
export function parsePath(d: string): Contour[] {
  if (d.replace(TOKEN, "").replace(/[\s,]/g, "") !== "") throw new Error("This is not an SVG path: unexpected characters.");
  const tokens = [...d.matchAll(TOKEN)].map((m) => m[0]);
  const contours: Contour[] = [];
  let cur: Contour | null = null;
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let ctrl: Pt | null = null;
  let ctrlKind = "";
  let i = 0;
  let cmd = "";
  const begin = (px: number, py: number) => {
    cur = { nodes: [{ x: px, y: py, in: null, out: null, smooth: false }], closed: false };
    contours.push(cur);
    sx = px;
    sy = py;
  };
  const cubic = (c1: Pt, c2: Pt, p: Pt) => {
    if (!cur) begin(x, y);
    const nodes = (cur as unknown as Contour).nodes;
    const last = nodes[nodes.length - 1] as Node;
    last.out = same(c1, last) ? null : c1;
    nodes.push({ x: p.x, y: p.y, in: same(c2, p) ? null : c2, out: null, smooth: false });
  };
  while (i < tokens.length) {
    const tok = tokens[i] as string;
    if (/[A-Za-z]/.test(tok)) {
      cmd = tok;
      i++;
    } else if (cmd === "") {
      throw new Error("A path must start with M.");
    } else if (cmd === "M") {
      cmd = "L";
    } else if (cmd === "m") {
      cmd = "l";
    } else if (cmd === "Z" || cmd === "z") {
      throw new Error("Numbers after Z need a command.");
    }
    const upper = cmd.toUpperCase();
    if (upper === "A") throw new Error("Arc commands (A) are not supported; use curves.");
    const count = ARGS[upper] as number;
    const a = tokens.slice(i, i + count).map(Number);
    if (a.length < count || a.some(Number.isNaN)) throw new Error(`Not enough numbers after ${cmd}.`);
    i += count;
    const rel = cmd !== upper;
    const ox = rel ? x : 0;
    const oy = rel ? y : 0;
    if (upper !== "M" && upper !== "Z" && contours.length === 0) throw new Error("A path must start with M.");
    if (upper === "M") {
      x = (a[0] as number) + ox;
      y = (a[1] as number) + oy;
      begin(x, y);
    } else if (upper === "Z") {
      const c = cur as Contour | null;
      if (c) {
        c.closed = true;
        const first = c.nodes[0] as Node;
        const last = c.nodes[c.nodes.length - 1] as Node;
        if (c.nodes.length > 1 && same(first, last)) {
          first.in = last.in;
          c.nodes.pop();
        }
      }
      cur = null;
      x = sx;
      y = sy;
    } else if (upper === "L" || upper === "H" || upper === "V") {
      if (!cur) begin(x, y);
      if (upper === "L") {
        x = (a[0] as number) + ox;
        y = (a[1] as number) + oy;
      } else if (upper === "H") {
        x = (a[0] as number) + ox;
      } else {
        y = (a[0] as number) + oy;
      }
      (cur as unknown as Contour).nodes.push({ x, y, in: null, out: null, smooth: false });
    } else if (upper === "C" || upper === "S") {
      let c1: Pt;
      let k = 0;
      if (upper === "C") {
        c1 = { x: (a[0] as number) + ox, y: (a[1] as number) + oy };
        k = 2;
      } else {
        c1 = ctrl && ctrlKind === "C" ? { x: 2 * x - ctrl.x, y: 2 * y - ctrl.y } : { x, y };
      }
      const c2 = { x: (a[k] as number) + ox, y: (a[k + 1] as number) + oy };
      const p = { x: (a[k + 2] as number) + ox, y: (a[k + 3] as number) + oy };
      cubic(c1, c2, p);
      ctrl = c2;
      x = p.x;
      y = p.y;
    } else {
      let q: Pt;
      let k = 0;
      if (upper === "Q") {
        q = { x: (a[0] as number) + ox, y: (a[1] as number) + oy };
        k = 2;
      } else {
        q = ctrl && ctrlKind === "Q" ? { x: 2 * x - ctrl.x, y: 2 * y - ctrl.y } : { x, y };
      }
      const p = { x: (a[k] as number) + ox, y: (a[k + 1] as number) + oy };
      cubic(
        { x: x + ((q.x - x) * 2) / 3, y: y + ((q.y - y) * 2) / 3 },
        { x: p.x + ((q.x - p.x) * 2) / 3, y: p.y + ((q.y - p.y) * 2) / 3 },
        p,
      );
      ctrl = q;
      x = p.x;
      y = p.y;
    }
    ctrlKind = upper === "C" || upper === "S" ? "C" : upper === "Q" || upper === "T" ? "Q" : "";
  }
  for (const c of contours) for (const n of c.nodes) n.smooth = collinear(n);
  return contours;
}

export function formatNumber(v: number, digits = 2): string {
  const f = 10 ** digits;
  const r = Math.round(v * f) / f;
  return String(r === 0 ? 0 : r);
}

/** Write contours as an SVG path in the style of the font scripts: H and V for level lines, Q where a curve is quadratic. */
export function serialisePath(contours: Contour[], digits = 2): string {
  const n = (v: number) => formatNumber(v, digits);
  const parts: string[] = [];
  for (const c of contours) {
    const first = c.nodes[0];
    if (!first) continue;
    parts.push(`M${n(first.x)} ${n(first.y)}`);
    const count = segmentCount(c);
    for (let si = 0; si < count; si++) {
      const [a, b] = segmentNodes(c, si);
      if (isLine(a, b)) {
        if (c.closed && si === c.nodes.length - 1) continue;
        if (n(a.y) === n(b.y)) parts.push(`H${n(b.x)}`);
        else if (n(a.x) === n(b.x)) parts.push(`V${n(b.y)}`);
        else parts.push(`L${n(b.x)} ${n(b.y)}`);
        continue;
      }
      const c1 = a.out ?? a;
      const c2 = b.in ?? b;
      const q1 = { x: a.x + (c1.x - a.x) * 1.5, y: a.y + (c1.y - a.y) * 1.5 };
      const q2 = { x: b.x + (c2.x - b.x) * 1.5, y: b.y + (c2.y - b.y) * 1.5 };
      if (a.out && b.in && dist(q1, q2) < 1e-4) parts.push(`Q${n(q1.x)} ${n(q1.y)} ${n(b.x)} ${n(b.y)}`);
      else parts.push(`C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(b.x)} ${n(b.y)}`);
    }
    if (c.closed) parts.push("Z");
  }
  return parts.join(" ");
}

export function cloneContours(contours: Contour[]): Contour[] {
  return contours.map((c) => ({
    closed: c.closed,
    nodes: c.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      in: n.in && { ...n.in },
      out: n.out && { ...n.out },
      smooth: n.smooth,
      ...(n.locked ? { locked: true } : {}),
      ...(n.even ? { even: true } : {}),
    })),
  }));
}

export function segmentCount(c: Contour): number {
  return c.closed ? (c.nodes.length > 1 ? c.nodes.length : 0) : Math.max(0, c.nodes.length - 1);
}

export function segmentNodes(c: Contour, si: number): [Node, Node] {
  return [c.nodes[si] as Node, c.nodes[(si + 1) % c.nodes.length] as Node];
}

export function isLine(a: Node, b: Node): boolean {
  return !a.out && !b.in;
}

export function pointOnSegment(a: Node, b: Node, t: number): Pt {
  if (isLine(a, b)) return lerp(a, b, t);
  const c1 = a.out ?? a;
  const c2 = b.in ?? b;
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return { x: w0 * a.x + w1 * c1.x + w2 * c2.x + w3 * b.x, y: w0 * a.y + w1 * c1.y + w2 * c2.y + w3 * b.y };
}

/** Unit tangent of a segment at t, pointing from its start towards its end. */
export function tangentOnSegment(a: Node, b: Node, t: number): Pt {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (!isLine(a, b)) {
    const c1 = a.out ?? a;
    const c2 = b.in ?? b;
    const u = 1 - t;
    const tx = 3 * u * u * (c1.x - a.x) + 6 * u * t * (c2.x - c1.x) + 3 * t * t * (b.x - c2.x);
    const ty = 3 * u * u * (c1.y - a.y) + 6 * u * t * (c2.y - c1.y) + 3 * t * t * (b.y - c2.y);
    if (Math.hypot(tx, ty) > 1e-9) {
      dx = tx;
      dy = ty;
    } else if (t < 0.5 && !same(c2, a)) {
      dx = c2.x - a.x;
      dy = c2.y - a.y;
    } else if (t >= 0.5 && !same(c1, b)) {
      dx = b.x - c1.x;
      dy = b.y - c1.y;
    }
  }
  const l = Math.hypot(dx, dy) || 1;
  return { x: dx / l, y: dy / l };
}

function segmentLength(a: Node, b: Node): number {
  if (isLine(a, b)) return dist(a, b);
  const c1 = a.out ?? a;
  const c2 = b.in ?? b;
  return dist(a, c1) + dist(c1, c2) + dist(c2, b);
}

/** The nearest place on any segment to a point. */
export function nearestOnContours(contours: Contour[], p: Pt): Hit | null {
  let best: Hit | null = null;
  const consider = (ci: number, si: number, p0: Pt, p1: Pt, t0: number, t1: number) => {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - p0.x) * dx + (p.y - p0.y) * dy) / len2));
    const x = p0.x + dx * k;
    const y = p0.y + dy * k;
    const d = Math.hypot(p.x - x, p.y - y);
    if (!best || d < best.dist) best = { contour: ci, segment: si, t: t0 + (t1 - t0) * k, dist: d, x, y };
  };
  contours.forEach((c, ci) => {
    for (let si = 0; si < segmentCount(c); si++) {
      const [a, b] = segmentNodes(c, si);
      if (isLine(a, b)) {
        consider(ci, si, a, b, 0, 1);
        continue;
      }
      const steps = 32;
      let prev: Pt = a;
      for (let k = 1; k <= steps; k++) {
        const pt = pointOnSegment(a, b, k / steps);
        consider(ci, si, prev, pt, (k - 1) / steps, k / steps);
        prev = pt;
      }
    }
  });
  return best;
}

function grow(box: Box | null, x: number, y: number): Box {
  if (!box) return { x0: x, y0: y, x1: x, y1: y };
  if (x < box.x0) box.x0 = x;
  if (x > box.x1) box.x1 = x;
  if (y < box.y0) box.y0 = y;
  if (y > box.y1) box.y1 = y;
  return box;
}

export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (!a) return b && { ...b };
  if (!b) return { ...a };
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/**
 * The box around contours stroked at a width (butt caps, round joins) and cut flat at trim[0] and trim[1].
 * Width 0 means a filled shape. Found by sampling, good to about a unit.
 */
export function strokeBounds(contours: Contour[], width: number, trim: [number, number] | null = null): Box | null {
  const top = trim ? trim[0] : Number.NEGATIVE_INFINITY;
  const bottom = trim ? trim[1] : Number.POSITIVE_INFINITY;
  const h = width / 2;
  let box: Box | null = null;
  const span = (ax: number, ay: number, bx: number, by: number) => {
    if ((ay < top && by < top) || (ay > bottom && by > bottom)) return;
    for (const [px, py, qx, qy] of [
      [ax, ay, bx, by],
      [bx, by, ax, ay],
    ] as const) {
      if (py < top) box = grow(box, px + ((qx - px) * (top - py)) / (qy - py), top);
      else if (py > bottom) box = grow(box, px + ((qx - px) * (bottom - py)) / (qy - py), bottom);
      else box = grow(box, px, py);
    }
  };
  const join = (p: Pt, t1: Pt, t2: Pt) => {
    const cross = t1.x * t2.y - t1.y * t2.x;
    const dot = t1.x * t2.x + t1.y * t2.y;
    if (Math.abs(cross) < 0.02 && dot > 0) return;
    const s = cross > 0 ? -1 : 1;
    const o1 = { x: -t1.y * s, y: t1.x * s };
    const turn = Math.atan2(cross, dot);
    const steps = Math.max(2, Math.ceil(Math.abs(turn) / 0.06));
    for (let k = 0; k <= steps; k++) {
      const ang = (turn * k) / steps;
      const x = p.x + h * (o1.x * Math.cos(ang) - o1.y * Math.sin(ang));
      const y = p.y + h * (o1.x * Math.sin(ang) + o1.y * Math.cos(ang));
      if (y >= top && y <= bottom) box = grow(box, x, y);
    }
  };
  for (const c of contours) {
    const count = segmentCount(c);
    for (let si = 0; si < count; si++) {
      const [a, b] = segmentNodes(c, si);
      const steps = Math.max(isLine(a, b) ? 2 : 8, Math.min(600, Math.ceil(segmentLength(a, b) / 2)));
      let prev: [number, number, number, number] | null = null;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        const p = pointOnSegment(a, b, t);
        if (h === 0) {
          box = grow(box, p.x, Math.max(top, Math.min(bottom, p.y)));
          continue;
        }
        const tan = tangentOnSegment(a, b, t);
        const edge: [number, number, number, number] = [p.x - tan.y * h, p.y + tan.x * h, p.x + tan.y * h, p.y - tan.x * h];
        span(...edge);
        if (prev) {
          span(prev[0], prev[1], edge[0], edge[1]);
          span(prev[2], prev[3], edge[2], edge[3]);
        }
        prev = edge;
      }
      if (h > 0 && (si > 0 || c.closed)) {
        const [pa, pb] = segmentNodes(c, (si - 1 + count) % count);
        join(a, tangentOnSegment(pa, pb, 1), tangentOnSegment(a, b, 0));
      }
    }
  }
  return box;
}

export function applyMatrix(m: Matrix, p: Pt): Pt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

export function invertMatrix(m: Matrix): Matrix {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export function transformContours(contours: Contour[], m: Matrix): Contour[] {
  return contours.map((c) => ({
    closed: c.closed,
    nodes: c.nodes.map((n) => ({
      ...applyMatrix(m, n),
      in: n.in && applyMatrix(m, n.in),
      out: n.out && applyMatrix(m, n.out),
      smooth: n.smooth,
      ...(n.locked ? { locked: true } : {}),
      ...(n.even ? { even: true } : {}),
    })),
  }));
}

export function roundContours(contours: Contour[]): void {
  for (const c of contours)
    for (const n of c.nodes) {
      if (!n.locked) {
        n.x = Math.round(n.x);
        n.y = Math.round(n.y);
      }
      if (n.in) n.in = { x: Math.round(n.in.x), y: Math.round(n.in.y) };
      if (n.out) n.out = { x: Math.round(n.out.x), y: Math.round(n.out.y) };
    }
}

/** Angle of the line through a and b as seen on screen (y grows downwards): 0 = level, 90 = upright, always 0 to 180. */
export function lineAngle(a: Pt, b: Pt): number {
  const deg = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI;
  const r = ((deg % 180) + 180) % 180;
  return Math.abs(r - 180) < 1e-9 ? 0 : r;
}

/** How far a line at angle `from` must turn to lie along `to`, both as lineAngle gives them: more than -90, at most 90. */
export function angleBetween(from: number, to: number): number {
  const d = (((to - from) % 180) + 180) % 180;
  return d > 90 ? d - 180 : d;
}

/**
 * The nearest segment of several shapes, each drawn moved by (dx, dy), within `reach` of a point.
 * Of two equally near, the shape listed first wins.
 */
export function nearestSegment(
  shapes: { contours: Contour[]; dx: number; dy: number }[],
  p: Pt,
  reach: number,
): { shape: number; hit: Hit } | null {
  let best: { shape: number; hit: Hit } | null = null;
  shapes.forEach((s, i) => {
    const hit = nearestOnContours(s.contours, { x: p.x - s.dx, y: p.y - s.dy });
    if (hit && hit.dist <= reach && (!best || hit.dist < best.hit.dist)) best = { shape: i, hit };
  });
  return best;
}

/** The nearest point (not handle) of several shapes, each drawn moved by (dx, dy), within `reach` of a place. */
export function nearestNode(
  shapes: { contours: Contour[]; dx: number; dy: number }[],
  p: Pt,
  reach: number,
): { shape: number; contour: number; node: number; dist: number } | null {
  let best: { shape: number; contour: number; node: number; dist: number } | null = null;
  shapes.forEach((s, shape) => {
    s.contours.forEach((c, contour) => {
      c.nodes.forEach((n, node) => {
        const d = Math.hypot(n.x + s.dx - p.x, n.y + s.dy - p.y);
        if (d <= reach && (!best || d < best.dist)) best = { shape, contour, node, dist: d };
      });
    });
  });
  return best;
}

/** From one point to another: straight distance, across (x), down (y, as on screen) and the angle of the line between them. */
export function gap(a: Pt, b: Pt): { distance: number; across: number; down: number; angle: number } {
  return { distance: dist(a, b), across: b.x - a.x, down: b.y - a.y, angle: lineAngle(a, b) };
}

const halfTurn = (deg: number) => {
  const r = ((deg % 180) + 180) % 180;
  return Math.abs(r - 180) < 1e-9 ? 0 : r;
};
/** The same lean on the other side of the upright: 70 becomes 110. */
export const mirrorAngle = (deg: number) => halfTurn(180 - deg);

/** How far the second line is from being the same as the first: parallel, or mirrored about the upright. */
export function angleGap(first: number, second: number, mirrored = false): number {
  return angleBetween(first, mirrored ? mirrorAngle(second) : second);
}

/**
 * The angles two lines take to become the same: the first's, the second's, or halfway between by the shorter turn.
 * Mirrored, "the same" means the same lean on opposite sides of the upright, as the two sides of an A.
 */
export function sameAngles(first: number, second: number, how: "first" | "second" | "average", mirrored = false): [number, number] {
  const seen = mirrored ? mirrorAngle(second) : second;
  const to = halfTurn(how === "first" ? first : how === "second" ? seen : first + angleBetween(first, seen) / 2);
  return [to, mirrored ? mirrorAngle(to) : to];
}

/** The ends of a line as [the one that stays, the one that moves] when it is turned. A locked end stays; null when both are locked. */
export function turnEnds(a: Node, b: Node, endStays: boolean): [Node, Node] | null {
  const [stays, moves] = endStays ? [b, a] : [a, b];
  if (!moves.locked) return [stays, moves];
  return stays.locked ? null : [moves, stays];
}

/**
 * True when the end of a segment is the better one to keep still while the line turns: it joins another segment or sits
 * on one of the given heights (a guide, the baseline), and the start does neither.
 */
export function endStaysByDefault(c: Contour, si: number, heights: number[]): boolean {
  const [a, b] = segmentNodes(c, si);
  const on = (n: Node) => heights.some((y) => Math.abs(n.y - y) < 0.5);
  const startHeld = c.closed || si > 0 || on(a);
  const endHeld = c.closed || si < segmentCount(c) - 1 || on(b);
  return endHeld && !startHeld;
}

/**
 * Turn lines, each given as [the end that stays, the end that moves], to their angles, keeping their lengths.
 * False, and nothing moves, when two of them would move the same point.
 */
export function turnLines(lines: [Node, Node][], angles: number[]): boolean {
  if (lines.some(([, m], i) => lines.some(([, other], j) => j > i && other === m))) return false;
  const order = lines
    .map((_, i) => i)
    .sort((i, j) => Number(lines.some(([s]) => s === lines[j]?.[1])) - Number(lines.some(([s]) => s === lines[i]?.[1])));
  for (const i of order) {
    const [stays, moves] = lines[i] as [Node, Node];
    const to = rotateTo(stays, moves, angles[i] as number);
    moveNode(moves, to.x - moves.x, to.y - moves.y);
  }
  return true;
}

/** Turn the line pivot→end to a line angle, keeping its length and the way it points (never flipping it over). */
export function rotateTo(pivot: Pt, end: Pt, deg: number): Pt {
  const len = dist(pivot, end);
  const now = Math.atan2(pivot.y - end.y, end.x - pivot.x);
  let want = (deg * Math.PI) / 180;
  while (want - now > Math.PI / 2) want -= Math.PI;
  while (now - want > Math.PI / 2) want += Math.PI;
  return { x: pivot.x + len * Math.cos(want), y: pivot.y - len * Math.sin(want) };
}

export function setLength(pivot: Pt, end: Pt, length: number): Pt {
  const len = dist(pivot, end);
  if (len < 1e-9) return { x: pivot.x + length, y: pivot.y };
  return { x: pivot.x + ((end.x - pivot.x) * length) / len, y: pivot.y + ((end.y - pivot.y) * length) / len };
}

/** Move a point and its handles together. A locked point stays where it is. */
export function moveNode(n: Node, dx: number, dy: number): void {
  if (n.locked) return;
  n.x += dx;
  n.y += dy;
  if (n.in) n.in = { x: n.in.x + dx, y: n.in.y + dy };
  if (n.out) n.out = { x: n.out.x + dx, y: n.out.y + dy };
}

export type Alignment = "top" | "middle" | "bottom" | "left" | "centre" | "right";

/**
 * Line points up on one side of their own bounds, or on its middle. Handles move with their points.
 * Top is the smallest y, as seen on screen. With whole set, the shared value is a whole unit.
 * Locked points stay put and the others line up with them: the bounds are then those of the locked points alone.
 */
export function alignNodes(nodes: Node[], how: Alignment, whole = false): void {
  if (nodes.length < 2) return;
  const axis = how === "left" || how === "centre" || how === "right" ? "x" : "y";
  const fixed = nodes.filter((n) => n.locked);
  const values = (fixed.length ? fixed : nodes).map((n) => n[axis]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  let to = how === "top" || how === "left" ? low : how === "bottom" || how === "right" ? high : (low + high) / 2;
  if (whole && !fixed.length) to = Math.round(to);
  for (const n of nodes) moveNode(n, axis === "x" ? to - n.x : 0, axis === "y" ? to - n.y : 0);
}

export function setLocked(nodes: Node[], locked: boolean): void {
  for (const n of nodes) {
    if (locked) n.locked = true;
    else delete n.locked;
  }
}

/** Lock the points of new contours that sit exactly where a locked point of the old ones sat. */
export function carryLocks(from: Contour[], to: Contour[]): void {
  const held = new Set<string>();
  for (const c of from) for (const n of c.nodes) if (n.locked) held.add(`${n.x},${n.y}`);
  if (held.size) for (const c of to) for (const n of c.nodes) if (held.has(`${n.x},${n.y}`)) n.locked = true;
}

/** Where the points with a mark are, as [contour, point] pairs. */
export function markedIndexes(contours: Contour[], mark: "locked" | "even"): [number, number][] {
  const out: [number, number][] = [];
  contours.forEach((c, ci) => {
    c.nodes.forEach((n, ni) => {
      if (n[mark]) out.push([ci, ni]);
    });
  });
  return out;
}

export const lockedIndexes = (contours: Contour[]) => markedIndexes(contours, "locked");

/** Put a handle somewhere. On a smooth point the opposite handle turns to stay in line and keeps its length. */
export function moveHandle(n: Node, which: "in" | "out", to: Pt, even = false): void {
  n[which] = { x: to.x, y: to.y };
  const other = which === "in" ? "out" : "in";
  const o = n[other];
  if (!n.smooth || !o) return;
  const len = dist(n, to);
  if (len < 1e-9) return;
  const ol = even || n.even ? len : dist(n, o);
  n[other] = { x: n.x - ((to.x - n.x) * ol) / len, y: n.y - ((to.y - n.y) * ol) / len };
}

/** True when a point's two handles can be kept even: it is smooth and has both. */
export const canEven = (n: Node): boolean => n.smooth && Boolean(n.in && n.out);

/** Give both handles of a smooth point one length: that of the named handle, or of the longer one. */
export function evenHandles(n: Node, from?: "in" | "out"): void {
  if (!canEven(n)) return;
  const which = from ?? (dist(n, n.in as Pt) >= dist(n, n.out as Pt) ? "in" : "out");
  moveHandle(n, which, n[which] as Pt, true);
}

/** Make a point smooth (handles in one line, made if missing) or a corner (handles free). */
export function setSmooth(c: Contour, i: number, smooth: boolean): void {
  const n = c.nodes[i] as Node;
  if (!smooth) {
    n.smooth = false;
    return;
  }
  const len = c.nodes.length;
  const prev = c.closed || i > 0 ? (c.nodes[(i - 1 + len) % len] as Node) : null;
  const next = c.closed || i < len - 1 ? (c.nodes[(i + 1) % len] as Node) : null;
  let dx: number;
  let dy: number;
  if (n.in && n.out) {
    dx = n.out.x - n.in.x;
    dy = n.out.y - n.in.y;
  } else {
    const from = prev ?? n;
    const to = next ?? n;
    dx = to.x - from.x;
    dy = to.y - from.y;
  }
  const l = Math.hypot(dx, dy);
  if (l < 1e-9) return;
  dx /= l;
  dy /= l;
  if (prev) {
    const il = n.in ? dist(n, n.in) : dist(n, prev) / 3;
    n.in = { x: n.x - dx * il, y: n.y - dy * il };
  }
  if (next) {
    const ol = n.out ? dist(n, n.out) : dist(n, next) / 3;
    n.out = { x: n.x + dx * ol, y: n.y + dy * ol };
  }
  n.smooth = Boolean(prev && next);
}

/** Add a point on a segment without changing its shape. Returns the new point's index. */
export function insertNode(c: Contour, si: number, t: number): number {
  const [a, b] = segmentNodes(c, si);
  let node: Node;
  if (isLine(a, b)) {
    node = { ...lerp(a, b, t), in: null, out: null, smooth: false };
  } else {
    const c1 = a.out ?? a;
    const c2 = b.in ?? b;
    const p01 = lerp(a, c1, t);
    const p12 = lerp(c1, c2, t);
    const p23 = lerp(c2, b, t);
    const p012 = lerp(p01, p12, t);
    const p123 = lerp(p12, p23, t);
    a.out = p01;
    b.in = p23;
    node = { ...lerp(p012, p123, t), in: p012, out: p123, smooth: true };
  }
  c.nodes.splice(si + 1, 0, node);
  return si + 1;
}

export function deleteNode(c: Contour, i: number): void {
  c.nodes.splice(i, 1);
  if (c.nodes.length < 2) c.closed = false;
}

export function segmentToLine(c: Contour, si: number): void {
  const [a, b] = segmentNodes(c, si);
  a.out = null;
  b.in = null;
  a.smooth = false;
  b.smooth = false;
}

export function segmentToCurve(c: Contour, si: number): void {
  const [a, b] = segmentNodes(c, si);
  if (!a.out) a.out = lerp(a, b, 1 / 3);
  if (!b.in) b.in = lerp(a, b, 2 / 3);
}

export function reverseContour(c: Contour): void {
  c.nodes.reverse();
  for (const n of c.nodes) {
    const t = n.in;
    n.in = n.out;
    n.out = t;
  }
}

export type InkAlign = "left" | "centre" | "right";

/**
 * How far across to draw a second glyph so that its ink meets the first one's by the stated rule: left edges together,
 * centres together or right edges together. Ink is the extent of the built strokes, not the centre lines or the advance.
 */
export function inkShift(live: Box | null, other: Box | null, align: InkAlign): number {
  if (!live || !other) return 0;
  return Math.round((inkAt(live, align) - inkAt(other, align)) * 100) / 100;
}

/** The x of a glyph's ink that the rule lines up: its left edge, its centre or its right edge. */
export function inkAt(box: Box, align: InkAlign): number {
  return align === "left" ? box.x0 : align === "right" ? box.x1 : (box.x0 + box.x1) / 2;
}

/**
 * The marks of a ruler along a stretch of the canvas. Labelled marks fall on 1, 5, 10, 50, 100 … units, the smallest
 * of those that keeps them 44 px apart, with four lighter marks between each pair.
 */
export function rulerTicks(from: number, to: number, unitsPerPx: number): { step: number; labels: number[]; small: number[] } {
  const step = [1, 5, 10, 50, 100, 500, 1000, 5000].find((s) => s / unitsPerPx >= 44) ?? 10000;
  const labels: number[] = [];
  const small: number[] = [];
  for (let i = Math.ceil((from * 5) / step); (i * step) / 5 <= to; i++) (i % 5 === 0 ? labels : small).push(Math.round(i * step * 2) / 10);
  return { step, labels, small };
}

/** A straight guide: axis "y" is a level line at that height, axis "x" an upright line at that x. */
export type Guide = { axis: "x" | "y"; at: number };

/**
 * Where a dragged point lands. On each axis the nearest guide within reach takes it, and a guide wins over the grid;
 * with no guide in reach the point goes to a whole number when the grid is on, else it stays.
 */
export function snapToGuides(p: Pt, guides: Guide[], reach: number, grid: boolean): Pt {
  const on = (axis: "x" | "y") => {
    let best: number | null = null;
    for (const g of guides)
      if (g.axis === axis && Math.abs(g.at - p[axis]) <= reach && (best === null || Math.abs(g.at - p[axis]) < Math.abs(best - p[axis])))
        best = g.at;
    return best ?? (grid ? Math.round(p[axis]) : p[axis]);
  };
  return { x: on("x"), y: on("y") };
}

/** The guide nearest to a point, measured across the guide, or -1 when none is within reach. */
export function nearestGuide(guides: Guide[], p: Pt, reach = Number.POSITIVE_INFINITY): number {
  let best = -1;
  guides.forEach((g, i) => {
    const d = Math.abs(g.at - p[g.axis]);
    if (d <= reach && (best < 0 || d < Math.abs((guides[best] as Guide).at - p[(guides[best] as Guide).axis]))) best = i;
  });
  return best;
}

/** Put points on a guide, each with its handles. A locked point stays where it is. */
export function alignToGuide(nodes: Node[], guide: Guide): void {
  for (const n of nodes) moveNode(n, guide.axis === "x" ? guide.at - n.x : 0, guide.axis === "y" ? guide.at - n.y : 0);
}
