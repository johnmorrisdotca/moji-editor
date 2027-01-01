import { describe, expect, it } from "vitest";
import { type Box, lockedIndexes, type Node, parsePath, serialisePath, setLocked } from "../src/geometry.ts";
import {
  boldFit,
  boldGain,
  COMPARE_SETS,
  centreInk,
  centresOf,
  cloneDoc,
  compareWeights,
  confirmedGlyphs,
  copyCentreLines,
  copyLines,
  docBounds,
  docFromEdit,
  docFromGlyph,
  docFromOutline,
  docFromVersion,
  docMetrics,
  docToEdit,
  docToVersion,
  draftOutdated,
  type EditFile,
  extremesOf,
  fitDoc,
  fontMovedOn,
  type GlyphData,
  glyphState,
  linesOf,
  nextTagName,
  pointKeys,
  roundMoved,
  sameLines,
  sameShape,
  spaceValue,
  type Tag,
  unconfirmedWeights,
  unfitDoc,
  versionDiff,
} from "../src/model.ts";

const BOLD = {
  fitTallerThan: 350,
  gains: [
    [138, 1.3],
    [104, 1.235],
    [0, 1.17],
  ] as [number, number][],
};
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
  font: "sample",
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

  it("keeps hundredths on both sides of the built ink width", () => {
    const doc = docFromGlyph(glyph(AMP, 105, { sides: [62.12, 62.23] }));
    expect(docMetrics(doc).advance).toBe(869.35);
    doc.sides[0] -= 0.01;
    expect(docMetrics(doc).advance).toBe(869.34);
  });

  it("uses a fixed advance when the glyph has one, and the font's own for an outline", () => {
    expect(docMetrics(docFromGlyph(glyph(AMP, 105, { advance: 671 }))).advance).toBe(671);
    const o = docFromOutline("M0 0 H100 V700 H0 Z", 180);
    expect(docMetrics(o)).toMatchObject({ advance: 180, shift: 0 });
    expect(o.strokes[0]?.contours[0]?.closed).toBe(true);
    expect(docMetrics(docFromGlyph(glyph("", 105)))).toMatchObject({ advance: 0, shift: 0, box: null });
  });

  it("squeezes a tall Bold glyph to Regular's height, as the build does", () => {
    const fit = boldFit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 130)), BOLD);
    expect(boldFit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 130)), {})).toBeNull();
    expect(fit?.sy).toBeCloseTo(0.9658, 3);
    expect(fit?.ty).toBeCloseTo(11.95, 0);
    expect(boldFit(docFromGlyph(glyph("M0 350 H364", 150)), docFromGlyph(glyph("M0 350 H364", 195)), BOLD)).toBeNull();
    expect(boldFit(docFromGlyph(glyph(AMP, 105)), docFromGlyph(glyph(AMP, 130, { advance: 800 })), BOLD)).toBeNull();
  });

  it("moves a glyph through the height fit and back without changing a digit", () => {
    const regular = docFromGlyph(glyph(AMP, 105));
    const bold = docFromGlyph(glyph(AMP, 130, { strokes: [{ d: AMP, weight: 105, gain: 1.235, width: 130, trim: [-50, 723], m: null }] }));
    setLocked([bold.strokes[0]?.contours[0]?.nodes[1] as Node], true);
    const fit = boldFit(regular, bold, BOLD) as { sy: number; ty: number };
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

  it("takes the Bold gains from the font's own rule, and none where it states none", () => {
    expect([150, 138, 137, 104, 103].map((w) => boldGain(w, BOLD))).toEqual([1.3, 1.3, 1.235, 1.235, 1.17]);
    expect(boldGain(150, {})).toBe(1);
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
      font: "sample",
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
    copyLines(r, b, true, BOLD);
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
    copyLines(r, b, true, BOLD);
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
    copyLines(r, b, true, BOLD);
    expect(b.strokes[1]).toMatchObject({ width: 195, weight: 150, gain: 1.3 });
    b.strokes.push({ contours: parsePath("M0 0 H50"), weight: 105, gain: 1.235, width: 130, trim: null, m: null });
    copyLines(b, r, false, BOLD);
    expect(r.strokes[2]).toMatchObject({ width: 105, weight: 105, gain: null });
    r.strokes.push({ contours: parsePath("M0 0 H50 V50 Z"), weight: 0, gain: null, width: 0, trim: null, m: null });
    copyLines(r, b, true, BOLD);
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

describe("two weights of one glyph", () => {
  const P = "M75 700 V75 H376 C587 75 587 345 376 345 H75";
  const HEAVY = "M75 723 V75 H397 C619 75 619 345 397 345 H75";
  const pair = (d: string, width: number, trim: [number, number] | null = null) =>
    docFromGlyph(glyph(d, width, { strokes: [{ d, weight: 150, gain: width === 150 ? null : 1.3, width, trim, m: null }] }));
  const moved = (doc: ReturnType<typeof pair>, dx: number, dy: number, node = 2) => {
    const next = cloneDoc(doc);
    const n = next.strokes[0]?.contours[0]?.nodes[node] as Node;
    n.x += dx;
    n.y += dy;
    return next;
  };

  it("are in step while lines the font shares stay the same", () => {
    const [r, b] = [pair(P, 150), pair(P, 195)];
    expect(compareWeights({ now: r, original: r }, { now: b, original: b })).toEqual({ shared: true, state: "in step", where: "" });
    const both = [moved(r, 10, 0), moved(b, 10, 0)] as const;
    expect(compareWeights({ now: both[0], original: r }, { now: both[1], original: b }).state).toBe("in step");
  });

  it("says which weight changed, where and by how much", () => {
    const [r, b] = [pair(P, 150), pair(P, 195)];
    const mine = compareWeights({ now: moved(r, 12, -5), original: r }, { now: b, original: b });
    expect(mine).toEqual({ shared: true, state: "this changed", where: "line 1, point 3 is 13 away (12 across, -5 down)" });
    expect(compareWeights({ now: b, original: b }, { now: moved(r, 12, -5), original: r }).state).toBe("other changed");
    const apart = compareWeights({ now: moved(r, 12, 0), original: r }, { now: moved(moved(b, 0, 9), 3, 0, 3), original: b });
    expect(apart.state).toBe("both changed");
    expect(apart.where).toBe("line 1, point 3 is 15 away (12 across, -9 down), and 1 more");
    const fewer = cloneDoc(b);
    fewer.strokes[0]?.contours[0]?.nodes.pop();
    expect(compareWeights({ now: r, original: r }, { now: fewer, original: b }).where).toBe("line 1 has 5 points here, 4 there");
  });

  it("compares each weight with its own original where one has a drawing of its own", () => {
    const [r, b] = [pair(P, 150), pair(HEAVY, 195)];
    expect(compareWeights({ now: r, original: r }, { now: b, original: b })).toEqual({ shared: false, state: "in step", where: "" });
    expect(compareWeights({ now: moved(r, 5, 0), original: r }, { now: b, original: b })).toEqual({
      shared: false,
      state: "this changed",
      where: "",
    });
    expect(compareWeights({ now: r, original: r }, { now: moved(b, 5, 0), original: b }).state).toBe("other changed");
    expect(compareWeights({ now: moved(r, 5, 0), original: r }, { now: moved(b, 7, 0), original: b }).state).toBe("in step");
  });

  it("copies the centre lines to the other weight and keeps its widths, gain, cuts and bearings", () => {
    const r = moved(pair(P, 150, [-50, 700]), 20, 0);
    r.sides = [40, 40];
    const b = pair(P, 195, [-50, 723]);
    copyCentreLines(r, b, true, BOLD);
    expect(sameLines(r, b)).toBe(true);
    expect(b.strokes[0]).toMatchObject({ width: 195, weight: 150, gain: 1.3, trim: [-50, 723] });
    expect(b.sides).toEqual([62, 62]);
    r.strokes.push({ ...(r.strokes[0] as (typeof r.strokes)[0]), contours: parsePath("M0 0 H100"), width: 138, trim: [0, 700] });
    copyCentreLines(r, b, true, BOLD);
    expect(b.strokes).toHaveLength(2);
    expect(b.strokes[1]).toMatchObject({ width: Math.round(138 * 1.3), trim: [0, 700] });
    expect(b.strokes[0]?.trim).toEqual([-50, 723]);
  });

  it("names the weights left unconfirmed beside a confirmed one, with what they hold", () => {
    const file = (weight: string, d: string, chosen?: string): EditFile => {
      const o = pair(P, 150);
      const now = docFromGlyph(glyph(d, 150, { strokes: [{ d, weight: 150, gain: null, width: 150, trim: null, m: null }] }));
      const tags = chosen ? [{ name: chosen, at: "2026-12-23T00:00:00.000Z", ...docToVersion(now) }] : [];
      return docToEdit(now, o, { ...meta, weight }, "2026-12-23T00:00:00.000Z", { tags, chosen });
    };
    const weights = ["Regular", "Bold"];
    expect(unconfirmedWeights([file("Regular", HEAVY, "v1"), undefined], weights)).toEqual([{ weight: "Bold", draft: "none" }]);
    expect(unconfirmedWeights([file("Regular", HEAVY, "v1"), file("Bold", P)], weights)).toEqual([
      { weight: "Bold", draft: "same as font" },
    ]);
    expect(unconfirmedWeights([file("Regular", HEAVY), file("Bold", HEAVY, "v1")], weights)).toEqual([
      { weight: "Regular", draft: "differs" },
    ]);
    expect(unconfirmedWeights([file("Regular", HEAVY, "v1"), file("Bold", HEAVY, "v1")], weights)).toEqual([]);
    expect(unconfirmedWeights([file("Regular", HEAVY), undefined], weights)).toEqual([]);
  });

  it("puts only the moved points on whole numbers, in the script's own heights", () => {
    const regular = pair(P, 150);
    const bold = docFromGlyph(glyph("M75 723.37 V75 H397 C619 75 619 345 397 345 H75", 195));
    const fit = boldFit(regular, bold, BOLD) as { sy: number; ty: number };
    const before = pointKeys(bold);
    const built = fitDoc(bold, fit.sy, fit.ty);
    const corner = built.strokes[0]?.contours[0]?.nodes[2] as Node;
    const dy = Math.round(corner.y) + 20 - corner.y;
    corner.x += 13;
    corner.y += dy;
    if (corner.out) corner.out = { x: corner.out.x + 13, y: corner.out.y + dy };
    const stored = unfitDoc(built, fit.sy, fit.ty);
    const raw = stored.strokes[0]?.contours[0]?.nodes[2] as Node;
    expect(Number.isInteger(raw.y)).toBe(false);
    expect(roundMoved(stored, before)).toBe(true);
    expect([raw.x, Number.isInteger(raw.y), Number.isInteger(raw.out?.y)]).toEqual([410, true, true]);
    expect((raw.out?.y as number) - raw.y).toBeCloseTo(0, 9);
    expect(Math.abs(raw.y * fit.sy + fit.ty - corner.y)).toBeLessThan(0.5);
    const nodes = stored.strokes[0]?.contours[0]?.nodes as Node[];
    expect(nodes[0]?.y).toBe(723.37);
    expect(nodes.filter((_, i) => i !== 2).map((n) => [n.x, n.y])).toEqual(
      bold.strokes[0]?.contours[0]?.nodes.filter((_, i) => i !== 2).map((n) => [n.x, n.y]),
    );
    expect(roundMoved(stored, pointKeys(stored))).toBe(false);
    const copy = cloneDoc(regular);
    copyLines(stored, copy, false, BOLD);
    expect(copy.strokes[0]?.contours[0]?.nodes.every((n, i) => i === 0 || (Number.isInteger(n.x) && Number.isInteger(n.y)))).toBe(true);
  });

  it("rounds a handle that was moved on its own and leaves its point alone", () => {
    const doc = pair(P, 150);
    const before = pointKeys(doc);
    const n = doc.strokes[0]?.contours[0]?.nodes[2] as Node;
    n.out = { x: 590.4, y: 80.6 };
    expect(roundMoved(doc, before)).toBe(true);
    expect(n.out).toEqual({ x: 590, y: 81 });
    expect([n.x, n.y]).toEqual([376, 75]);
  });
});

describe("a draft whose font drawing has changed", () => {
  const was = docFromGlyph(glyph(AMP, 105));
  const draft = docFromGlyph(glyph(AMP.replace("M707 653", "M720 640"), 105));
  const now = docFromGlyph(glyph(AMP.replace("M707 653", "M700 660"), 105));
  const file = docToEdit(draft, was, meta, "now");

  it("is asked about only when the font draws something else than when the draft began", () => {
    expect(draftOutdated(file, was)).toBe(false);
    expect(draftOutdated(file, now)).toBe(true);
    expect(draftOutdated(file, docFromGlyph(glyph(AMP, 130)))).toBe(true);
    expect(draftOutdated(undefined, now)).toBe(false);
    expect(draftOutdated(file, null)).toBe(false);
  });

  it("is not asked about again for the drawing the draft was kept over, and is for the next one", () => {
    const kept = docToEdit(draft, was, meta, "later", { original: file.original, keptOver: linesOf(now) });
    expect(kept.original).toEqual(file.original);
    expect(draftOutdated(kept, now)).toBe(false);
    expect(draftOutdated(kept, docFromGlyph(glyph(AMP.replace("M707 653", "M690 660"), 105)))).toBe(true);
  });

  it("is not asked about when the draft already draws what the font does, or when the two are of different kinds", () => {
    expect(draftOutdated(file, draft)).toBe(false);
    expect(draftOutdated(file, docFromOutline("M0 0L10 0L10 10Z", 100))).toBe(false);
    expect(draftOutdated({ ...file, mode: "outline" }, docFromOutline("", 0))).toBe(false);
  });

  it("is listed for the font with the newer lines it was kept over, which are the ones to replace", () => {
    const tags = [{ name: "v1", at: "now", ...docToVersion(draft) }];
    const kept = { ...docToEdit(draft, was, meta, "later", { tags, chosen: "v1" }), keptOver: linesOf(now) };
    expect(confirmedGlyphs([kept])[0]?.original).toEqual(linesOf(now));
    expect(confirmedGlyphs([{ ...kept, keptOver: undefined }])[0]?.original).toEqual(linesOf(was));
    expect(confirmedGlyphs([{ ...kept, keptOver: 7 as never }])[0]?.original).toEqual(linesOf(was));
  });

  it("is not stopped by a keptOver that is not a list", () => {
    expect(draftOutdated({ ...file, keptOver: "all" as never }, now)).toBe(true);
  });
});

describe("the widest, narrowest, tallest and shortest of a set", () => {
  const box = (w: number, h: number) => ({ x0: 10, y0: 700 - h, x1: 10 + w, y1: 700 });
  it("picks each by the size of its ink, the first of equals, and leaves out empty glyphs", () => {
    const glyphs = [
      { char: "A", box: box(500, 700) },
      { char: "B", box: null },
      { char: "I", box: box(140, 700) },
      { char: "W", box: box(800, 690) },
      { char: "M", box: box(800, 712) },
    ];
    const found = extremesOf(glyphs);
    expect([found.widest?.char, found.narrowest?.char, found.tallest?.char, found.shortest?.char]).toEqual(["W", "I", "M", "W"]);
    expect(extremesOf([{ box: null }])).toEqual({});
  });
  it("keeps each set to its own kind of character", () => {
    const of = (text: string) =>
      Object.entries(COMPARE_SETS)
        .filter(([, s]) => [...text].every((c) => s.has(c.codePointAt(0) as number)))
        .map(([k]) => k);
    expect([of("AZ"), of("az"), of("09"), of("あんアヺ")]).toEqual([["capitals"], ["small"], ["figures"], ["kana"]]);
    for (const mark of "&゛ー・Ａ") expect(of(mark)).toEqual([]);
  });
});

describe("true centres", () => {
  const square = (advance: number) => docFromOutline("M100 100L300 100L300 700L100 700Z", advance);

  it("measures the ink against the advance, and cap height to baseline", () => {
    expect(centresOf(square(600), 700)).toEqual({ ink: { x: 200, y: 400 }, frame: { x: 300, y: 350 }, off: { x: -100, y: 50 } });
    expect(centresOf(docFromOutline("", 600), 700)).toBeNull();
  });

  it("moves an outline's ink to the middle of the advance, by whole units when asked", () => {
    const doc = square(601);
    expect(centreInk(doc, true)).toBe(true);
    expect(docBounds(doc)).toMatchObject({ x0: 201, x1: 401, y0: 100, y1: 700 });
    expect(doc.advance).toBe(601);
    expect(centreInk(doc, true)).toBe(false);
    expect(centreInk(doc, false)).toBe(true);
    expect(centresOf(doc, 700)?.off.x).toBe(0);
  });

  it("shares the side spaces out round centre lines, which stay, and keeps the advance", () => {
    const doc = docFromGlyph(glyph(AMP, 105, { sides: [90, 30] }));
    const before = docMetrics(doc);
    expect(centreInk(doc, false)).toBe(true);
    expect(doc.sides[0] + doc.sides[1]).toBeCloseTo(120, 6);
    expect(docMetrics(doc).advance).toBe(before.advance);
    expect(docMetrics(doc).box).toEqual(before.box);
    expect(centresOf(doc, 700)?.off.x).toBe(0);
    const fixed = docFromGlyph(glyph(AMP, 105, { advance: 1000 }));
    centreInk(fixed, false);
    expect(fixed.advance).toBe(1000);
    expect(centresOf(fixed, 700)?.off.x).toBeCloseTo(0, 1);
  });
});

describe("what differs between two drawings of a glyph", () => {
  const was = docFromGlyph(glyph(AMP, 105));

  it("says that nothing does", () => {
    expect(versionDiff(was, cloneDoc(was))).toEqual([
      "Widths: the same",
      "Side spaces: the same",
      "Advance: the same, 869",
      "Points moved: none",
    ]);
  });

  it("lists widths, side spaces, advance and the points moved, with the furthest", () => {
    const now = docFromGlyph(glyph(AMP.replace("M707 653", "M720 653").replace("L202 278", "L202 281"), 120, { sides: [62, 80] }));
    const said = versionDiff(was, now);
    expect(said).toContain("Widths: line 1 105 → 120");
    expect(said).toContain("Side spaces: right 62 → 80");
    expect(said.find((l) => l.startsWith("Advance:"))).toMatch(/^Advance: 869 → \d+(\.\d+)? \(\+/);
    expect(said).toContain("Points moved: 2, by 13 units at most");
  });

  it("counts a handle that changed on a point that stayed, and does not pair points that have no partner", () => {
    expect(versionDiff(was, docFromGlyph(glyph(AMP.replace("C76 182", "C60 170"), 105)))).toContain(
      "Points that stayed with a handle changed: 1",
    );
    const longer = versionDiff(was, docFromGlyph(glyph(`${AMP} L700 340`, 105)));
    expect(longer.at(-1)).toContain("are not compared one to one");
    expect(longer).toContain("Points moved: none");
  });
});

describe("a side space box", () => {
  const sides: Record<string, [number, number]> = { n: [60, 50], "8": [45, 45] };
  const read = (text: string, side = 0) => spaceValue(text, 62, (c, other) => sides[c]?.[other ? 1 - side : side] ?? null);

  it("takes a number, a sum, and a change of what is there", () => {
    expect(["40", "-10", "62+10", "62 - 10", "+10", "+10-4", "1.5+1"].map((t) => read(t))).toEqual([40, -10, 72, 52, 72, 68, 2.5]);
  });

  it("takes another glyph's value, or its other side", () => {
    expect([read("=n"), read("=n", 1), read("=|n"), read("=n+10"), read("=8-5"), read("= n")]).toEqual([60, 50, 50, 70, 40, 60]);
  });

  it("refuses anything else", () => {
    for (const t of ["", "wide", "=", "=z", "=nn", "10+", "1e9", "999999", "=n*2"]) expect(read(t), t).toBeNull();
  });
});
