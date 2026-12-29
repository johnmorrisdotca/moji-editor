import { expect, test } from "vitest";
import { readChosen } from "../demo/read-font.ts";
import { cleanCentreLines } from "../src/clean.ts";
import { casePairs, readFont } from "../src/font-data.ts";
import { fontBytes } from "./made-up-font.ts";

function alphabet(style: string) {
  const bytes = fontBytes("Sample", style, undefined, true);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  return readChosen(buffer, "sample.ttf").loaded;
}

test("a single alphabet has 26 pairs, and a different lowercase keeps its own letters", () => {
  const regular = alphabet("Regular");
  const pairs = casePairs(["Regular"], null, () => regular);
  expect(Object.keys(pairs)).toHaveLength(26);
  expect(pairs["0053"]).toBe("0073");

  for (let cp = 97; cp <= 122; cp++) {
    const index = regular.font.tables.cmap.glyphIndexMap[cp];
    regular.font.glyphs.get(index).path.lineTo(200, 200);
  }
  expect(casePairs(["Regular"], null, () => regular)).toEqual({});
});

test("a pair must match in every weight, by glyph or by drawing and width", () => {
  const regular = alphabet("Regular");
  const bold = alphabet("Bold");
  const map = bold.font.tables.cmap.glyphIndexMap;
  map[97] = map[65];
  bold.font.glyphs.get(map[98]).advanceWidth = 610;
  bold.font.glyphs.get(map[99]).path.lineTo(200, 200);
  delete map[100];
  const changed = readFont(bold.font);
  const pairs = casePairs(["Regular", "Bold"], null, (w) => (w === "Regular" ? regular : changed));
  expect(pairs["0041"]).toBe("0061");
  expect(pairs["0042"]).toBeUndefined();
  expect(pairs["0043"]).toBeUndefined();
  expect(pairs["0044"]).toBeUndefined();
  expect(Object.keys(pairs)).toHaveLength(23);
});

test("centre lines can share a glyph or spell the same path differently", () => {
  const glyph = { char: "A", sides: [10, 10], builtAdvance: 500, strokes: [{ d: "M0 0 H40", width: 80, weight: 80 }] };
  const src = {
    glyphs: {
      uni0041: glyph,
      uni0061: { ...glyph, char: "a", strokes: [{ ...glyph.strokes[0], d: "M0,0 L40,0" }] },
      uni0042: { ...glyph, char: "B" },
    },
    cmap: { "0041": "uni0041", "0061": "uni0061", "0042": "uni0042", "0062": "uni0042" },
  };
  const bold = { ...src, glyphs: { ...src.glyphs, uni0061: { ...src.glyphs.uni0061, builtAdvance: 501 } } };
  const lines = cleanCentreLines({ weights: { Regular: src, Bold: bold } });
  if (!lines) throw new Error("missing lines");
  const found = { lines, from: "sample" };
  expect(casePairs(["Regular"], found, () => null)).toEqual({ "0041": "0061", "0042": "0062" });
  expect(casePairs(["Regular", "Bold"], found, () => null)).toEqual({ "0042": "0062" });
});
