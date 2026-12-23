import { describe, expect, it } from "vitest";
import { lockedIndexes, type Node, parsePath, serialisePath, setLocked } from "../src/geometry.ts";
import {
  boldFit,
  boldGain,
  cloneDoc,
  copyLines,
  docFromEdit,
  docFromGlyph,
  docFromOutline,
  docMetrics,
  docToEdit,
  type GlyphData,
  sameLines,
} from "../src/model.ts";

const AMP = "M707 653 L202 278 C76 182 155 49 307 49 Q450 49 450 219 M203 284 C-37 341 8 650 270 650 Q524 650 652 330";
const glyph = (d: string, width: number, extra: Partial<GlyphData> = {}): GlyphData => ({
  char: "&",
  sides: [62, 62],
  advance: null,
  builtAdvance: 869,
  strokes: [{ d, weight: 105, gain: width === 105 ? null : 1.235, width, trim: null, m: null }],
  derived: false,
  ...extra,
});
const meta = {
  font: "asanova",
  weight: "Regular",
  codepoint: "0026",
  char: "&",
  linked: true,
  space: { unitsPerEm: 1000, baseline: 700, yDown: true as const },
};

describe("glyph documents", () => {
  it("measures the advance and the shift the font's build gives", () => {
    const m = docMetrics(docFromGlyph(glyph(AMP, 105)));
    expect(m.advance).toBe(869);
    expect(m.shift).toBeCloseTo(68.61, 0);
    const bold = docMetrics(docFromGlyph(glyph(AMP, 130)));
    expect(bold.advance).toBe(889);
    expect(bold.shift).toBeCloseTo(81.12, 0);
  });

  it("uses a fixed advance when the glyph has one, and the font's own for an outline", () => {
    expect(docMetrics(docFromGlyph(glyph(AMP, 105, { advance: 671 }))).advance).toBe(671);
    const o = docFromOutline("M0 0 H100 V700 H0 Z", 180);
    expect(docMetrics(o)).toMatchObject({ advance: 180, shift: 0 });
    expect(o.strokes[0]?.contours[0]?.closed).toBe(true);
    expect(docMetrics(docFromGlyph(glyph("", 105)))).toMatchObject({ advance: 0, shift: 0, box: null });
  });

  it("squeezes a tall Bold glyph to Regular's height, as the build does", () => {
    const fit = boldFit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 130)));
    expect(fit?.sy).toBeCloseTo(0.9658, 3);
    expect(fit?.ty).toBeCloseTo(11.95, 0);
    expect(boldFit(docFromGlyph(glyph("M0 350 H364", 150)), docFromGlyph(glyph("M0 350 H364", 195)))).toBeNull();
    expect(boldFit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 130, { advance: 800 })))).toBeNull();
  });

  it("knows Asanova's Bold gains", () => {
    expect([150, 138, 137, 104, 103].map(boldGain)).toEqual([1.3, 1.3, 1.235, 1.235, 1.17]);
  });

  it("writes an edit file and reads it back", () => {
    const original = docFromGlyph(glyph(AMP, 105));
    const doc = cloneDoc(original);
    const n = doc.strokes[0]?.contours[0]?.nodes[0];
    if (n) n.x = 720;
    doc.strokes[0] = { ...doc.strokes[0], trim: [-50, 700] } as (typeof doc.strokes)[0];
    const file = docToEdit(doc, original, meta, "2026-12-23T00:00:00.000Z");
    expect(file).toMatchObject({
      format: "fude-glyphs/1",
      font: "asanova",
      weight: "Regular",
      codepoint: "0026",
      mode: "skeleton",
      linked: true,
    });
    expect(file.strokes[0]).toEqual({ d: AMP.replace("M707", "M720"), width: 105, weight: 105, gain: null, trim: [-50, 700] });
    expect(file.original).toEqual([{ d: AMP, width: 105 }]);
    expect(original.strokes[0]?.contours[0]?.nodes[0]?.x).toBe(707);
    const back = docFromEdit(JSON.parse(JSON.stringify(file)));
    expect(back).toEqual(doc);
  });

  it("gives a transformed line back in the font script's own coordinates", () => {
    const v = docFromGlyph(
      glyph("M36 -58 L282 549 C327 662 462 662 507 549 L753 -58", 150, {
        strokes: [
          {
            d: "M36 -58 L282 549 C327 662 462 662 507 549 L753 -58",
            weight: 150,
            gain: null,
            width: 150,
            trim: [0, 770],
            m: [1, 0, 0, -1, 0, 700],
          },
        ],
      }),
    );
    const file = docToEdit(v, v, meta, "now");
    expect(file.strokes[0]?.matrix).toEqual([1, 0, 0, -1, 0, 700]);
    expect(file.strokes[0]?.sourceD).toBe("M36 758 L282 151 C327 38 462 38 507 151 L753 758");
    expect(docFromEdit(file).strokes[0]?.m).toEqual([1, 0, 0, -1, 0, 700]);
  });
});

describe("locked points in a document", () => {
  it("are kept in the edit file beside a path that does not change", () => {
    const original = docFromGlyph(glyph(AMP, 105));
    const doc = cloneDoc(original);
    setLocked([doc.strokes[0]?.contours[0]?.nodes[1] as Node, doc.strokes[0]?.contours[1]?.nodes[0] as Node], true);
    const file = docToEdit(doc, original, meta, "now");
    expect(file.strokes[0]?.d).toBe(AMP);
    expect(file.strokes[0]?.locked).toEqual([
      [0, 1],
      [1, 0],
    ]);
    const back = docFromEdit(JSON.parse(JSON.stringify(file)));
    expect(back).toEqual(doc);
    expect(back.strokes[0]?.contours[0]?.nodes[1]?.locked).toBe(true);
    expect("locked" in (docToEdit(original, original, meta, "now").strokes[0] ?? {})).toBe(false);
  });

  it("reads a file written before locks existed, and one whose lock points nowhere", () => {
    const file = docToEdit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 105)), meta, "now");
    expect(lockedIndexes(docFromEdit(file).strokes[0]?.contours ?? [])).toEqual([]);
    const odd = { ...file, strokes: [{ ...file.strokes[0], locked: [[9, 9]] }] } as typeof file;
    expect(lockedIndexes(docFromEdit(odd).strokes[0]?.contours ?? [])).toEqual([]);
  });

  it("go to the other weight with the lines", () => {
    const r = docFromGlyph(glyph(AMP, 105));
    const b = docFromGlyph(glyph(AMP, 130));
    setLocked([r.strokes[0]?.contours[0]?.nodes[1] as Node], true);
    copyLines(r, b, true);
    expect(lockedIndexes(b.strokes[0]?.contours ?? [])).toEqual([[0, 1]]);
    expect(sameLines(r, docFromGlyph(glyph(AMP, 130)))).toBe(true);
  });
});

describe("linked weights", () => {
  it("sees when two weights draw the same lines", () => {
    const r = docFromGlyph(glyph(AMP, 105));
    const b = docFromGlyph(glyph(AMP, 130));
    expect(sameLines(r, b)).toBe(true);
    expect(sameLines(r, docFromGlyph(glyph(AMP.replace("M707", "M700"), 130)))).toBe(false);
    expect(sameLines(r, docFromGlyph(glyph("", 130)))).toBe(false);
  });

  it("copies lines, cuts and bearings but keeps the other weight's widths", () => {
    const r = docFromGlyph(glyph(AMP, 105));
    const b = docFromGlyph(glyph(AMP, 130));
    r.strokes[0] = { ...r.strokes[0], contours: parsePath("M0 0 H100"), trim: [0, 700] } as (typeof r.strokes)[0];
    r.sides = [40, 30];
    copyLines(r, b, true);
    expect(serialisePath(b.strokes[0]?.contours ?? [])).toBe("M0 0 H100");
    expect(b.strokes[0]).toMatchObject({ width: 130, weight: 105, gain: 1.235, trim: [0, 700] });
    expect(b.sides).toEqual([40, 30]);
    const n = r.strokes[0]?.contours[0]?.nodes[0];
    if (n) n.x = 5;
    expect(b.strokes[0]?.contours[0]?.nodes[0]?.x).toBe(0);
  });

  it("gives a new line a width that fits the other weight", () => {
    const r = docFromGlyph(glyph(AMP, 105));
    const b = docFromGlyph(glyph(AMP, 130));
    r.strokes.push({ contours: parsePath("M0 0 V700"), weight: 150, gain: null, width: 150, trim: null, m: null });
    copyLines(r, b, true);
    expect(b.strokes[1]).toMatchObject({ width: 195, weight: 150, gain: 1.3 });
    b.strokes.push({ contours: parsePath("M0 0 H50"), weight: 105, gain: 1.235, width: 130, trim: null, m: null });
    copyLines(b, r, false);
    expect(r.strokes[2]).toMatchObject({ width: 105, weight: 105, gain: null });
    r.strokes.push({ contours: parsePath("M0 0 H50 V50 Z"), weight: 0, gain: null, width: 0, trim: null, m: null });
    copyLines(r, b, true);
    expect(b.strokes[3]?.width).toBe(0);
  });
});
