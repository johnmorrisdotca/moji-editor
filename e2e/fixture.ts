import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import opentype from "opentype.js";
import { pretty } from "../server/store.ts";
import { boldFit, boldGain, docBounds, docFromGlyph, docMetrics, type GlyphData } from "../src/model.ts";

/**
 * The fonts the browser tests run on. They are made here, at test time, and are nobody's real font: the shapes are
 * plain made-up ones (the ampersand is the one the tests have always moved about). Four font repositories:
 *   sample-lines    centre lines in two weights, with a moji-editor folder that carries them as a file
 *   sample-outline  outlines only, named by the list, with no moji-editor folder yet
 *   sample-marks    outlines only, found by looking for font files, with no moji-editor folder yet
 *   sample-shared   the lines font again as someone else's repository, opened read-only
 * Beside them, in the same parent folder, sit things that looking for fonts must pass over: a folder with no font, a
 * font two folders down, a hidden folder, a node_modules folder and a link that leads out of the parent folder.
 */
export const FIXTURE = resolve("test-results/fixture");
export const EDITS = resolve("test-results/edits");
export const DATA = resolve("test-results/data");
export const LIST = join(FIXTURE, "fonts.local.json");
export const OUTSIDE = resolve("test-results/outside");
/** MOJI_TEST_FILE_CLONES lets the test server copy a repository over file://, which the editor otherwise refuses. */
export const ENV = { MOJI_FONTS_LIST: LIST, MOJI_DATA_DIR: DATA, MOJI_EDITS_DIR: EDITS, MOJI_TEST_FILE_CLONES: "1" };
export const root = (id: string) => join(FIXTURE, id);
export const folder = (id: string) => join(root(id), "moji-editor");
export const AMP = "M707 653 L202 278 C76 182 155 49 307 49 Q450 49 450 219 M203 284 C-37 341 8 650 270 650 Q524 650 652 330";

const CAP = 700;
const GUIDES = [
  { y: 0, label: "cap height" },
  { y: 68, label: "round centre 68", line: true },
  { y: 75, label: "bar centre 75", line: true },
  { y: 350, label: "middle" },
  { y: 625, label: "bar centre 625", line: true },
  { y: 632, label: "round centre 632", line: true },
  { y: 700, label: "baseline" },
];

type Line = { d: string; weight: number; trim?: [number, number]; bold?: string };
type Drawn = { cps: number[]; sides: [number, number]; advance?: number; lines: Line[] };

/** The made-up centre lines, in the editor's space: y grows downwards, the cap height is at 0 and the baseline at 700. */
const LINES: Drawn[] = [
  { cps: [0x20], sides: [0, 0], advance: 300, lines: [] },
  { cps: [0x26, 0xff06], sides: [62, 62], lines: [{ d: AMP, weight: 105 }] },
  {
    cps: [0x32],
    sides: [40, 40],
    lines: [{ d: "M110 210 C110 120 200 70 320 70 C440 70 530 130 530 220 C530 300 470 350 380 410 L70 630 H560", weight: 140 }],
  },
  {
    cps: [0x38],
    sides: [45, 45],
    lines: [
      {
        d: "M320 350 C200 350 130 290 130 210 C130 130 210 70 320 70 C430 70 510 130 510 210 C510 290 440 350 320 350 C190 350 100 410 100 490 C100 570 190 630 320 630 C450 630 540 570 540 490 C540 410 450 350 320 350",
        weight: 140,
      },
    ],
  },
  { cps: [0x41], sides: [20, 20], lines: [{ d: "M50 700 L330 20 L610 700 M165 480 H495", weight: 140, trim: [0, 700] }] },
  { cps: [0x45, 0xff25], sides: [45, 35], lines: [{ d: "M570 70 H70 V630 H570 M70 350 H470", weight: 140 }] },
  { cps: [0x46], sides: [45, 25], lines: [{ d: "M540 70 H70 V700 M70 350 H420", weight: 140 }] },
  {
    cps: [0x47],
    sides: [30, 40],
    lines: [
      { d: "M600 180 C560 110 480 70 360 70 C190 70 70 190 70 350 C70 510 190 630 360 630 C500 630 610 560 610 400 H400", weight: 140 },
    ],
  },
  { cps: [0x48], sides: [50, 50], lines: [{ d: "M70 0 V700 M530 0 V700 M70 350 H530", weight: 140 }] },
  { cps: [0x4d], sides: [50, 50], lines: [{ d: "M70 700 V70 L400 560 L730 70 V700", weight: 140, trim: [0, 700] }] },
  {
    cps: [0x50],
    sides: [50, 25],
    lines: [
      {
        d: "M70 700 V70 H360 C480 70 560 130 560 230 C560 330 480 390 360 390 H70",
        bold: "M70 700 V70 H350 C460 70 540 130 540 230 C540 330 460 390 350 390 H70",
        weight: 140,
      },
    ],
  },
  {
    cps: [0x51],
    sides: [30, 30],
    lines: [
      { d: "M360 70 C190 70 70 190 70 350 C70 510 190 630 360 630 C530 630 650 510 650 350 C650 190 530 70 360 70", weight: 140 },
      { d: "M450 520 L640 700", weight: 120 },
    ],
  },
  {
    cps: [0x52],
    sides: [50, 20],
    lines: [
      { d: "M70 700 V0 M70 70 H350 C470 70 550 130 550 220 C550 310 470 370 350 370 H70", weight: 140 },
      { d: "M330 370 L560 700", weight: 120, trim: [0, 700] },
    ],
  },
  { cps: [0x57], sides: [20, 20], lines: [{ d: "M50 0 L250 640 L430 150 L610 640 L810 0", weight: 140, trim: [0, 700] }] },
  { cps: [0x5b], sides: [60, 60], lines: [{ d: "M330 -35 H160 V735 H330", weight: 120 }] },
  { cps: [0x5d], sides: [60, 60], lines: [{ d: "M70 -35 H240 V735 H70", weight: 120 }] },
  {
    cps: [0x30a2],
    sides: [50, 50],
    lines: [{ d: "M90 120 H640 C620 250 540 340 420 400 M360 250 C360 450 300 580 150 680", weight: 120 }],
  },
];

const name = (cp: number) => (cp === 0x20 ? "space" : `uni${cp.toString(16).toUpperCase().padStart(4, "0")}`);
/** How the made-up lines fonts' Bold is built, as their font.json says it. */
export const BOLD = {
  fitTallerThan: 350,
  gains: [
    [138, 1.3],
    [104, 1.235],
    [0, 1.17],
  ] as [number, number][],
};
const whole = (v: number) => Math.round(v * 100) / 100;

function glyphOf(g: Drawn, bold: boolean): GlyphData {
  return {
    char: String.fromCodePoint(g.cps[0] as number),
    sides: g.sides,
    advance: g.advance ?? null,
    builtAdvance: 0,
    strokes: g.lines.map((l) => {
      const gain = bold ? boldGain(l.weight, BOLD) : null;
      return {
        d: (bold && l.bold) || l.d,
        weight: l.weight,
        gain,
        width: gain ? Math.round(l.weight * gain) : l.weight,
        trim: l.trim ?? null,
        m: null,
      };
    }),
    derived: false,
  };
}

/** The centre lines of both weights as a font's folder carries them, each glyph with where the build puts it. */
function centreLines() {
  const weights: Record<string, { glyphs: Record<string, GlyphData>; cmap: Record<string, string> }> = {};
  for (const w of ["Regular", "Bold"]) {
    const glyphs: Record<string, GlyphData> = {};
    const cmap: Record<string, string> = {};
    for (const g of LINES) {
      const data = glyphOf(g, w === "Bold");
      const doc = docFromGlyph(data);
      const fit = w === "Bold" ? boldFit(docFromGlyph(glyphOf(g, false)), doc, BOLD) : null;
      const m = docMetrics(doc);
      glyphs[name(g.cps[0] as number)] = {
        ...data,
        builtAdvance: m.advance,
        ...(m.box ? { shift: whole(m.shift), fitY: [whole(fit?.sy ?? 1), whole(fit?.ty ?? 0)] } : {}),
      };
      for (const cp of g.cps) cmap[cp.toString(16).toUpperCase().padStart(4, "0")] = name(g.cps[0] as number);
    }
    weights[w] = { glyphs, cmap };
  }
  return { source: "made for the editor's own tests", capHeight: CAP, weights };
}

function fontFile(family: string, style: string, glyphs: opentype.Glyph[]): Buffer {
  const notdef = new opentype.Glyph({ name: ".notdef", advanceWidth: 500, path: new opentype.Path() });
  const font = new opentype.Font({
    familyName: family,
    styleName: style,
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [notdef, ...glyphs],
  });
  return Buffer.from(font.toArrayBuffer());
}

/** A closed shape from points given in the font's own space: y grows upwards from the baseline. */
function shape(points: [number, number][]): opentype.Path {
  const path = new opentype.Path();
  points.forEach(([x, y], i) => {
    if (i) path.lineTo(x, y);
    else path.moveTo(x, y);
  });
  path.close();
  return path;
}

/** A built font for the lines: each glyph is the box its ink fills, where the centre lines and side spaces put it. */
function linesFont(family: string, w: string): Buffer {
  return fontFile(
    family,
    w,
    LINES.map((g) => {
      const m = docMetrics(docFromGlyph(glyphOf(g, w === "Bold")));
      const tall = docBounds(docFromGlyph(glyphOf(g, false)));
      const [x0, x1] = [g.sides[0], g.sides[0] + (m.box ? m.box.x1 - m.box.x0 : 0)].map(Math.round) as [number, number];
      const [y0, y1] = tall ? [Math.round(CAP - tall.y1), Math.round(CAP - tall.y0)] : [0, 0];
      return new opentype.Glyph({
        name: name(g.cps[0] as number),
        unicode: g.cps[0] as number,
        unicodes: g.cps,
        advanceWidth: m.advance,
        path: m.box
          ? shape([
              [x0, y0],
              [x0, y1],
              [x1, y1],
              [x1, y0],
            ])
          : new opentype.Path(),
      });
    }),
  );
}

/** Outlines only: capitals A to R as blocks, each with a notch of its own, so no two are alike. */
function outlineFont(): Buffer {
  const glyphs = [new opentype.Glyph({ name: "space", unicode: 0x20, advanceWidth: 300, path: new opentype.Path() })];
  for (let i = 0; i < 18; i++) {
    const wide = 420 + 15 * i;
    const at = 100 + 30 * i;
    glyphs.push(
      new opentype.Glyph({
        name: String.fromCodePoint(0x41 + i),
        unicode: 0x41 + i,
        advanceWidth: wide + 160,
        path: shape([
          [80, 0],
          [80, CAP],
          [80 + wide, CAP],
          [80 + wide, at + 120],
          [80 + wide - 150, at + 120],
          [80 + wide - 150, at],
          [80 + wide, at],
          [80 + wide, 0],
        ]),
      }),
    );
  }
  return fontFile("Sample Outline", "Regular", glyphs);
}

/** Outlines only, with curves: twelve round marks in the private-use block, each a little larger than the one before. */
function marksFont(): Buffer {
  const glyphs: opentype.Glyph[] = [];
  for (let i = 0; i < 12; i++) {
    const r = 180 + 15 * i;
    const [cx, cy, k] = [r + 60, 350, Math.round(r * 0.55)];
    const path = new opentype.Path();
    path.moveTo(cx - r, cy);
    path.curveTo(cx - r, cy + k, cx - k, cy + r, cx, cy + r);
    path.curveTo(cx + k, cy + r, cx + r, cy + k, cx + r, cy);
    path.curveTo(cx + r, cy - k, cx + k, cy - r, cx, cy - r);
    path.curveTo(cx - k, cy - r, cx - r, cy - k, cx - r, cy);
    path.close();
    const cp = 0xe000 + i;
    glyphs.push(new opentype.Glyph({ name: `uni${cp.toString(16).toUpperCase()}`, unicode: cp, advanceWidth: 2 * r + 120, path }));
  }
  return fontFile("Sample Marks", "Regular", glyphs);
}

const fontJson = (family: string) => ({
  format: "moji-editor/font/1",
  name: family,
  weights: Object.fromEntries(["Regular", "Bold"].map((w) => [w, `fonts/${family.replace(" ", "")}-${w}.otf`])),
  guides: GUIDES,
  bold: BOLD,
  preview: "A&8 HAM & EGG",
  references: "8PR",
  licence: "MIT, made for this editor's tests",
});

/** Put every font's moji-editor folder, the editor's own data and the edits folder of before back to how a test finds them. */
export function resetFixture() {
  writeList();
  rmSync(EDITS, { recursive: true, force: true });
  rmSync(DATA, { recursive: true, force: true });
  for (const [id, family] of [
    ["sample-lines", "Sample Lines"],
    ["sample-shared", "Sample Shared"],
  ] as const) {
    rmSync(join(folder(id), "glyphs"), { recursive: true, force: true });
    rmSync(join(folder(id), "guides.json"), { force: true });
    mkdirSync(folder(id), { recursive: true });
    writeFileSync(join(folder(id), "font.json"), `${pretty(fontJson(family))}\n`);
  }
  writeFileSync(
    join(folder("sample-shared"), "guides.json"),
    `${pretty({ format: "moji-editor/guides/1", guides: [{ id: "theirs", axis: "y", at: 200, label: "", locked: true, glyph: null }] })}\n`,
  );
  rmSync(folder("sample-outline"), { recursive: true, force: true });
  rmSync(folder("sample-marks"), { recursive: true, force: true });
}

export function buildFixture() {
  rmSync(FIXTURE, { recursive: true, force: true });
  for (const [id, family] of [
    ["sample-lines", "Sample Lines"],
    ["sample-shared", "Sample Shared"],
  ] as const) {
    mkdirSync(join(root(id), "fonts"), { recursive: true });
    mkdirSync(folder(id), { recursive: true });
    for (const w of ["Regular", "Bold"])
      writeFileSync(join(root(id), "fonts", `${family.replace(" ", "")}-${w}.otf`), linesFont(family, w));
    writeFileSync(join(folder(id), "centre-lines.json"), `${JSON.stringify(centreLines())}\n`);
  }
  mkdirSync(join(root("sample-outline"), "fonts"), { recursive: true });
  writeFileSync(join(root("sample-outline"), "fonts", "SampleOutline-Regular.otf"), outlineFont());
  mkdirSync(join(root("sample-marks"), "fonts"), { recursive: true });
  writeFileSync(join(root("sample-marks"), "fonts", "SampleMarks-Regular.otf"), marksFont());
  const decoy = (dir: string, family: string) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${family}-Regular.otf`), fontFile(family, "Regular", []));
  };
  mkdirSync(join(FIXTURE, "notes"), { recursive: true });
  writeFileSync(join(FIXTURE, "notes", "README.md"), "no font here\n");
  decoy(join(FIXTURE, "nested", "inner", "fonts"), "Nested");
  decoy(join(FIXTURE, ".hidden", "fonts"), "Hidden");
  decoy(join(FIXTURE, "node_modules", "fonts"), "Packaged");
  rmSync(OUTSIDE, { recursive: true, force: true });
  decoy(join(OUTSIDE, "fonts"), "Outside");
  symlinkSync(OUTSIDE, join(FIXTURE, "link-out"));
  resetFixture();
}

/** The list of fonts the tests start from. */
export function writeList() {
  writeFileSync(
    LIST,
    `${pretty({
      fonts: [
        { id: "sample-lines", path: root("sample-lines") },
        {
          id: "sample-outline",
          path: root("sample-outline"),
          font: { name: "Sample Outline", weights: { Regular: "fonts/SampleOutline-Regular.otf" } },
        },
        { id: "sample-marks", path: root("sample-marks"), font: { name: "Sample Marks" } },
        { id: "sample-shared", path: root("sample-shared"), readOnly: true },
      ],
    })}\n`,
  );
}

if (import.meta.main) buildFixture();
