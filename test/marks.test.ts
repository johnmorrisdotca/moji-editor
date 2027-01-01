import { describe, expect, it } from "vitest";
import { parsePath } from "../src/geometry.ts";
import { marksOf } from "../src/marks.ts";
import type { Doc } from "../src/model.ts";

type Line = [d: string, width?: number, trim?: [number, number]];

const glyph = (...lines: Line[]): Doc => ({
  mode: "skeleton",
  sides: [0, 0],
  advance: null,
  strokes: lines.map(([d, width = 100, trim]) => ({
    contours: parsePath(d),
    width,
    weight: width,
    gain: null,
    trim: trim ?? null,
    m: null,
  })),
});
const found = (...lines: Line[]) => marksOf(glyph(...lines)).map((m) => [m.kind, Math.round(m.size)]);

const STEMS: Line = ["M50 0 V700 M550 0 V700"];

describe("marks", () => {
  it("says nothing of strokes that meet cleanly", () => {
    expect(found(STEMS, ["M50 350 H550"])).toEqual([]);
    expect(found(STEMS, ["M50 350 H600"])).toEqual([]);
    expect(found(["M50 0 V700 H550"])).toEqual([]);
  });

  it("finds an end that sticks out a little past the line it joins", () => {
    expect(found(STEMS, ["M50 350 H612"])).toEqual([["tip", 12]]);
  });

  it("leaves an end that runs well past, which is meant", () => {
    expect(found(STEMS, ["M50 350 H700"])).toEqual([]);
  });

  it("finds an end that stops just short of a line", () => {
    expect(found(STEMS, ["M50 350 H482"])).toEqual([["gap", 18]]);
    expect(found(STEMS, ["M50 350 H420"])).toEqual([]);
  });

  it("finds two strokes that nearly touch, at each end that does", () => {
    expect(found(["M0 0 H600"], ["M0 112 H600"])).toEqual([
      ["gap", 12],
      ["gap", 12],
    ]);
  });

  it("finds a nearness along the way, away from any end", () => {
    expect(found(["M0 0 H600"], ["M0 500 L300 112 L600 500"])).toEqual([["gap", 12]]);
  });

  it("does not see ink that a flat cut takes away", () => {
    expect(found(["M0 660 H600"], ["M300 700 L600 0", 100, [0, 590]])).toEqual([["gap", 20]]);
    expect(found(["M0 660 H600"], ["M300 700 L600 0", 100, [0, 500]])).toEqual([]);
  });

  it("finds a line nearly level and one nearly upright", () => {
    expect(found(["M0 300 L500 306"])).toEqual([["level", 6]]);
    expect(found(["M300 0 L304 500"])).toEqual([["level", 4]]);
    expect(found(["M0 300 L500 340"])).toEqual([]);
    expect(found(["M0 300 H500"])).toEqual([]);
  });

  it("finds points nearly in one place, not lines that share an end", () => {
    expect(found(["M0 0 H300 L304 3 V500", 0])).toEqual([["close", 5]]);
    expect(found(["M0 0 L300 300 M300 300 L600 0", 0])).toEqual([]);
    expect(found(["M0 0 L300 300 M304 303 L600 0", 0])).toEqual([["close", 5]]);
  });

  it("uses the handles along the short segment, including the closing segment", () => {
    expect(found(["M0 0 C0 10 4 10 4 0", 0])).toEqual([]);
    expect(found(["M0 0 L100 100 L4 0 C4 -10 0 -10 0 0 Z", 0])).toEqual([]);
    expect(found(["M0 0 L100 100 L4 0 Z", 0])).toEqual([["close", 4]]);
  });

  it("skips dense paths before comparing points or ink and caps the number of rings", () => {
    expect(found([`M0 0${" L1 1 L0 0".repeat(1000)}`])).toEqual([]);
    expect(found([`M0 0${" l50 1".repeat(180)}`, 0])).toHaveLength(128);
  });

  it("scales its limits with the size of the em", () => {
    const apart = glyph(["M0 0 H600"], ["M0 140 H600"]);
    expect(marksOf(apart)).toEqual([]);
    expect(new Set(marksOf(apart, 2048).map((m) => m.kind))).toEqual(new Set(["gap"]));
  });
});
