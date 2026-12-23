import { describe, expect, it } from "vitest";
import { type Box, lockedIndexes, type Node, parsePath, serialisePath, setLocked } from "../src/geometry.ts";
import {
  boldFit,
  boldGain,
  cloneDoc,
  confirmedGlyphs,
  copyLines,
  docBounds,
  docFromEdit,
  docFromGlyph,
  docFromOutline,
  docFromVersion,
  docMetrics,
  docToEdit,
  docToVersion,
  type EditFile,
  fitDoc,
  fontMovedOn,
  type GlyphData,
  glyphState,
  nextTagName,
  sameLines,
  sameShape,
  type Tag,
  unfitDoc,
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

  it("moves a glyph through the height fit and back without changing a digit", () => {
    const regular = docFromGlyph(glyph(AMP, 105));
    const bold = docFromGlyph(glyph(AMP, 130, { strokes: [{ d: AMP, weight: 105, gain: 1.235, width: 130, trim: [-50, 723], m: null }] }));
    setLocked([bold.strokes[0]?.contours[0]?.nodes[1] as Node], true);
    const fit = boldFit(regular, bold) as { sy: number; ty: number };
    const built = fitDoc(bold, fit.sy, fit.ty);
    const top = built.strokes[0]?.contours[0]?.nodes[0] as Node;
    expect(top.y).toBeCloseTo(653 * fit.sy + fit.ty, 9);
    expect(top.x).toBe(707);
    expect(built.strokes[0]?.trim?.[1]).toBeCloseTo(723 * fit.sy + fit.ty, 9);
    expect(built.strokes[0]?.width).toBe(130);
    expect(built.strokes[0]?.contours[0]?.nodes[1]?.locked).toBe(true);
    expect((built.strokes[0]?.contours[0]?.nodes[2]?.in?.y as number) / 1).toBeCloseTo(49 * fit.sy + fit.ty, 9);
    const back = unfitDoc(built, fit.sy, fit.ty);
    expect(back.strokes[0]?.trim).toEqual([-50, 723]);
    expect(back.strokes[0]?.contours[0]?.nodes.map((n) => [n.x, n.y])).toEqual(bold.strokes[0]?.contours[0]?.nodes.map((n) => [n.x, n.y]));
    expect(JSON.stringify(docToVersion(back))).toBe(JSON.stringify(docToVersion(bold)));
    const [r, b] = [docBounds(regular), docBounds(bold)] as [Box, Box];
    expect(b.y0 * fit.sy + fit.ty).toBeCloseTo(r.y0, 6);
    expect(b.y1 * fit.sy + fit.ty).toBeCloseTo(r.y1, 6);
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
      format: "moji-editor/1",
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

  it("keeps the points whose handles stay even, in the file and in a version, beside the same path", () => {
    const doc = docFromGlyph(glyph(AMP, 105));
    (doc.strokes[0]?.contours[0]?.nodes[2] as Node).even = true;
    const file = docToEdit(doc, docFromGlyph(glyph(AMP, 105)), meta, "now");
    expect(file.strokes[0]?.d).toBe(AMP);
    expect(file.strokes[0]?.even).toEqual([[0, 2]]);
    expect(docFromEdit(JSON.parse(JSON.stringify(file)))).toEqual(doc);
    expect(docFromVersion(docToVersion(doc), "skeleton").strokes[0]?.contours[0]?.nodes[2]?.even).toBe(true);
    expect("even" in (docToEdit(docFromGlyph(glyph(AMP, 105)), doc, meta, "now").strokes[0] ?? {})).toBe(false);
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

describe("versions of a glyph", () => {
  const original = docFromGlyph(glyph(AMP, 105));
  const moved = (x: number) => {
    const doc = cloneDoc(original);
    (doc.strokes[0]?.contours[0]?.nodes[0] as Node).x = x;
    return doc;
  };
  const tag = (name: string, x: number): Tag => ({ name, at: `at ${name}`, ...docToVersion(moved(x)) });

  it("keeps the original lines of the first save through later saves and through tags", () => {
    const first = docToEdit(moved(720), original, meta, "one");
    expect(first.original).toEqual([{ d: AMP, width: 105 }]);
    expect("tags" in first || "chosen" in first).toBe(false);
    const fontNow = moved(999);
    const later = docToEdit(moved(730), fontNow, meta, "two", { original: first.original, tags: [tag("a", 720)], chosen: "a" });
    expect(later.original).toEqual([{ d: AMP, width: 105 }]);
    expect(later.chosen).toBe("a");
    expect(later.strokes[0]?.d).toContain("M730");
  });

  it("keeps a tag as it was through later edits of the draft", () => {
    const a = tag("a", 720);
    const before = JSON.stringify(a);
    const draft = docFromVersion(a, "skeleton");
    (draft.strokes[0]?.contours[0]?.nodes[0] as Node).x = 750;
    const file = docToEdit(draft, original, meta, "now", { tags: [a], chosen: "a" });
    expect(JSON.stringify(a)).toBe(before);
    expect(JSON.stringify(file.tags?.[0])).toBe(before);
    expect(docFromVersion(file.tags?.[0] as Tag, "skeleton")).toEqual(moved(720));
  });

  it("does not keep a chosen name that no tag has", () => {
    expect("chosen" in docToEdit(original, original, meta, "now", { tags: [tag("a", 720)], chosen: "gone" })).toBe(false);
    expect("chosen" in docToEdit(original, original, meta, "now", { tags: [], chosen: "a" })).toBe(false);
  });

  it("compares shapes without the locks", () => {
    const locked = moved(720);
    setLocked([locked.strokes[0]?.contours[0]?.nodes[1] as Node], true);
    expect(sameShape(docToVersion(locked), docToVersion(moved(720)))).toBe(true);
    expect(sameShape(docToVersion(moved(721)), docToVersion(moved(720)))).toBe(false);
    const wider = moved(720);
    (wider.strokes[0] as (typeof wider.strokes)[0]).width = 110;
    expect(sameShape(docToVersion(wider), docToVersion(moved(720)))).toBe(false);
    const spaced = moved(720);
    spaced.sides = [70, 62];
    expect(sameShape(docToVersion(spaced), docToVersion(moved(720)))).toBe(false);
  });

  it("sees that the font's own drawing changed after a draft began", () => {
    const file = docToEdit(moved(720), original, meta, "one");
    expect(fontMovedOn(file, original)).toBe(false);
    expect(fontMovedOn(file, moved(700))).toBe(true);
    const wider = cloneDoc(original);
    (wider.strokes[0] as (typeof wider.strokes)[0]).width = 110;
    expect(fontMovedOn(file, wider)).toBe(true);
    const twoLines = cloneDoc(original);
    twoLines.strokes.push(twoLines.strokes[0] as (typeof twoLines.strokes)[0]);
    expect(fontMovedOn(file, twoLines)).toBe(true);
    const later = docToEdit(moved(730), moved(700), meta, "two", { original: file.original });
    expect(fontMovedOn(later, original)).toBe(false);
  });

  it("names the next tag", () => {
    expect(nextTagName([[], []])).toBe("v1");
    expect(nextTagName([[tag("v1", 1), tag("round", 2)], [tag("v2", 3)]])).toBe("v3");
  });

  it("tells untouched, draft, confirmed and changed apart", () => {
    const file = (x: number, kept: Parameters<typeof docToEdit>[4] = {}) => docToEdit(moved(x), original, meta, "now", kept);
    expect(glyphState([undefined, undefined])).toBe("untouched");
    expect(glyphState([file(720), undefined])).toBe("draft");
    expect(glyphState([file(720, { tags: [tag("a", 720)] })])).toBe("draft");
    expect(glyphState([file(720, { tags: [tag("a", 720)], chosen: "a" }), undefined])).toBe("confirmed");
    expect(glyphState([file(725, { tags: [tag("a", 720)], chosen: "a" })])).toBe("changed");
    expect(glyphState([file(720, { tags: [tag("a", 720)], chosen: "a" }), file(720)])).toBe("changed");
    expect(glyphState([file(720, { tags: [tag("a", 720), tag("b", 725)], chosen: "b" })])).toBe("changed");
  });

  it("reads a file written before tags existed, under the tool's first name, as a draft", () => {
    const old = { ...JSON.parse(JSON.stringify(docToEdit(moved(720), original, meta, "now"))), format: "fude-glyphs/1" } as EditFile;
    expect(old.tags).toBeUndefined();
    expect(glyphState([old])).toBe("draft");
    expect(docFromEdit(old)).toEqual(moved(720));
    expect(confirmedGlyphs([old])).toEqual([]);
  });

  it("lists the confirmed glyphs with the chosen tag's lines and the lines they replace", () => {
    const regular = docToEdit(moved(730), original, meta, "now", { tags: [tag("a", 720), tag("b", 725)], chosen: "a" });
    const bold = docToEdit(moved(725), original, { ...meta, weight: "Bold" }, "now", { tags: [tag("b", 725)], chosen: "b" });
    const undecided = docToEdit(moved(1), original, { ...meta, codepoint: "0041", char: "A" }, "now", { tags: [tag("x", 1)] });
    const list = confirmedGlyphs([bold, undecided, regular]);
    expect(list.map((g) => [g.codepoint, g.weight, g.tag, g.draftDiffers])).toEqual([
      ["0026", "Regular", "a", true],
      ["0026", "Bold", "b", false],
    ]);
    expect(list[0]?.strokes[0]?.d).toBe(AMP.replace("M707", "M720"));
    expect(list[0]?.original).toEqual([{ d: AMP, width: 105 }]);
    expect(list[0]?.confirmedAt).toBe("at a");
  });
});
