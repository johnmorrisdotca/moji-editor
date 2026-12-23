import { describe, expect, it } from "vitest";
import { type Drawing, SHEET_WIDTH, sheetSvg } from "../src/sheet.ts";

const d = (label: string, advance = 600): Drawing => ({ markup: `<path class="ink" d="M0 0"/>`, advance, label });
const base = { name: "Sample <&>", upm: 1000, baseline: 700, characters: [], drafts: [], more: 0, words: [] };
/** Where each placed glyph's baseline is. */
const baselines = (svg: string) =>
  [...svg.matchAll(/translate\([\d.]+ ([\d.]+)\) scale\(([\d.]+)\)/g)].map((m) => Math.round(Number(m[1]) + 700 * Number(m[2])));

describe("the comparison sheet", () => {
  it("is headed with the font's name, safely written, on white", () => {
    const { svg, width } = sheetSvg(base);
    expect(width).toBe(SHEET_WIDTH);
    expect(svg).toContain(">Sample &lt;&amp;&gt;</text>");
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).not.toContain("Drafts");
  });

  it("puts every weight of the characters on one baseline, and wraps a full line to another", () => {
    const pair = [d("A Regular"), d("A Bold")];
    expect(new Set(baselines(sheetSvg({ ...base, characters: [pair, pair] }).svg)).size).toBe(1);
    const many = sheetSvg({ ...base, characters: Array.from({ length: 12 }, () => pair) });
    expect(new Set(baselines(many.svg)).size).toBe(2);
    expect(many.height).toBeGreaterThan(sheetSvg({ ...base, characters: [pair] }).height);
  });

  it("shows drafts before and after, says how many are left off, and sets the words at three sizes", () => {
    const { svg } = sheetSvg({
      ...base,
      drafts: [[d("A before"), d("A after")]],
      more: 3,
      words: [{ weight: "Regular", glyphs: [d("H"), null, d("I")] }],
    });
    expect(svg).toContain("3 more drafts are not on this sheet.");
    for (const size of [112, 56, 28]) expect(svg).toContain(`Regular · ${size} px`);
  });

  it("makes a long line smaller so that it fits", () => {
    const glyphs = Array.from({ length: 60 }, () => d("m", 900));
    const { svg } = sheetSvg({ ...base, words: [{ weight: "Regular", glyphs }] });
    const xs = [...svg.matchAll(/translate\(([\d.]+) [\d.]+\) scale\(([\d.]+)\)/g)].map((m) => Number(m[1]) + 900 * Number(m[2]));
    expect(Math.max(...xs)).toBeLessThanOrEqual(SHEET_WIDTH - 47);
  });
});
