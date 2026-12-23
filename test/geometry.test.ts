import { describe, expect, it } from "vitest";
import {
  alignNodes,
  alignToGuide,
  angleBetween,
  angleGap,
  type Contour,
  canEven,
  carryLocks,
  cloneContours,
  deleteNode,
  endStaysByDefault,
  evenHandles,
  gap,
  inkShift,
  insertNode,
  invertMatrix,
  lineAngle,
  lockedIndexes,
  moveHandle,
  moveNode,
  type Node,
  nearestGuide,
  nearestNode,
  nearestOnContours,
  nearestSegment,
  parsePath,
  pointOnSegment,
  reverseContour,
  rotateTo,
  roundContours,
  rulerTicks,
  sameAngles,
  segmentCount,
  segmentToCurve,
  segmentToLine,
  serialisePath,
  setLength,
  setLocked,
  setSmooth,
  snapToGuides,
  strokeBounds,
  transformContours,
  turnEnds,
  turnLines,
} from "../src/geometry.ts";

const R = "M75 700 V75 H401 C639 75 639 381 401 381 H219 M394 382 L652 755";
const AMP = "M707 653 L202 278 C76 182 155 49 307 49 Q450 49 450 219 M203 284 C-37 341 8 650 270 650 Q524 650 652 330";
const first = (d: string) => parsePath(d)[0] as Contour;
const node = (c: Contour, i: number) => c.nodes[i] as Node;

describe("parsePath and serialisePath", () => {
  it("writes the font script's own strings back unchanged", () => {
    for (const d of [
      R,
      AMP,
      "M75 0 V470 Q75 625 236 625 H563",
      "M376 68 C-26 68 -26 632 376 632 C778 632 778 68 376 68 Z",
      "M0 75 H658 M329 75 V700",
      "M101 91 H484 Q654 91 654 260 V607 H270 Q101 607 101 438 Z",
    ])
      expect(serialisePath(parsePath(d))).toBe(d);
  });

  it("reads subpaths, lines and curves", () => {
    const c = parsePath(R);
    expect(c).toHaveLength(2);
    expect(c[0]?.nodes).toHaveLength(5);
    expect(c[0]?.closed).toBe(false);
    expect(node(c[0] as Contour, 2).out).toEqual({ x: 639, y: 75 });
    expect(node(c[0] as Contour, 3).in).toEqual({ x: 639, y: 381 });
    expect(node(c[0] as Contour, 1).out).toBeNull();
  });

  it("reads relative commands, S, T and numbers written without spaces", () => {
    expect(serialisePath(parsePath("m10 10 l10 0 v10 h-10 z"))).toBe("M10 10 H20 V20 H10 Z");
    expect(serialisePath(parsePath("M0 0C0 10 10 20 20 20S40 10 40 0"))).toBe("M0 0 C0 10 10 20 20 20 C30 20 40 10 40 0");
    expect(serialisePath(parsePath("M0 0Q10 10 20 0T40 0"))).toBe("M0 0 Q10 10 20 0 Q30 -10 40 0");
    expect(serialisePath(parsePath("M36 -58 282 549C327 662 462 662 507 549L753-58"))).toBe(
      "M36 -58 L282 549 C327 662 462 662 507 549 L753 -58",
    );
    expect(serialisePath(parsePath("M1.5.5L-2-3"))).toBe("M1.5 0.5 L-2 -3");
  });

  it("reads the circle the font script builds from relative curves", () => {
    const c = first("M37 152 c0 -60.75 49.25 -110 110 -110 s110 49.25 110 110 s-49.25 110 -110 110 s-110 -49.25 -110 -110Z");
    expect(c.closed).toBe(true);
    expect(c.nodes).toHaveLength(4);
    expect(c.nodes.every((n) => n.smooth)).toBe(true);
  });

  it("marks a point smooth only when its handles are in one line", () => {
    const c = first("M0 0 C0 50 50 100 100 100 C150 100 200 50 200 0 C200 -50 260 -50 300 0");
    expect(node(c, 1).smooth).toBe(true);
    expect(node(c, 2).smooth).toBe(true);
    expect(node(first("M0 0 C0 50 50 100 100 100 C100 50 200 50 200 0"), 1).smooth).toBe(false);
  });

  it("refuses arcs and text that is not a path", () => {
    expect(() => parsePath("M0 0 A5 5 0 0 1 10 10")).toThrow(/Arc/);
    expect(() => parsePath("hello")).toThrow();
    expect(() => parsePath("10 10 L20 20")).toThrow(/start with M/);
    expect(() => parsePath("M0 0 L10")).toThrow(/Not enough/);
  });

  it("keeps a moved curve as a cubic with at most two decimals", () => {
    const c = first("M75 0 V470 Q75 625 236 625 H563");
    moveNode(node(c, 1), 10, 0);
    expect(serialisePath([c])).toBe("M75 0 L85 470 C85 573.33 128.67 625 236 625 H563");
  });
});

describe("point edits", () => {
  it("moves a point with its handles", () => {
    const c = first(R);
    moveNode(node(c, 2), 5, -5);
    expect(node(c, 2)).toMatchObject({ x: 406, y: 70, out: { x: 644, y: 70 } });
  });

  it("turns the opposite handle of a smooth point and keeps its length", () => {
    const c = first("M0 0 C0 50 50 100 100 100 C150 100 200 50 200 0");
    const n = node(c, 1);
    moveHandle(n, "out", { x: 100, y: 160 });
    expect(n.in?.x).toBeCloseTo(100);
    expect(n.in?.y).toBeCloseTo(50);
    n.smooth = false;
    moveHandle(n, "out", { x: 160, y: 100 });
    expect(n.in?.y).toBeCloseTo(50);
  });

  it("makes a corner smooth by adding handles along its neighbours", () => {
    const c = first("M0 0 L100 100 L200 0");
    setSmooth(c, 1, true);
    const n = node(c, 1);
    expect(n.smooth).toBe(true);
    expect(n.in?.y).toBeCloseTo(100);
    expect(n.out?.y).toBeCloseTo(100);
    expect(n.in?.x).toBeLessThan(100);
    expect(n.out?.x).toBeGreaterThan(100);
    setSmooth(c, 1, false);
    expect(n.smooth).toBe(false);
    expect(n.in).not.toBeNull();
  });

  it("gives an end point one handle only", () => {
    const c = first("M0 0 L100 100 L200 0");
    setSmooth(c, 0, true);
    expect(node(c, 0).in).toBeNull();
    expect(node(c, 0).out).not.toBeNull();
    expect(node(c, 0).smooth).toBe(false);
  });

  it("adds a point on a curve without changing the curve", () => {
    const c = first(AMP);
    const before = cloneContours([c])[0] as Contour;
    const probe = pointOnSegment(node(before, 1), node(before, 2), 0.25);
    const i = insertNode(c, 1, 0.5);
    expect(i).toBe(2);
    expect(c.nodes).toHaveLength(5);
    const again = pointOnSegment(node(c, 1), node(c, 2), 0.5);
    expect(again.x).toBeCloseTo(probe.x, 6);
    expect(again.y).toBeCloseTo(probe.y, 6);
    expect(node(c, 2).smooth).toBe(true);
  });

  it("adds a point on a line and on the closing segment", () => {
    const c = first("M0 0 H100 V100 Z");
    expect(segmentCount(c)).toBe(3);
    expect(insertNode(c, 2, 0.5)).toBe(3);
    expect(node(c, 3)).toMatchObject({ x: 50, y: 50, in: null, out: null });
    expect(serialisePath([c])).toBe("M0 0 H100 V100 L50 50 Z");
  });

  it("deletes a point and joins its neighbours", () => {
    const c = first(R);
    deleteNode(c, 1);
    expect(serialisePath([c])).toBe("M75 700 L401 75 C639 75 639 381 401 381 H219");
    const o = first("M376 68 C-26 68 -26 632 376 632 C778 632 778 68 376 68 Z");
    deleteNode(o, 1);
    expect(o.closed).toBe(false);
  });

  it("turns a segment straight or curved", () => {
    const c = first(R);
    segmentToLine(c, 2);
    expect(serialisePath([c])).toBe("M75 700 V75 H401 V381 H219");
    segmentToCurve(c, 2);
    expect(node(c, 2).out).toEqual({ x: 401, y: 177 });
    expect(node(c, 3).in).toEqual({ x: 401, y: 279 });
  });

  it("reverses a contour", () => {
    const c = first("M75 0 V470 Q75 625 236 625 H563");
    reverseContour(c);
    expect(serialisePath([c])).toBe("M563 625 H236 Q75 625 75 470 V0");
  });

  it("rounds every coordinate to whole units", () => {
    const c = parsePath("M0.4 0.6 C10.2 10.7 20.5 20.4 30.1 30.9");
    roundContours(c);
    expect(serialisePath(c)).toBe("M0 1 C10 11 21 20 30 31");
  });

  it("finds the nearest place on a path", () => {
    const hit = nearestOnContours(parsePath(R), { x: 500, y: 560 });
    expect(hit?.contour).toBe(1);
    expect(hit?.segment).toBe(0);
    expect(hit?.dist).toBeLessThan(15);
    const onCurve = nearestOnContours(parsePath(R), { x: 580, y: 228 });
    expect(onCurve).toMatchObject({ contour: 0, segment: 2 });
    expect(onCurve?.t).toBeCloseTo(0.5, 1);
    expect(nearestOnContours([], { x: 0, y: 0 })).toBeNull();
  });
});

describe("alignNodes", () => {
  const loop = () => {
    const c = parsePath(AMP);
    return [node(c[0] as Contour, 1), node(c[1] as Contour, 0), node(c[0] as Contour, 3)];
  };

  it("levels points at the top, the middle or the bottom of their bounds", () => {
    const want = { top: 219, middle: 251.5, bottom: 284 } as const;
    for (const how of ["top", "middle", "bottom"] as const) {
      const nodes = loop();
      alignNodes(nodes, how);
      expect(nodes.map((n) => n.y)).toEqual([want[how], want[how], want[how]]);
      expect(nodes.map((n) => n.x)).toEqual([202, 203, 450]);
    }
  });

  it("lines points up at the left, the centre or the right", () => {
    const want = { left: 202, centre: 326, right: 450 } as const;
    for (const how of ["left", "centre", "right"] as const) {
      const nodes = loop();
      alignNodes(nodes, how);
      expect(nodes.map((n) => n.x)).toEqual([want[how], want[how], want[how]]);
      expect(nodes.map((n) => n.y)).toEqual([278, 284, 219]);
    }
  });

  it("moves each point's handles with it, so curves keep their shape", () => {
    const [a, b] = loop() as [Node, Node, Node];
    alignNodes([a, b], "middle");
    expect(a).toMatchObject({ x: 202, y: 281, out: { x: 76, y: 185 } });
    expect(b).toMatchObject({ x: 203, y: 281, out: { x: -37, y: 338 } });
    alignNodes([a, b], "right");
    expect(a).toMatchObject({ x: 203, y: 281, out: { x: 77, y: 185 } });
    expect(b.out).toEqual({ x: -37, y: 338 });
  });

  it("lands on a whole unit when asked to", () => {
    const c = first("M0 223 L100 226 L200 226.4");
    alignNodes([node(c, 0), node(c, 1)], "middle");
    expect(node(c, 0).y).toBe(224.5);
    alignNodes([node(c, 0), node(c, 2)], "middle", true);
    expect([node(c, 0).y, node(c, 2).y]).toEqual([225, 225]);
    const e = first("M0 223.2 L100 226.6");
    alignNodes(e.nodes, "bottom", true);
    expect(e.nodes.map((n) => n.y)).toEqual([227, 227]);
    const d = first("M0.4 0 L10.4 50");
    alignNodes(d.nodes, "left", true);
    expect(d.nodes.map((n) => n.x)).toEqual([0, 0]);
  });

  it("leaves one point alone", () => {
    const c = first("M5 5 L9 9");
    alignNodes([node(c, 0)], "bottom", true);
    alignNodes([], "top");
    expect(serialisePath([c])).toBe("M5 5 L9 9");
  });
});

describe("locked points", () => {
  it("stay where they are when moved, nudged or rounded", () => {
    const c = first("M0.4 0.4 C0.4 50.4 50 100 100 100 L200 0");
    setLocked([node(c, 0)], true);
    moveNode(node(c, 0), 10, 10);
    moveNode(node(c, 1), 10, 10);
    expect(node(c, 0)).toMatchObject({ x: 0.4, y: 0.4, out: { x: 0.4, y: 50.4 }, locked: true });
    expect(node(c, 1)).toMatchObject({ x: 110, y: 110, in: { x: 60, y: 110 } });
    roundContours([c]);
    expect(node(c, 0)).toMatchObject({ x: 0.4, y: 0.4, out: { x: 0, y: 50 } });
    setLocked([node(c, 0)], false);
    expect("locked" in node(c, 0)).toBe(false);
    moveNode(node(c, 0), 10, 10);
    expect(node(c, 0)).toMatchObject({ x: 10.4, y: 10.4 });
  });

  it("can still have their handles moved and be made smooth or a corner", () => {
    const c = first("M0 0 C0 50 50 100 100 100 C150 100 200 50 200 0");
    const n = node(c, 1);
    setLocked([n], true);
    moveHandle(n, "out", { x: 100, y: 160 });
    expect(n).toMatchObject({ x: 100, y: 100, out: { x: 100, y: 160 } });
    expect(n.in?.y).toBeCloseTo(50);
    const corner = first("M0 0 L100 100 L200 0");
    setLocked([node(corner, 1)], true);
    setSmooth(corner, 1, true);
    expect(node(corner, 1)).toMatchObject({ x: 100, y: 100, smooth: true, locked: true });
    expect(node(corner, 1).out).not.toBeNull();
  });

  it("do not move when aligned: the other points line up with them", () => {
    const c = first("M0 223 L100 227 L200 240");
    setLocked([node(c, 1)], true);
    for (const how of ["top", "middle", "bottom"] as const) {
      const copy = cloneContours([c])[0] as Contour;
      alignNodes(copy.nodes, how, true);
      expect(copy.nodes.map((n) => n.y)).toEqual([227, 227, 227]);
      expect(copy.nodes.map((n) => n.x)).toEqual([0, 100, 200]);
    }
    setLocked([node(c, 2)], true);
    alignNodes(c.nodes, "middle", true);
    expect(c.nodes.map((n) => n.y)).toEqual([233.5, 227, 240]);
    alignNodes(c.nodes, "left");
    expect(c.nodes.map((n) => n.x)).toEqual([100, 100, 200]);
  });

  it("keep their lock when neighbours are added or deleted, and through copies", () => {
    const c = first("M0 0 L100 0 L200 0 L300 0");
    setLocked([node(c, 2)], true);
    insertNode(c, 0, 0.5);
    expect(c.nodes.map((n) => Boolean(n.locked))).toEqual([false, false, false, true, false]);
    deleteNode(c, 1);
    deleteNode(c, 0);
    expect(c.nodes.map((n) => [n.x, Boolean(n.locked)])).toEqual([
      [100, false],
      [200, true],
      [300, false],
    ]);
    expect(lockedIndexes([c])).toEqual([[0, 1]]);
    expect(lockedIndexes(cloneContours([c]))).toEqual([[0, 1]]);
    expect(lockedIndexes(transformContours([c], [1, 0, 0, -1, 0, 700]))).toEqual([[0, 1]]);
    reverseContour(c);
    expect(lockedIndexes([c])).toEqual([[0, 1]]);
    expect(c.nodes[1]?.x).toBe(200);
  });

  it("never change the path that is written", () => {
    const c = parsePath(AMP);
    setLocked([node(c[0] as Contour, 1), node(c[1] as Contour, 0)], true);
    expect(serialisePath(c)).toBe(AMP);
    expect(lockedIndexes(c)).toEqual([
      [0, 1],
      [1, 0],
    ]);
  });

  it("carry over to a retyped path where a point is in the same place", () => {
    const old = parsePath("M0 0 L100 50 L200 0");
    setLocked([node(old[0] as Contour, 1)], true);
    const typed = parsePath("M0 10 L100 50 L200 10 M100 50 L5 5");
    carryLocks(old, typed);
    expect(lockedIndexes(typed)).toEqual([
      [0, 1],
      [1, 0],
    ]);
    const none = parsePath("M0 0 L1 1");
    carryLocks(parsePath("M0 0 L1 1"), none);
    expect(lockedIndexes(none)).toEqual([]);
  });
});

describe("angles", () => {
  it("measures a line as seen on screen, 0 to 180", () => {
    expect(lineAngle({ x: 0, y: 0 }, { x: 100, y: 0 })).toBeCloseTo(0);
    expect(lineAngle({ x: 0, y: 700 }, { x: 0, y: 0 })).toBeCloseTo(90);
    expect(lineAngle({ x: 0, y: 0 }, { x: 0, y: 700 })).toBeCloseTo(90);
    expect(lineAngle({ x: 0, y: 100 }, { x: 100, y: 0 })).toBeCloseTo(45);
    expect(lineAngle({ x: 100, y: 0 }, { x: 0, y: 100 })).toBeCloseTo(45);
    expect(lineAngle({ x: 0, y: 0 }, { x: 100, y: 100 })).toBeCloseTo(135);
    expect(lineAngle({ x: 100, y: 0 }, { x: 0, y: 0 })).toBeCloseTo(0);
  });

  it("gives R's leg and K's leg the angles the letters are drawn at", () => {
    expect(lineAngle({ x: 394, y: 382 }, { x: 652, y: 755 })).toBeCloseTo(124.67, 1);
    expect(lineAngle({ x: 268, y: 471 }, { x: 657, y: 809 })).toBeCloseTo(139.01, 1);
  });

  it("turns a line to an angle without flipping it or changing its length", () => {
    const leg = rotateTo({ x: 394, y: 382 }, { x: 652, y: 755 }, 120);
    expect(lineAngle({ x: 394, y: 382 }, leg)).toBeCloseTo(120);
    expect(Math.hypot(leg.x - 394, leg.y - 382)).toBeCloseTo(Math.hypot(258, 373));
    expect(leg.y).toBeGreaterThan(382);
    const up = rotateTo({ x: 0, y: 0 }, { x: 10, y: -100 }, 90);
    expect(up.x).toBeCloseTo(0);
    expect(up.y).toBeLessThan(0);
    const down = rotateTo({ x: 0, y: 0 }, { x: 10, y: 100 }, 90);
    expect(down.y).toBeGreaterThan(0);
    const level = rotateTo({ x: 0, y: 0 }, { x: -100, y: 5 }, 0);
    expect(level.x).toBeCloseTo(-Math.hypot(100, 5));
  });

  it("sets a length along the same direction", () => {
    expect(setLength({ x: 0, y: 0 }, { x: 30, y: 40 }, 100)).toEqual({ x: 60, y: 80 });
  });
});

describe("strokeBounds", () => {
  const close = (d: string, width: number, trim: [number, number] | null, want: number[]) => {
    const b = strokeBounds(parsePath(d), width, trim);
    expect(b?.x0).toBeCloseTo(want[0] as number, 0);
    expect(b?.y0).toBeCloseTo(want[1] as number, 0);
    expect(b?.x1).toBeCloseTo(want[2] as number, 0);
    expect(b?.y1).toBeCloseTo(want[3] as number, 0);
  };

  it("matches the boxes the font's own build measures", () => {
    close(AMP, 105, null, [-6.61, -3.5, 738.3, 702.5]);
    close(AMP, 130, null, [-19.12, -16.0, 745.75, 715.0]);
    close("M36 758 L282 151 C327 38 462 38 507 151 L753 758", 150, [-70, 700], [-21.42, -8.75, 810.42, 700]);
    close(R, 150, [-50, 700], [0, 0, 705.15, 700]);
    close("M44 82 H596 C752 82 696 310 452 354 M318 229 V343 Q318 582 85 651", 126, null, [44, 19, 746.33, 711.41]);
  });

  it("measures a filled shape by its outline and nothing by nothing", () => {
    close("M0 0 H100 V50 H0 Z", 0, null, [0, 0, 100, 50]);
    expect(strokeBounds([], 100)).toBeNull();
  });

  it("covers the round join at a corner but not past a butt end", () => {
    close("M0 0 H100 V100", 20, null, [0, -10, 110, 100]);
  });
});

describe("matrices", () => {
  it("maps a flipped glyph back to the line it came from", () => {
    const m: [number, number, number, number, number, number] = [1, 0, 0, -1, 0, 700];
    const arch = parsePath("M36 758 L282 151 C327 38 462 38 507 151 L753 758");
    const v = transformContours(arch, m);
    expect(serialisePath(v)).toBe("M36 -58 L282 549 C327 662 462 662 507 549 L753 -58");
    expect(serialisePath(transformContours(v, invertMatrix(m)))).toBe(serialisePath(arch));
    const scaled: [number, number, number, number, number, number] = [1.055, 0, 0, 0.5, 10, -20];
    expect(serialisePath(transformContours(transformContours(arch, scaled), invertMatrix(scaled)))).toBe(serialisePath(arch));
  });
});

describe("the segment under the pointer", () => {
  const leg = { contours: parsePath("M394 382 L652 755"), dx: 0, dy: 0 };
  const bar = { contours: parsePath("M0 100 H300 M0 400 C100 300 200 300 300 400"), dx: 1000, dy: 50 };

  it("is the nearest one of all the shapes, where each is drawn", () => {
    const own = nearestSegment([leg, bar], { x: 525, y: 566 }, 6);
    expect(own).toMatchObject({ shape: 0, hit: { contour: 0, segment: 0 } });
    const moved = nearestSegment([leg, bar], { x: 1150, y: 153 }, 6);
    expect(moved).toMatchObject({ shape: 1, hit: { contour: 0, segment: 0 } });
    expect(moved?.hit.dist).toBeCloseTo(3, 6);
    expect(moved?.hit.y).toBe(100);
    expect(nearestSegment([leg, bar], { x: 1150, y: 378 }, 6)).toMatchObject({ shape: 1, hit: { contour: 1, segment: 0 } });
  });

  it("is nothing beyond the reach, and the first shape of two equally near", () => {
    expect(nearestSegment([leg, bar], { x: 1150, y: 160 }, 6)).toBeNull();
    expect(nearestSegment([], { x: 0, y: 0 }, 6)).toBeNull();
    const twin = { ...leg };
    expect(nearestSegment([leg, twin], { x: 523, y: 568 }, 6)?.shape).toBe(0);
    const near = { contours: parsePath("M394 383 L652 756"), dx: 0, dy: 0 };
    expect(nearestSegment([leg, near], { x: 520, y: 566 }, 6)?.shape).toBe(1);
  });

  it("gives the turn from one line angle to another, never more than a quarter turn", () => {
    expect(angleBetween(30, 45)).toBe(15);
    expect(angleBetween(45, 30)).toBe(-15);
    expect(angleBetween(170, 10)).toBe(20);
    expect(angleBetween(10, 170)).toBe(-20);
    expect(angleBetween(0, 90)).toBe(90);
    expect(angleBetween(90, 0)).toBe(90);
    expect(angleBetween(55.31, 55.31)).toBe(0);
    const tail = lineAngle({ x: 394, y: 382 }, { x: 652, y: 755 });
    expect(angleBetween(tail, lineAngle({ x: 652, y: 755 }, { x: 394, y: 382 }))).toBe(0);
  });
});

describe("handles of one length on both sides", () => {
  const smooth = (): Node => ({ x: 100, y: 100, in: { x: 100, y: 40 }, out: { x: 100, y: 130 }, smooth: true });

  it("mirrors a dragged handle through the point when asked, and leaves the other side's length alone otherwise", () => {
    const n = smooth();
    moveHandle(n, "out", { x: 100, y: 180 });
    expect(n.in).toEqual({ x: 100, y: 40 });
    moveHandle(n, "out", { x: 100, y: 180 }, true);
    expect(n.in).toEqual({ x: 100, y: 20 });
    moveHandle(n, "in", { x: 40, y: 20 }, true);
    expect(n.out).toEqual({ x: 160, y: 180 });
  });

  it("keeps the angle and changes both lengths together when the drag stays on the handle's line", () => {
    const n = smooth();
    const before = lineAngle(n, n.out as { x: number; y: number });
    moveHandle(n, "out", setLength(n, n.out as { x: number; y: number }, 75), true);
    expect(n.out).toEqual({ x: 100, y: 175 });
    expect(n.in).toEqual({ x: 100, y: 25 });
    expect(lineAngle(n, n.in as { x: number; y: number })).toBe(before);
  });

  it("follows the mark on the point without the key, and does nothing on a corner or with one handle", () => {
    const kept = { ...smooth(), even: true };
    moveHandle(kept, "in", { x: 100, y: 10 });
    expect(kept.out).toEqual({ x: 100, y: 190 });
    const corner = { ...smooth(), smooth: false };
    moveHandle(corner, "out", { x: 100, y: 180 }, true);
    expect(corner.in).toEqual({ x: 100, y: 40 });
    expect(canEven(corner)).toBe(false);
    const single: Node = { ...smooth(), in: null };
    moveHandle(single, "out", { x: 100, y: 180 }, true);
    expect(single.in).toBeNull();
    expect(canEven(single)).toBe(false);
  });

  it("evens once from the named handle, or from the longer one", () => {
    const n = smooth();
    evenHandles(n);
    expect([n.in, n.out]).toEqual([
      { x: 100, y: 40 },
      { x: 100, y: 160 },
    ]);
    const m = smooth();
    evenHandles(m, "out");
    expect(m.in).toEqual({ x: 100, y: 70 });
    const corner = { ...smooth(), smooth: false };
    evenHandles(corner);
    expect(corner.out).toEqual({ x: 100, y: 130 });
  });

  it("keeps the mark through a copy and a transform, and a locked point's handles still even out", () => {
    const [c] = parsePath("M0 0 C10 0 20 10 30 30 C40 50 60 60 90 60");
    const n = (c as Contour).nodes[1] as Node;
    n.even = true;
    n.locked = true;
    expect(cloneContours([c as Contour])[0]?.nodes[1]?.even).toBe(true);
    expect(transformContours([c as Contour], [1, 0, 0, 1, 5, 5])[0]?.nodes[1]?.even).toBe(true);
    moveHandle(n, "out", { x: 50, y: 70 });
    expect([n.x, n.y]).toEqual([30, 30]);
    expect(Math.hypot((n.in?.x ?? 0) - 30, (n.in?.y ?? 0) - 30)).toBeCloseTo(Math.hypot(20, 40), 9);
  });
});

describe("two points and two lines", () => {
  const node = (x: number, y: number, locked = false): Node => ({
    x,
    y,
    in: null,
    out: null,
    smooth: false,
    ...(locked ? { locked } : {}),
  });

  it("measures from one point to another: straight, across, down and the angle", () => {
    expect(gap({ x: 100, y: 700 }, { x: 400, y: 300 })).toEqual({
      distance: 500,
      across: 300,
      down: -400,
      angle: lineAngle({ x: 0, y: 0 }, { x: 3, y: -4 }),
    });
    expect(gap({ x: 10, y: 10 }, { x: 10, y: 60 })).toEqual({ distance: 50, across: 0, down: 50, angle: 90 });
    expect(gap({ x: 60, y: 10 }, { x: 10, y: 10 })).toEqual({ distance: 50, across: -50, down: 0, angle: 0 });
  });

  it("finds the nearest point of several shapes within reach", () => {
    const shapes = [
      { contours: parsePath("M0 0 L100 0"), dx: 0, dy: 0 },
      { contours: parsePath("M0 0 L0 100"), dx: 200, dy: 0 },
    ];
    expect(nearestNode(shapes, { x: 203, y: 96 }, 6)).toEqual({ shape: 1, contour: 0, node: 1, dist: 5 });
    expect(nearestNode(shapes, { x: 50, y: 0 }, 6)).toBeNull();
  });

  it("gives the first's angle, the second's, or the one halfway by the shorter turn", () => {
    expect(sameAngles(60, 70, "first")).toEqual([60, 60]);
    expect(sameAngles(60, 70, "second")).toEqual([70, 70]);
    expect(sameAngles(60, 70, "average")).toEqual([65, 65]);
    expect(sameAngles(175, 5, "average")).toEqual([0, 0]);
    expect(sameAngles(170, 4, "average")).toEqual([177, 177]);
    expect(angleGap(60, 70)).toBe(10);
    expect(angleGap(175, 5)).toBe(10);
  });

  it("mirrored, the same means the same lean on opposite sides of the upright", () => {
    expect(sameAngles(60, 120, "average", true)).toEqual([60, 120]);
    expect(sameAngles(60, 110, "first", true)).toEqual([60, 120]);
    expect(sameAngles(60, 110, "second", true)).toEqual([70, 110]);
    expect(sameAngles(60, 110, "average", true)).toEqual([65, 115]);
    expect(angleGap(60, 110, true)).toBe(10);
    expect(angleGap(60, 120, true)).toBe(0);
    expect(sameAngles(90, 90, "average", true)).toEqual([90, 90]);
  });

  it("turns each line about the end that stays and keeps its length", () => {
    const [a, b, c, d] = [node(0, 700), node(100, 0), node(400, 700), node(380, 0)];
    const angles = sameAngles(lineAngle(a, b), lineAngle(c, d), "average");
    expect(
      turnLines(
        [
          [a, b],
          [c, d],
        ],
        angles,
      ),
    ).toBe(true);
    expect(lineAngle(a, b)).toBeCloseTo(lineAngle(c, d), 9);
    expect(lineAngle(a, b)).toBeCloseTo(angles[0], 9);
    expect([a.x, a.y, c.x, c.y]).toEqual([0, 700, 400, 700]);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(Math.hypot(100, 700), 9);
    expect(b.y).toBeLessThan(a.y);
    expect(d.y).toBeLessThan(c.y);
  });

  it("turns joined lines in the order that keeps both angles, and refuses when both would move one point", () => {
    const [a, b, c] = [node(0, 700), node(200, 0), node(420, 700)];
    expect(
      turnLines(
        [
          [b, a],
          [b, c],
        ],
        sameAngles(lineAngle(a, b), lineAngle(b, c), "first", true),
      ),
    ).toBe(true);
    expect(angleGap(lineAngle(a, b), lineAngle(b, c), true)).toBeCloseTo(0, 9);
    expect([b.x, b.y]).toEqual([200, 0]);
    const [p, q, r] = [node(0, 0), node(100, 10), node(200, 50)];
    expect(
      turnLines(
        [
          [q, r],
          [p, q],
        ],
        [10, 20],
      ),
    ).toBe(true);
    expect(lineAngle(p, q)).toBeCloseTo(20, 9);
    expect(lineAngle(q, r)).toBeCloseTo(10, 9);
    const before = JSON.stringify([a, b, c]);
    expect(
      turnLines(
        [
          [a, b],
          [c, b],
        ],
        [80, 100],
      ),
    ).toBe(false);
    expect(JSON.stringify([a, b, c])).toBe(before);
  });

  it("keeps a locked end still: the other end moves, and a line locked at both ends does not turn", () => {
    const [a, b] = [node(0, 0), node(100, 0, true)];
    expect(turnEnds(a, b, false)).toEqual([b, a]);
    expect(turnEnds(a, b, true)).toEqual([b, a]);
    expect(turnEnds(node(0, 0), node(100, 0), true)?.[0]).toEqual(node(100, 0));
    expect(turnEnds(node(0, 0, true), node(100, 0, true), false)).toBeNull();
    const ends = turnEnds(a, b, false) as [Node, Node];
    turnLines([ends], [45]);
    expect([b.x, b.y]).toEqual([100, 0]);
    expect(lineAngle(a, b)).toBeCloseTo(45, 9);
  });

  it("keeps still the end that joins another segment or sits on a height, else the start", () => {
    const [open] = parsePath("M0 700 L100 0 L200 700") as [Contour];
    expect(endStaysByDefault(open, 0, [])).toBe(true);
    expect(endStaysByDefault(open, 1, [])).toBe(false);
    expect(endStaysByDefault(open, 0, [700])).toBe(false);
    const [alone] = parsePath("M0 300 L100 700") as [Contour];
    expect(endStaysByDefault(alone, 0, [])).toBe(false);
    expect(endStaysByDefault(alone, 0, [700])).toBe(true);
    const [closed] = parsePath("M0 0 L100 0 L50 80 Z") as [Contour];
    expect(endStaysByDefault(closed, 1, [])).toBe(false);
  });
});

describe("a glyph drawn behind another", () => {
  const wide = { x0: -3, y0: 0, x1: 623, y1: 700 };
  const narrow = { x0: 41, y0: -5, x1: 545, y1: 705 };

  it("is moved across so that the two inks meet by the stated rule, whichever of them is the one being edited", () => {
    for (const [live, other] of [
      [wide, narrow],
      [narrow, wide],
    ] as const) {
      const left = inkShift(live, other, "left");
      const centre = inkShift(live, other, "centre");
      const right = inkShift(live, other, "right");
      expect(other.x0 + left).toBe(live.x0);
      expect((other.x0 + other.x1) / 2 + centre).toBe((live.x0 + live.x1) / 2);
      expect(other.x1 + right).toBe(live.x1);
    }
    expect(inkShift(wide, narrow, "left")).toBe(-inkShift(narrow, wide, "left"));
    expect(inkShift(wide, narrow, "left")).toBe(-44);
    expect(inkShift(wide, narrow, "centre")).toBe(17);
    expect(inkShift(wide, narrow, "right")).toBe(78);
  });

  it("stays where it is drawn when either glyph has no ink", () => {
    expect(inkShift(null, narrow, "left")).toBe(0);
    expect(inkShift(wide, null, "right")).toBe(0);
  });
});

describe("ruler marks", () => {
  it("labels 1, 5, 10, 50, 100 … units, whichever keeps the numbers 44 px apart, with four marks between", () => {
    expect(rulerTicks(0, 100, 1 / 50).step).toBe(1);
    expect(rulerTicks(0, 100, 1 / 44).step).toBe(1);
    expect(rulerTicks(0, 100, 1 / 43).step).toBe(5);
    expect(rulerTicks(0, 100, 1).step).toBe(50);
    expect(rulerTicks(0, 100, 1.5).step).toBe(100);
    expect(rulerTicks(0, 100, 30).step).toBe(5000);
    const near = rulerTicks(-120, 260, 1.4);
    expect(near.labels).toEqual([-100, 0, 100, 200]);
    expect(near.small).toEqual([-120, -80, -60, -40, -20, 20, 40, 60, 80, 120, 140, 160, 180, 220, 240, 260]);
    const close = rulerTicks(9.5, 11.3, 1 / 60);
    expect(close.labels).toEqual([10, 11]);
    expect(close.small).toEqual([9.6, 9.8, 10.2, 10.4, 10.6, 10.8, 11.2]);
  });

  it("puts nothing outside the stretch asked for", () => {
    const { labels, small } = rulerTicks(301, 349, 0.7);
    expect(labels).toEqual([]);
    expect(small).toEqual([310, 320, 330, 340]);
  });
});

describe("guides", () => {
  const guides = [
    { axis: "y" as const, at: 300.5 },
    { axis: "y" as const, at: 306 },
    { axis: "x" as const, at: 120 },
  ];

  it("takes a dragged point to a guide in reach, before the grid", () => {
    expect(snapToGuides({ x: 219.6, y: 302.8 }, guides, 4, true)).toEqual({ x: 220, y: 300.5 });
    expect(snapToGuides({ x: 219.6, y: 302.8 }, guides, 4, false)).toEqual({ x: 219.6, y: 300.5 });
    expect(snapToGuides({ x: 117.2, y: 40.3 }, guides, 4, true)).toEqual({ x: 120, y: 40 });
  });

  it("takes the nearest of two guides in reach, and leaves a point out of reach to the grid", () => {
    expect(snapToGuides({ x: 0, y: 303.9 }, guides, 4, true).y).toBe(306);
    expect(snapToGuides({ x: 0, y: 303.1 }, guides, 4, true).y).toBe(300.5);
    expect(snapToGuides({ x: 0, y: 311.4 }, guides, 4, true).y).toBe(311);
    expect(snapToGuides({ x: 0, y: 311.4 }, guides, 4, false).y).toBe(311.4);
    expect(snapToGuides({ x: 0, y: 311.4 }, [], 4, true)).toEqual({ x: 0, y: 311 });
  });

  it("finds the guide nearest to a point, across the guide", () => {
    expect(nearestGuide(guides, { x: 500, y: 304 })).toBe(1);
    expect(nearestGuide(guides, { x: 121, y: 304 })).toBe(2);
    expect(nearestGuide(guides, { x: 500, y: 320 }, 4)).toBe(-1);
    expect(nearestGuide([], { x: 0, y: 0 })).toBe(-1);
  });

  it("puts points on a guide with their handles, and leaves a locked point alone", () => {
    const [c] = parsePath("M0 0 C10 20 40 50 60 60 L100 90") as [Contour];
    const [a, b, last] = c.nodes as [Node, Node, Node];
    setLocked([last], true);
    alignToGuide([a, b, last], { axis: "y", at: 300.5 });
    expect([a.y, b.y, last.y]).toEqual([300.5, 300.5, 90]);
    expect(a.out).toEqual({ x: 10, y: 320.5 });
    expect(b.in).toEqual({ x: 40, y: 290.5 });
    expect([a.x, b.x]).toEqual([0, 60]);
    alignToGuide([a, b], { axis: "x", at: 120 });
    expect([a.x, b.x, a.y]).toEqual([120, 120, 300.5]);
    expect(a.out).toEqual({ x: 130, y: 320.5 });
  });
});
