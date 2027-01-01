import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveToFolder } from "../scripts/move-to-font-folder.ts";
import { refreshSkeleton } from "../server/fonts.ts";
import {
  cleanCentreLines,
  cleanFontJson,
  cleanGuides,
  type Entry,
  fontJsonOf,
  inside,
  ownRequest,
  type Places,
  pretty,
  readGlyphs,
  readGuides,
  readList,
  removeGlyph,
  resolveFont,
  storeOf,
  writeGlyph,
  writeGuides,
  writeSettings,
  writeSheet,
} from "../server/store.ts";

import { fontBytes } from "./made-up-font.ts";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, renameSync: vi.fn(fs.renameSync), rmSync: vi.fn(fs.rmSync) };
});

let tmp = "";
let places: Places;
let root = "";
const entry = (more: Partial<Entry> = {}): Entry => ({
  id: "sample",
  path: root,
  font: { name: "Sample", weights: { Regular: "fonts/Sample-Regular.ttf" }, preview: "AB", references: "8" },
  ...more,
});
const font = (more: Partial<Entry> = {}) => resolveFont(entry(more), places);
const glyph = (d: string) => ({ format: "moji-editor/1", codepoint: "0041", weight: "Regular", strokes: [{ d, width: 80 }] });
/** Every file under a folder, as paths from it. */
const tree = (dir: string): string[] =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((e) => !e.isDirectory())
        .map((e) => relative(dir, join(e.parentPath, e.name)))
        .sort()
    : [];

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "moji-store-"));
  root = join(tmp, "font");
  mkdirSync(join(root, "fonts"), { recursive: true });
  writeFileSync(join(root, "fonts", "Sample-Regular.ttf"), "not a real font");
  places = { list: join(tmp, "fonts.local.json"), data: join(tmp, "data"), edits: join(tmp, "edits") };
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("paths named by a font's folder", () => {
  it("keeps a relative path inside the repository", () => {
    expect(inside(root, "fonts/Sample-Regular.ttf")).toBe(join(root, "fonts", "Sample-Regular.ttf"));
    expect(inside(root, "not/there/yet.json")).toBe(join(root, "not", "there", "yet.json"));
  });

  it.each([
    ["an absolute path", "/etc/passwd"],
    ["a home path", "~/.ssh/id_ed25519"],
    ["a parent step", "../other/font.ttf"],
    ["a parent step further in", "fonts/../../other.ttf"],
    ["a parent step with the other slash", "fonts\\..\\..\\other.ttf"],
    ["a drive letter", "C:\\Windows\\win.ini"],
    ["a null byte", "fonts/a\0.ttf"],
    ["nothing", ""],
    ["the repository itself", "."],
    ["a number", 7],
    ["an over-long path", `fonts/${"a".repeat(2000)}`],
  ])("refuses %s", (_what, rel) => {
    expect(inside(root, rel)).toBeNull();
  });

  it("refuses a link that leads out of the repository, unless told not to follow it", () => {
    writeFileSync(join(tmp, "outside.txt"), "x");
    symlinkSync(join(tmp, "outside.txt"), join(root, "fonts", "link.ttf"));
    expect(inside(root, "fonts/link.ttf")).toBeNull();
    expect(inside(root, "fonts/link.ttf", false)).toBe(join(root, "fonts", "link.ttf"));
  });
});

describe("font.json", () => {
  it("keeps the good fields and names each one it drops", () => {
    const { font: f, problems } = cleanFontJson({
      format: "moji-editor/font/1",
      name: "Sample",
      weights: { Regular: "fonts/a.ttf", "bad/name": "fonts/b.ttf", Bold: 5 },
      guides: [
        { y: 0, label: "cap", line: true },
        { y: "700", label: "baseline" },
        { y: 700, label: "baseline" },
      ],
      preview: "A".repeat(501),
      references: "8PR",
      ghostInk: "middle",
      licence: "OFL-1.1",
      adapter: { script: "sources/build.py", python: ".venv/bin/python", env: { GOOD_ONE: "1", "bad-key": "2" } },
      theme: { paper: "#f8f5eb", ink: "url(x)" },
      extra: "dropped silently",
    });
    expect(f).toEqual({
      name: "Sample",
      weights: { Regular: "fonts/a.ttf" },
      guides: [
        { y: 0, label: "cap", line: true },
        { y: 700, label: "baseline" },
      ],
      references: "8PR",
      licence: "OFL-1.1",
      adapter: { script: "sources/build.py", python: ".venv/bin/python", env: { GOOD_ONE: "1" } },
      theme: { paper: "#f8f5eb" },
    });
    expect(problems).toEqual([
      "font.json: preview was ignored",
      "font.json: ghostInk was ignored",
      "font.json: some of weights was ignored",
      "font.json: some of guides was ignored",
      "font.json: some of theme was ignored",
    ]);
    expect(cleanFontJson([1, 2]).problems).toEqual(["font.json is not an object"]);
    expect(cleanFontJson({ ghostInk: "right" }).font).toEqual({ ghostInk: "right" });
  });

  it("keeps the view switches it knows, with the values they can have, and nothing else", () => {
    const good = { ghosts: "behind", other: "over", rulers: false, shape: false, built: true, guides: false, raw: true };
    expect(cleanFontJson({ view: good })).toEqual({ font: { view: good }, problems: [] });
    expect(cleanFontJson({ view: { other: "" } })).toEqual({ font: { view: { other: "" } }, problems: [] });
    expect(
      cleanFontJson({
        view: {
          ghosts: "sideways",
          other: 1,
          rulers: "off",
          shape: null,
          names: "<b>",
          marks: "yes",
          zoom: 9,
          __proto__: { built: true },
          guides: true,
        },
      }),
    ).toEqual({ font: { view: { guides: true } }, problems: ["font.json: some of view was ignored"] });
    expect(cleanFontJson({ view: "all of it" })).toEqual({ font: { view: {} }, problems: ["font.json: some of view was ignored"] });
  });
});

describe("what a glyph is measured against", () => {
  it("keeps a known set and single characters, and says it dropped the rest", () => {
    const good = { set: "kana", widest: "W", narrowest: "\u{20000}" };
    expect(cleanFontJson({ compare: good, view: { extremes: true, centres: true, names: true, marks: false } })).toEqual({
      font: { compare: good, view: { extremes: true, centres: true, names: true, marks: false } },
      problems: [],
    });
    const hostile = { set: "__proto__", widest: "WW", tallest: 7, shortest: "x".repeat(100000), onload: "run()" };
    expect(cleanFontJson({ compare: hostile })).toEqual({ font: { compare: {} }, problems: ["font.json: some of compare was ignored"] });
    expect(cleanFontJson({ compare: "all" }).font.compare).toEqual({});
  });

  it("goes with the font, in its folder", () => {
    writeSettings(font(), places, { compare: { set: "figures", widest: "4" }, view: { extremes: true } });
    expect(font().compare).toEqual({ set: "figures", widest: "4" });
    expect(font().view).toEqual({ extremes: true });
  });
});

describe("the list of fonts", () => {
  it("is empty when the file is missing, and skips entries with a bad id or no path", () => {
    expect(readList(places)).toEqual([]);
    writeFileSync(
      places.list,
      JSON.stringify({ fonts: [{ id: "ok", path: "~/x" }, { id: "Bad Id", path: "~/y" }, { id: "nopath" }, "text"] }),
    );
    expect(readList(places)).toEqual([{ id: "ok", path: "~/x" }]);
  });
});

describe("a font and where its work is kept", () => {
  it("reads the list's stand-in when the repository has no folder, and the folder's own font.json when it has", () => {
    const before = font();
    expect(before).toMatchObject({ id: "sample", name: "Sample", preview: "AB", references: "8", ghostInk: "left", problems: [] });
    expect(before.weights).toEqual({ Regular: join(root, "fonts", "Sample-Regular.ttf") });
    expect(storeOf(before, places)).toEqual({
      kind: "folder",
      dir: join(root, "moji-editor"),
      glyphs: join(root, "moji-editor", "glyphs"),
    });
    expect(existsSync(join(root, "moji-editor"))).toBe(false);

    mkdirSync(join(root, "moji-editor"));
    writeFileSync(
      join(root, "moji-editor", "font.json"),
      JSON.stringify({ name: "From The Folder", weights: { Regular: "fonts/Sample-Regular.ttf" } }),
    );
    expect(font()).toMatchObject({ name: "From The Folder", preview: "", references: "" });
  });

  it("finds the font files itself when nothing names them", () => {
    writeFileSync(join(root, "fonts", "Sample-Bold.otf"), fontBytes("Sample", "Bold"));
    writeFileSync(join(root, "fonts", "Sample-Light.otf"), "not a font, so not a weight");
    expect(resolveFont({ id: "sample", path: root }, places).weights).toEqual({ Bold: join(root, "fonts", "Sample-Bold.otf") });
    writeFileSync(join(root, "fonts", "Sample-Regular.ttf"), fontBytes("Sample", "Regular"));
    expect(resolveFont({ id: "sample", path: root }, places)).toMatchObject({
      name: "Sample",
      weights: { Bold: join(root, "fonts", "Sample-Bold.otf"), Regular: join(root, "fonts", "Sample-Regular.ttf") },
    });
  });

  it("drops hostile paths, says so, and never gives a script the right to run by the folder's word", () => {
    mkdirSync(join(root, "moji-editor"));
    writeFileSync(
      join(root, "moji-editor", "font.json"),
      JSON.stringify({
        weights: { Regular: "../../etc/hosts", Bold: "/etc/hosts", Light: "fonts/Sample-Regular.ttf" },
        centreLines: "../secrets.json",
        adapter: { script: "sources/build.py", exporter: "sources/export.py", python: "python3; rm -rf ~" },
        runAdapter: true,
      }),
    );
    const f = font();
    expect(f.weights).toEqual({ Light: join(root, "fonts", "Sample-Regular.ttf") });
    expect(f.adapter).toBeNull();
    expect(f.centreLines).toBeNull();
    expect(f.problems).toEqual([
      "weight Regular: the path must be inside the font's folder",
      "weight Bold: the path must be inside the font's folder",
      "adapter: the script, the exporter and the interpreter must be inside the font's folder",
    ]);

    writeFileSync(
      join(root, "moji-editor", "font.json"),
      JSON.stringify({ adapter: { script: "sources/build.py", python: ".venv/bin/python" } }),
    );
    expect(font().adapter).toMatchObject({ script: join(root, "sources", "build.py"), allowed: false });
    expect(font({ runAdapter: true }).adapter?.allowed).toBe(true);
    expect(font({ runAdapter: true, readOnly: true }).adapter?.allowed).toBe(false);
  });

  it("a font.json that is not JSON, or is too large, is a problem and not a crash", () => {
    mkdirSync(join(root, "moji-editor"));
    writeFileSync(join(root, "moji-editor", "font.json"), "{ not json");
    expect(font().problems[0]).toMatch(/^font\.json could not be read/);
    writeFileSync(join(root, "moji-editor", "font.json"), `{"name":"${"a".repeat(300_000)}"}`);
    expect(font().problems[0]).toMatch(/larger than 256000 bytes/);
  });

  it("uses the editor's edits folder of before until the font's folder is there, then the folder, with no restart", () => {
    mkdirSync(join(places.edits, "sample"), { recursive: true });
    writeFileSync(join(places.edits, "sample", "0041-Regular.json"), JSON.stringify(glyph("M0 0L1 1")));
    expect(storeOf(font(), places)).toMatchObject({ kind: "legacy", glyphs: join(places.edits, "sample") });
    writeGlyph(font(), places, "0042-Regular", glyph("M2 2L3 3"));
    expect(Object.keys(readGlyphs(font(), places)).sort()).toEqual(["0041-Regular", "0042-Regular"]);
    expect(existsSync(join(root, "moji-editor"))).toBe(false);

    mkdirSync(join(root, "moji-editor", "glyphs"), { recursive: true });
    const old = tree(places.edits);
    expect(storeOf(font(), places).kind).toBe("folder");
    expect(readGlyphs(font(), places)).toEqual({});
    writeGlyph(font(), places, "0043-Regular", glyph("M4 4L5 5"));
    writeGuides(font(), places, { guides: [{ id: "a", axis: "y", at: 10 }] });
    writeSettings(font(), places, { preview: "after" });
    removeGlyph(font(), places, "0041-Regular");
    expect(tree(places.edits)).toEqual(old);
    expect(tree(join(root, "moji-editor"))).toEqual(["font.json", "glyphs/0043-Regular.json", "guides.json"]);
  });

  it("an empty edits folder of before does not hold a font back from its own folder", () => {
    mkdirSync(join(places.edits, "sample"), { recursive: true });
    expect(storeOf(font(), places).kind).toBe("folder");
  });

  it("the first save into a new folder writes a font.json with paths relative to the repository", () => {
    const file = writeGlyph(font({ runAdapter: true }), places, "0041-Regular", glyph("M0 0L1 1"));
    expect(file).toBe(join(root, "moji-editor", "glyphs", "0041-Regular.json"));
    expect(readFileSync(file, "utf8")).toBe(`${JSON.stringify(glyph("M0 0L1 1"), null, 2)}\n`);
    const text = readFileSync(join(root, "moji-editor", "font.json"), "utf8");
    expect(JSON.parse(text)).toEqual({
      format: "moji-editor/font/1",
      name: "Sample",
      weights: { Regular: "fonts/Sample-Regular.ttf" },
      preview: "AB",
      references: "8",
    });
    expect(text).not.toContain(tmp);
    expect(tree(tmp).filter((n) => !n.startsWith("font/"))).toEqual([]);
  });

  it("refuses a glyph file with a name that could leave the folder, or a body that is not a glyph", () => {
    for (const key of ["../0041-Regular", "0041-Regular/../../x", "0041", "0041-Regular.json", "0041-Re gular", ""]) {
      expect(() => writeGlyph(font(), places, key, glyph("M0 0"))).toThrow("not a glyph file");
      expect(() => removeGlyph(font(), places, key)).toThrow("not a glyph file");
    }
    expect(() => writeGlyph(font(), places, "0041-Regular", [1])).toThrow("not a glyph file");
    expect(() => writeGlyph(font(), places, "0041-Regular", { strokes: [] })).toThrow("not a glyph file");
    expect(tree(tmp)).toEqual(["font/fonts/Sample-Regular.ttf"]);
  });
});

describe("a font's own exporter", () => {
  /** A repository whose exporter is run by node: it writes the folder it ran in, and what it was given, to the file it is named. */
  const withExporter = (exporter: string) => {
    mkdirSync(join(root, "sources"), { recursive: true });
    mkdirSync(join(root, "moji-editor"), { recursive: true });
    writeFileSync(join(root, "sources", "build.py"), "");
    const program =
      'require("node:fs").writeFileSync(process.argv[2], JSON.stringify({ cwd: process.cwd(), args: process.argv.slice(2) }));';
    writeFileSync(join(root, "sources", "export.cjs"), program);
    writeFileSync(join(tmp, "outside.cjs"), program);
    writeFileSync(
      join(root, "moji-editor", "font.json"),
      JSON.stringify({ adapter: { script: "sources/build.py", exporter, python: "node" } }),
    );
  };
  const out = () => join(places.data, "sample.skeleton.json");

  it.each([
    ["a parent step", "../outside.cjs"],
    ["an absolute path", "/bin/sh"],
    ["a link that leads out", "sources/link.cjs"],
  ])("is refused when it is outside the folder: %s", (_what, exporter) => {
    withExporter(exporter);
    symlinkSync(join(tmp, "outside.cjs"), join(root, "sources", "link.cjs"));
    const f = font({ runAdapter: true });
    expect(f.adapter).toBeNull();
    expect(f.problems).toContain("adapter: the script, the exporter and the interpreter must be inside the font's folder");
    expect(refreshSkeleton(f, places, true)).toBe("");
    expect(existsSync(out())).toBe(false);
  });

  it("is not run unless the list allows the font's script", () => {
    withExporter("sources/export.cjs");
    for (const more of [{}, { runAdapter: true, readOnly: true }])
      expect(refreshSkeleton(font(more), places, true)).toBe("not run: the font list does not allow this font's script");
    expect(existsSync(out())).toBe(false);
  });

  it("is run from the font's folder, with the file to write as its one argument", () => {
    withExporter("sources/export.cjs");
    const f = font({ runAdapter: true });
    expect(refreshSkeleton(f, places)).toBe("read again");
    const got = JSON.parse(readFileSync(out(), "utf8"));
    expect(got).toEqual({ cwd: realpathSync(root), args: [out()] });
    expect(fontJsonOf(f).adapter).toMatchObject({ script: "sources/build.py", exporter: "sources/export.cjs" });
  });
});

describe("a font that names a script and no exporter", () => {
  it("says plainly that it needs one, and runs nothing", () => {
    mkdirSync(join(root, "sources"), { recursive: true });
    mkdirSync(join(root, "moji-editor"), { recursive: true });
    writeFileSync(join(root, "sources", "build.py"), "raise SystemExit(1)");
    writeFileSync(join(root, "moji-editor", "font.json"), JSON.stringify({ adapter: { script: "sources/build.py", python: "node" } }));
    const f = font({ runAdapter: true });
    expect(f.problems).toEqual([
      "adapter: this font needs an exporter (adapter.exporter), a program of its own that writes its centre lines",
    ]);
    expect(refreshSkeleton(f, places, true)).toBe("not run: the font needs an exporter");
    expect(existsSync(join(places.data, "sample.skeleton.json"))).toBe(false);
  });
});

describe("how the font's Bold is built", () => {
  it("is kept when it is numbers in range, heaviest first, and what is not is said", () => {
    const bold = {
      fitTallerThan: 350,
      gains: [
        [0, 1.17],
        [138, 1.3],
      ],
    };
    expect(cleanFontJson({ bold })).toEqual({
      font: {
        bold: {
          fitTallerThan: 350,
          gains: [
            [138, 1.3],
            [0, 1.17],
          ],
        },
      },
      problems: [],
    });
    const hostile = { fitTallerThan: "350", gains: [[0, 1000], ["0", 1], [1, 1.2], null], run: "rm" };
    expect(cleanFontJson({ bold: hostile })).toEqual({
      font: { bold: { gains: [[1, 1.2]] } },
      problems: ["font.json: some of bold was ignored"],
    });
    expect(cleanFontJson({ bold: 7 }).font.bold).toEqual({});
  });
});

describe("a read-only font", () => {
  const readOnly = () => font({ readOnly: true });
  beforeEach(() => {
    mkdirSync(join(root, "moji-editor", "glyphs"), { recursive: true });
    writeFileSync(
      join(root, "moji-editor", "font.json"),
      JSON.stringify({ name: "Theirs", weights: { Regular: "fonts/Sample-Regular.ttf" }, preview: "theirs" }),
    );
    writeFileSync(join(root, "moji-editor", "glyphs", "0041-Regular.json"), JSON.stringify(glyph("M0 0L1 1")));
    writeFileSync(join(root, "moji-editor", "glyphs", "0042-Regular.json"), JSON.stringify(glyph("M2 2L3 3")));
    writeFileSync(
      join(root, "moji-editor", "guides.json"),
      JSON.stringify({ guides: [{ id: "theirs", axis: "y", at: 350, locked: true }] }),
    );
  });

  it("is read from its repository and written only to the editor's own copy, which lies over it", () => {
    const theirs = tree(root).map((n) => [n, readFileSync(join(root, n), "utf8")]);
    expect(storeOf(readOnly(), places)).toMatchObject({ kind: "overlay", dir: join(places.data, "overlay", "sample") });
    expect(Object.keys(readGlyphs(readOnly(), places))).toEqual(["0041-Regular", "0042-Regular"]);
    expect(readGuides(readOnly(), places)).toEqual([{ id: "theirs", axis: "y", at: 350, label: "", locked: true, glyph: null }]);

    writeGlyph(readOnly(), places, "0041-Regular", glyph("M9 9L8 8"));
    writeGlyph(readOnly(), places, "0043-Regular", glyph("M7 7L6 6"));
    removeGlyph(readOnly(), places, "0042-Regular");
    writeGuides(readOnly(), places, { guides: [{ id: "mine", axis: "x", at: 12.5 }] });
    writeSettings(readOnly(), places, { preview: "mine", references: "QR", ghostInk: "centre" });

    const got = readGlyphs(readOnly(), places) as Record<string, { strokes: { d: string }[] }>;
    expect(Object.keys(got).sort()).toEqual(["0041-Regular", "0043-Regular"]);
    expect(got["0041-Regular"]?.strokes[0]?.d).toBe("M9 9L8 8");
    expect(readGuides(readOnly(), places)).toEqual([{ id: "mine", axis: "x", at: 12.5, label: "", locked: false, glyph: null }]);
    expect(readOnly()).toMatchObject({ name: "Theirs", preview: "mine", references: "QR", ghostInk: "centre" });
    expect(tree(root).map((n) => [n, readFileSync(join(root, n), "utf8")])).toEqual(theirs);
    expect(tree(join(places.data, "overlay", "sample"))).toEqual([
      "font.json",
      "glyphs/0041-Regular.json",
      "glyphs/0042-Regular.json",
      "glyphs/0043-Regular.json",
      "guides.json",
    ]);

    removeGlyph(readOnly(), places, "0043-Regular");
    expect(Object.keys(readGlyphs(readOnly(), places))).toEqual(["0041-Regular"]);
    writeGlyph(readOnly(), places, "0042-Regular", glyph("M5 5"));
    expect(Object.keys(readGlyphs(readOnly(), places)).sort()).toEqual(["0041-Regular", "0042-Regular"]);
  });
});

describe("guides and versions through the folder", () => {
  it("restores the first file when the second rename or removal fails", async () => {
    const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
    const upper = "0041-Regular";
    const lower = "0061-Regular";
    const old = glyph("M0 0L10 10");
    const other = { key: lower, body: { ...old, codepoint: "0061" } };
    const f = font();
    const first = writeGlyph(f, places, upper, old, other);
    const second = join(storeOf(f, places).glyphs, `${lower}.json`);
    const filesOfPair = () => [first, second].map((path) => readFileSync(path, "utf8"));
    const before = filesOfPair();
    const next = glyph("M0 0L20 20");
    vi.mocked(renameSync)
      .mockImplementationOnce(fs.renameSync)
      .mockImplementationOnce(() => {
        expect(JSON.parse(readFileSync(first, "utf8"))).toEqual(next);
        throw new Error("second file blocked");
      });
    expect(() => writeGlyph(f, places, upper, next, { key: lower, body: { ...next, codepoint: "0061" } })).toThrow("second file blocked");
    expect(filesOfPair()).toEqual(before);
    vi.mocked(rmSync)
      .mockImplementationOnce(fs.rmSync)
      .mockImplementationOnce(() => {
        expect(existsSync(first)).toBe(false);
        throw new Error("second file blocked");
      });
    expect(() => removeGlyph(f, places, upper, lower)).toThrow("second file blocked");
    expect(filesOfPair()).toEqual(before);
  });

  it("a blocked second file leaves the first alone on save and on revert", () => {
    const upper = "0041-Regular";
    const lower = "0061-Regular";
    const old = glyph("M0 0L10 10");
    const next = glyph("M0 0L20 20");
    const other = { key: lower, body: { ...next, codepoint: "0061", char: "a" } };
    const file = writeGlyph(font(), places, upper, old);
    const blocked = join(storeOf(font(), places).glyphs, `${lower}.json`);
    mkdirSync(blocked);
    expect(() => writeGlyph(font(), places, upper, next, other)).toThrow("not a glyph file");
    expect(() => removeGlyph(font(), places, upper, lower)).toThrow("not a glyph file");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(old);
    expect(readdirSync(storeOf(font(), places).glyphs).sort()).toEqual([`${upper}.json`, `${lower}.json`]);
    rmSync(blocked, { recursive: true });
    writeGlyph(font(), places, upper, next, other);
    expect(readGlyphs(font(), places)).toEqual({ [upper]: next, [lower]: other.body });
    removeGlyph(font(), places, upper, lower);
    expect(readGlyphs(font(), places)).toEqual({});
  });

  it("guides come back as they went in, one per line, and bad ones are left out", () => {
    const guides = [
      { id: "g1", axis: "y", at: 300.5, label: "", locked: true, glyph: null },
      { id: "g2", axis: "x", at: -12, label: "stem", locked: false, glyph: "0041" },
    ];
    const kept = writeGuides(font(), places, {
      guides: [
        ...guides,
        { id: "bad id!", axis: "y", at: 1 },
        { id: "g3", axis: "z", at: 1 },
        { id: "g4", axis: "x", at: 1e9 },
        { id: "g5", axis: "x", at: 1, glyph: "../x" },
      ],
    });
    expect(kept).toEqual(guides);
    expect(readGuides(font(), places)).toEqual(guides);
    expect(readFileSync(join(root, "moji-editor", "guides.json"), "utf8")).toBe(
      `{\n  "format": "moji-editor/guides/1",\n  "guides": [\n    ${JSON.stringify(guides[0])},\n    ${JSON.stringify(guides[1])}\n  ]\n}\n`,
    );
    expect(cleanGuides("no")).toEqual([]);
    expect(cleanGuides({ guides: Array.from({ length: 600 }, (_, i) => ({ id: `g${i}`, axis: "x", at: i })) })).toHaveLength(500);
  });

  it("a glyph's versions and its confirmed one come back as they went in", () => {
    const file = {
      ...glyph("M0 0L10 10"),
      original: [{ d: "M0 0L9 9", width: 80 }],
      tags: [
        { name: "v1", at: "2026-01-01T00:00:00.000Z", strokes: [{ d: "M0 0L5 5", width: 80 }], sides: [10, 10], advance: null },
        { name: "v2", at: "2026-01-02T00:00:00.000Z", strokes: [{ d: "M0 0L6 6", width: 80 }], sides: [10, 12], advance: 500 },
      ],
      chosen: { name: "v2", at: "2026-01-03T00:00:00.000Z" },
    };
    writeGlyph(font(), places, "0041-Regular", file);
    expect(readGlyphs(font(), places)).toEqual({ "0041-Regular": file });
  });

  it("settings keep the rest of the folder's font.json as it was", () => {
    mkdirSync(join(root, "moji-editor"));
    const own = {
      format: "moji-editor/font/1",
      name: "Sample",
      weights: { Regular: "fonts/Sample-Regular.ttf" },
      preview: "old",
      somethingNew: [1, 2],
    };
    writeFileSync(join(root, "moji-editor", "font.json"), JSON.stringify(own));
    writeSettings(font(), places, {
      preview: "new",
      references: "8P",
      ghostInk: "right",
      view: { ghosts: "behind", rulers: false, zoom: 4 },
      name: "Not Taken",
      weights: { Regular: "/etc/hosts" },
    });
    expect(JSON.parse(readFileSync(join(root, "moji-editor", "font.json"), "utf8"))).toEqual({
      ...own,
      preview: "new",
      references: "8P",
      ghostInk: "right",
      view: { ghosts: "behind", rulers: false },
    });
    expect(font().view).toEqual({ ghosts: "behind", rulers: false });
  });
});

describe("JSON as the folder holds it", () => {
  it("puts each flat item of a list on its own line and keeps the order of keys", () => {
    expect(
      pretty({ b: 1, a: [1, 2], list: [{ y: 1, x: 2 }, { y: 3 }], deep: { in: { z: null } }, none: undefined, empty: {}, no: [] }),
    ).toBe(
      '{\n  "b": 1,\n  "a": [1,2],\n  "list": [\n    {"y":1,"x":2},\n    {"y":3}\n  ],\n  "deep": {\n    "in": {\n      "z": null\n    }\n  },\n  "empty": {},\n  "no": []\n}',
    );
    const value = { name: "x", guides: [{ y: 0, label: "a\nb" }], adapter: { script: "s", env: { A: "1" } } };
    expect(JSON.parse(pretty(value))).toEqual(value);
  });
});

describe("whose request it is", () => {
  const own = { host: "localhost:9376", origin: "http://localhost:9376", "sec-fetch-site": "same-origin" };
  it("lets the editor's own page read and write", () => {
    expect(ownRequest(own, 9376, true)).toBe(true);
    expect(ownRequest({ host: "127.0.0.1:9376", origin: "http://127.0.0.1:9376" }, 9376, true)).toBe(true);
    expect(ownRequest({ host: "localhost:9376" }, 9376, false)).toBe(true);
    expect(ownRequest({ host: "localhost:9376" }, 9376, true)).toBe(true);
  });

  it.each([
    ["another site's page", { ...own, origin: "https://example.com", "sec-fetch-site": "cross-site" }],
    ["another site with no fetch mark", { host: "localhost:9376", origin: "https://example.com" }],
    ["another local port", { ...own, origin: "http://localhost:3000", "sec-fetch-site": "same-site" }],
    ["a page that says only that it is cross-site", { host: "localhost:9376", "sec-fetch-site": "cross-site" }],
    ["an opaque origin", { host: "localhost:9376", origin: "null" }],
    ["https where the editor is http", { ...own, origin: "https://localhost:9376" }],
  ])("refuses a write from %s", (_what, headers) => {
    expect(ownRequest(headers, 9376, true)).toBe(false);
  });

  it("refuses any request that reaches the server under another name, a read too", () => {
    for (const host of ["evil.example:9376", "localhost:9375", "localhost", "localhost:9376.evil.example", undefined])
      expect(ownRequest({ host }, 9376, false)).toBe(false);
  });
});

describe("a home server's own names", () => {
  const nas = { host: "10.0.0.5:9376", origin: "http://10.0.0.5:9376", "sec-fetch-site": "same-origin" };
  it("answers under a name it was given, and under no other", () => {
    expect(ownRequest(nas, 9376, true)).toBe(false);
    expect(ownRequest(nas, 9376, true, ["10.0.0.5", "nas"])).toBe(true);
    expect(ownRequest({ host: "nas:9376" }, 9376, false, ["10.0.0.5", "nas"])).toBe(true);
    expect(ownRequest({ host: "evil.example:9376" }, 9376, false, ["10.0.0.5"])).toBe(false);
  });
  it("still refuses a write from another site's page", () => {
    expect(ownRequest({ ...nas, origin: "https://example.com", "sec-fetch-site": "cross-site" }, 9376, true, ["10.0.0.5"])).toBe(false);
  });
});

describe("centre lines carried by a folder", () => {
  const stroke = { d: "M0 0L10 700", weight: 80, gain: null, width: 80, trim: null, m: [1, 0, 0, -1, 0, 700] };
  const good = { char: "A", sides: [20, 20], advance: null, builtAdvance: 600, strokes: [stroke], derived: false, bounds: [0, 0, 1, 1] };
  it("keeps what the editor reads and nothing else, and leaves out what does not fit", () => {
    const got = cleanCentreLines({
      source: "sources/build.py",
      capHeight: 700,
      run: "rm -rf ~",
      weights: {
        Regular: {
          glyphs: {
            uni0041: { ...good, script: "x" },
            uni0042: { ...good, strokes: [{ ...stroke, d: 5 }] },
            uni0043: { ...good, sides: [1, "2"] },
            "../uni0044": good,
            uni0045: { ...good, strokes: [{ ...stroke, m: [1, 2, 3] }] },
            space: { ...good, char: " ", strokes: [], fitY: [0.9, 70], shift: 3 },
          },
          cmap: { "0041": "uni0041", "0042": "uni0042", "0020": "space", zz: "uni0041" },
        },
        "bad/weight": { glyphs: {} },
      },
    });
    expect(got).toEqual({
      capHeight: 700,
      source: "sources/build.py",
      weights: {
        Regular: {
          glyphs: {
            uni0041: { char: "A", sides: [20, 20], advance: null, builtAdvance: 600, strokes: [stroke], derived: false },
            space: { char: " ", sides: [20, 20], advance: null, builtAdvance: 600, strokes: [], derived: false, shift: 3, fitY: [0.9, 70] },
          },
          cmap: { "0041": "uni0041", "0020": "space" },
        },
      },
    });
    expect(cleanCentreLines({ glyphs: {} })).toBeNull();
    expect(cleanCentreLines("text")).toBeNull();
  });

  it("are found in the folder by their usual name, or by the name font.json gives", () => {
    mkdirSync(join(root, "moji-editor"));
    expect(font().centreLines).toBeNull();
    writeFileSync(join(root, "moji-editor", "centre-lines.json"), "{}");
    expect(font().centreLines).toBe(join(root, "moji-editor", "centre-lines.json"));
    writeFileSync(join(root, "moji-editor", "font.json"), JSON.stringify({ centreLines: "sources/lines.json" }));
    expect(font().centreLines).toBeNull();
  });
});

describe("moving a font's work into its repository", () => {
  const old = () => join(places.edits, "sample");
  const bytes = (dir: string) => tree(dir).map((n) => [n, readFileSync(join(dir, n)).toString("base64")]);
  beforeEach(() => {
    mkdirSync(old(), { recursive: true });
    writeFileSync(join(old(), "0041-Regular.json"), `${JSON.stringify(glyph("M0 0L1 1"), null, 2)}\n`);
    writeFileSync(join(old(), "0042-Regular.json"), '{"format":"fude-glyphs/1",  "odd":  "spacing kept"}');
    writeFileSync(join(old(), "notes.txt"), "not ours");
    writeGuides(font(), places, { guides: [{ id: "g1", axis: "y", at: 300 }] });
    writeSettings(font(), places, { preview: "typed since", ghostInk: "centre" });
  });

  it("a dry run says what it would do and changes nothing", async () => {
    const before = bytes(tmp);
    const said = await moveToFolder(font(), places, false);
    expect(said[0]).toMatch(/^Would make .*moji-editor: font\.json \(\d+ bytes\), 2 glyph files, guides\.json, copied from /);
    expect(said.at(-1)).toBe("Dry run: nothing was written. Add --write to do it.");
    expect(bytes(tmp)).toEqual(before);
  });

  it("a real run copies every file byte for byte, leaves the old place alone, and the editor uses the folder at once", async () => {
    const before = bytes(old());
    await moveToFolder(font(), places, true, false, 0);
    expect(bytes(old())).toEqual(before);
    const folder = join(root, "moji-editor");
    expect(tree(folder)).toEqual(["font.json", "glyphs/0041-Regular.json", "glyphs/0042-Regular.json", "guides.json"]);
    for (const name of ["0041-Regular.json", "0042-Regular.json"])
      expect(readFileSync(join(folder, "glyphs", name)).equals(readFileSync(join(old(), name)))).toBe(true);
    expect(readFileSync(join(folder, "guides.json")).equals(readFileSync(join(old(), "guides.json")))).toBe(true);
    expect(JSON.parse(readFileSync(join(folder, "font.json"), "utf8"))).toEqual({
      format: "moji-editor/font/1",
      name: "Sample",
      weights: { Regular: "fonts/Sample-Regular.ttf" },
      preview: "typed since",
      references: "8",
      ghostInk: "centre",
    });
    expect(tree(root).some((n) => n.includes("moving"))).toBe(false);
    expect(storeOf(font(), places).kind).toBe("folder");
    expect(font()).toMatchObject({ preview: "typed since", ghostInk: "centre" });
    writeGlyph(font(), places, "0041-Regular", glyph("M9 9"));
    expect(bytes(old())).toEqual(before);
  });

  it("run a second time it writes nothing and says how the two places compare", async () => {
    await moveToFolder(font(), places, true, false, 0);
    writeGlyph(font(), places, "0041-Regular", glyph("M9 9"));
    removeGlyph(font(), places, "0042-Regular");
    const before = bytes(tmp);
    for (const write of [false, true]) {
      const said = await moveToFolder(font(), places, write, false, 0);
      expect(said[0]).toMatch(/is already there, so nothing is written\. 1 of 3 files are the same in both places\.$/);
      expect(said.slice(1).sort()).toEqual([
        "differs (the font's folder is the one in use, and is kept): 0041-Regular.json",
        "only in the old place (not copied; a reverted glyph has no file): 0042-Regular.json",
      ]);
    }
    expect(bytes(tmp)).toEqual(before);
  });

  it("what is saved, added or removed in the old place while the move runs is carried over", async () => {
    const moving = moveToFolder(font(), places, true, false, 60);
    writeFileSync(join(old(), "0041-Regular.json"), JSON.stringify(glyph("M7 7")));
    writeFileSync(join(old(), "0043-Regular.json"), JSON.stringify(glyph("M3 3")));
    rmSync(join(old(), "0042-Regular.json"));
    const said = await moving;
    const folder = join(root, "moji-editor", "glyphs");
    expect(tree(folder)).toEqual(["0041-Regular.json", "0043-Regular.json"]);
    expect(readFileSync(join(folder, "0041-Regular.json"), "utf8")).toBe(JSON.stringify(glyph("M7 7")));
    expect(said.filter((l) => /while the move ran/.test(l)).sort()).toEqual([
      "removed in the old place while the move ran, removed too: 0042-Regular.json",
      "saved in the old place while the move ran, copied too: 0041-Regular.json",
      "saved in the old place while the move ran, copied too: 0043-Regular.json",
    ]);
  });

  it("a file saved in both places while the move runs keeps the folder's and is named", async () => {
    const moving = moveToFolder(font(), places, true, false, 60);
    writeFileSync(join(old(), "0041-Regular.json"), "late in the old place");
    writeGlyph(font(), places, "0041-Regular", glyph("M5 5"));
    const said = await moving;
    expect(JSON.parse(readFileSync(join(root, "moji-editor", "glyphs", "0041-Regular.json"), "utf8"))).toEqual(glyph("M5 5"));
    expect(said.some((l) => l.startsWith("saved in both places while the move ran; the font's folder is kept"))).toBe(true);
  });

  it("does nothing for a read-only font", async () => {
    const before = bytes(tmp);
    expect(await moveToFolder(font({ readOnly: true }), places, true, false, 0)).toEqual([
      "Sample is read-only in the font list: nothing is moved.",
    ]);
    expect(bytes(tmp)).toEqual(before);
  });
});

describe("locked references in a font's view", () => {
  it("keeps good ones and refuses a list with anything else in it", () => {
    const good = { "0038": [900, -40] };
    expect(cleanFontJson({ view: { locks: good } }).font.view).toEqual({ locks: good });
    for (const locks of [
      { "../x": [0, 0] },
      { "0038": [0] },
      { "0038": ["1", 2] },
      { "0038": [1e9, 0] },
      Object.fromEntries(Array.from({ length: 41 }, (_, i) => [(0x4e00 + i).toString(16).toUpperCase(), [0, 0]])),
    ]) {
      const { font, problems } = cleanFontJson({ view: { locks } });
      expect(font.view?.locks).toBeUndefined();
      expect(problems.join()).toContain("view");
    }
  });
});

describe("comparison sheets", () => {
  const png = Buffer.from("89504e470d0a1a0a00", "hex").toString("base64");
  const day = new Date(2026, 0, 5);

  it("are kept by date and name in the font's folder, never over one that is there", () => {
    const first = writeSheet(font(), places, { name: "drafts 見本", png }, day);
    expect(first).toBe(join(root, "moji-editor", "sheets", "2026-01-05-drafts 見本.png"));
    writeFileSync(first, "kept");
    expect(writeSheet(font(), places, { name: "drafts 見本", png }, day)).toMatch(/2026-01-05-drafts 見本-2\.png$/);
    expect(readFileSync(first, "utf8")).toBe("kept");
  });

  it("go to the editor's own copy for a read-only font", () => {
    const file = writeSheet(font({ readOnly: true }), places, { name: "a", png }, day);
    expect(file).toBe(join(places.data, "overlay", "sample", "sheets", "2026-01-05-a.png"));
    expect(existsSync(join(root, "moji-editor"))).toBe(false);
  });

  it("refuse a name that is a path, a file that is not a PNG, and a sheets folder that is a link", () => {
    for (const name of ["../x", "a/b", ".hidden", "", "a".repeat(61)])
      expect(() => writeSheet(font(), places, { name, png }), name).toThrow("name");
    expect(() => writeSheet(font(), places, { name: "a", png: Buffer.from("<svg/>").toString("base64") })).toThrow("PNG");
    expect(existsSync(join(root, "moji-editor"))).toBe(false);
    mkdirSync(join(root, "moji-editor"));
    mkdirSync(join(tmp, "elsewhere"));
    symlinkSync(join(tmp, "elsewhere"), join(root, "moji-editor", "sheets"));
    expect(() => writeSheet(font(), places, { name: "a", png })).toThrow("link");
    expect(tree(join(tmp, "elsewhere"))).toEqual([]);
  });
});

describe("a saved file", () => {
  it("takes the place of a link rather than being written through it, and leaves no part behind", () => {
    mkdirSync(join(root, "moji-editor", "glyphs"), { recursive: true });
    const outside = join(tmp, "outside.json");
    writeFileSync(outside, "kept");
    symlinkSync(outside, join(root, "moji-editor", "glyphs", "0041-Regular.json"));
    writeGlyph(font(), places, "0041-Regular", glyph("M1 1L2 2"));
    expect(readFileSync(outside, "utf8")).toBe("kept");
    expect(tree(join(root, "moji-editor", "glyphs"))).toEqual(["0041-Regular.json"]);
  });
});
