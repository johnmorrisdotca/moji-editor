import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import opentype from "opentype.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { placesFromEnv } from "../server/fonts.ts";
import {
  addFolders,
  findFontFiles,
  fontFolder,
  fontHeader,
  freeId,
  lookIn,
  type Places,
  readListFile,
  rememberLookIn,
  removeEntry,
  resolveFont,
  writeGlyph,
  writeListFile,
} from "../server/store.ts";

let tmp = "";
let parent = "";
let places: Places;

/** A made-up font file: one square, with the names and heights given. */
function fontBytes(family: string, style: string, heights = { ascender: 800, descender: -200 }): Buffer {
  const path = new opentype.Path();
  path.moveTo(50, 0);
  path.lineTo(50, 700);
  path.lineTo(550, 700);
  path.lineTo(550, 0);
  path.close();
  const font = new opentype.Font({
    familyName: family,
    styleName: style,
    unitsPerEm: 1000,
    ...heights,
    glyphs: [
      new opentype.Glyph({ name: ".notdef", advanceWidth: 500, path: new opentype.Path() }),
      new opentype.Glyph({ name: "A", unicode: 65, advanceWidth: 600, path }),
      new opentype.Glyph({ name: "x", unicode: 120, advanceWidth: 600, path }),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}

function repo(name: string, files: Record<string, Buffer | string>) {
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(parent, name, rel, ".."), { recursive: true });
    writeFileSync(join(parent, name, rel), body);
  }
  return join(parent, name);
}

/** Every file and folder under a folder with its size, to show that looking changed nothing. */
const snapshot = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((e) => `${join(e.parentPath, e.name)}:${e.isFile() ? readFileSync(join(e.parentPath, e.name)).length : "dir"}`)
    .sort();

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "moji-list-"));
  parent = join(tmp, "repos");
  mkdirSync(parent, { recursive: true });
  places = { list: join(tmp, "settings", "fonts.json"), data: join(tmp, "data"), edits: join(tmp, "edits") };
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("what a font file says of itself", () => {
  it("reads the family, the style and the heights from the header, as a full reading of the file gives them", () => {
    const file = join(
      repo("one", { "One-Bold.otf": fontBytes("One Family", "Bold Italic", { ascender: 910, descender: -230 }) }),
      "One-Bold.otf",
    );
    const bytes = readFileSync(file);
    const full = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const cap: number = full.tables.os2.sCapHeight || 700;
    const xHeight: number = full.tables.os2.sxHeight;
    const header = fontHeader(file);
    expect(header?.family).toBe("One Family");
    expect(header?.style).toBe("Bold Italic");
    expect(header?.guides).toEqual([
      { y: cap - 910, label: "ascender" },
      { y: 0, label: "cap height" },
      ...(xHeight ? [{ y: cap - xHeight, label: "x-height" }] : []),
      { y: cap, label: "baseline" },
      { y: cap + 230, label: "descender" },
    ]);
  });

  it.each([
    ["text with a font's name", "not a font at all"],
    ["an empty file", ""],
    [
      "a header that promises tables far past the end",
      Buffer.from([
        0, 1, 0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0, 0x6e, 0x61, 0x6d, 0x65, 0, 0, 0, 0, 0x7f, 0xff, 0xff, 0xff, 0x7f, 0xff, 0xff, 0xff,
      ]),
    ],
  ])("gives nothing for %s, and does not throw", (_what, body) => {
    const file = join(repo("bad", { "Bad-Regular.ttf": body }), "Bad-Regular.ttf");
    expect(fontHeader(file)).toBeNull();
  });

  it("names each weight by the file's own style, and by the file name when the file cannot be read", () => {
    const root = repo("mixed", {
      "fonts/Mixed-Regular.otf": fontBytes("Mixed", "Regular"),
      "fonts/Mixed-Bd.otf": fontBytes("Mixed", "Bold"),
      "dist/Mixed-Thin.ttf": "unreadable",
      "deeper/than/looked/Mixed-Black.otf": fontBytes("Mixed", "Black"),
    });
    const found = findFontFiles(root);
    expect(found.family).toBe("Mixed");
    expect(found.weights).toEqual({ Bold: "fonts/Mixed-Bd.otf", Regular: "fonts/Mixed-Regular.otf", Thin: "dist/Mixed-Thin.ttf" });
    expect(found.guides.map((g) => g.label)).toContain("baseline");
  });
});

describe("looking in a folder for font repositories", () => {
  it("finds the repositories directly inside, says what each holds, and passes over everything it should", () => {
    repo("with-fonts", {
      "fonts/WithFonts-Regular.otf": fontBytes("With Fonts", "Regular"),
      "fonts/WithFonts-Bold.otf": fontBytes("With Fonts", "Bold"),
    });
    repo("with-work", {
      "build/WithWork-Regular.otf": fontBytes("Ignored Name", "Regular"),
      "moji-editor/font.json": JSON.stringify({ name: "With Work", weights: { Regular: "build/WithWork-Regular.otf" } }),
    });
    repo("described-only", { "moji-editor/font.json": JSON.stringify({ name: "Described Only", weights: { Regular: "fonts/Gone.otf" } }) });
    repo("not-a-font", { "README.md": "nothing here", "src/index.ts": "" });
    repo("too-deep", { "packages/inner/fonts/Deep-Regular.otf": fontBytes("Deep", "Regular") });
    repo(".hidden", { "fonts/Hidden-Regular.otf": fontBytes("Hidden", "Regular") });
    repo("node_modules", { "Pkg-Regular.otf": fontBytes("Pkg", "Regular") });
    repo("worktrees", { "Tree-Regular.otf": fontBytes("Tree", "Regular") });
    repo("backups", { "Old-Regular.otf": fontBytes("Old", "Regular") });
    repo("a-worktree", { ".git": "gitdir: /somewhere/else", "fonts/Linked-Regular.otf": fontBytes("Linked Tree", "Regular") });
    const outside = join(tmp, "outside");
    mkdirSync(join(outside, "fonts"), { recursive: true });
    writeFileSync(join(outside, "fonts", "Outside-Regular.otf"), fontBytes("Outside", "Regular"));
    symlinkSync(outside, join(parent, "link-out"));
    symlinkSync(join(parent, "with-fonts"), join(parent, "link-in"));
    symlinkSync(join(outside, "fonts", "Outside-Regular.otf"), join(parent, "with-fonts", "fonts", "Sneaked-Black.otf"));
    writeListFile(places, { fonts: [{ id: "with-fonts", path: join(parent, "with-fonts") }] });
    const before = snapshot(tmp);

    const got = lookIn(parent, places);
    expect(got.said).toBe("");
    expect(got.folder).toBe(parent);
    expect(got.found.map((f) => [f.name, f.weights, f.hasFolder, f.listed])).toEqual([
      ["Described Only", [], true, null],
      ["With Fonts", ["Bold", "Regular"], false, "with-fonts"],
      ["With Work", ["Regular"], true, null],
    ]);
    expect(got.found.map((f) => f.path)).toEqual(["described-only", "with-fonts", "with-work"].map((n) => join(parent, n)));
    expect(snapshot(tmp)).toEqual(before);
  });

  it("looks at the folder itself too, so pointing at one font's repository finds it", () => {
    const root = repo("alone", {
      "fonts/Alone-Regular.ttf": fontBytes("Alone", "Regular"),
      "dist/Alone-Bold.ttf": fontBytes("Alone", "Bold"),
      "specimen/Other-Regular.ttf": fontBytes("Other", "Regular"),
    });
    expect(lookIn(root, places).found.map((f) => [f.name, f.path])).toEqual([
      ["Alone", root],
      ["Other", join(root, "specimen")],
    ]);
    expect(lookIn(parent, places).found.map((f) => f.name)).toEqual(["Alone"]);
  });

  it("stops at its limits and says so in plain words", () => {
    for (let i = 0; i < 6; i++) repo(`font-${i}`, { "F-Regular.otf": fontBytes(`Font ${i}`, "Regular") });
    const folders = lookIn(parent, places, { folders: 3, found: 200, ms: 3000 });
    expect(folders.looked).toBe(3);
    expect(folders.found.length).toBe(2);
    expect(folders.said).toBe(
      "Stopped after 3 of 7 folders (the limits are 3 folders, 200 fonts and 3 seconds). Look in a smaller folder, or add the font's own folder.",
    );
    expect(lookIn(parent, places, { folders: 2000, found: 4, ms: 3000 }).found.length).toBe(4);
    expect(lookIn(parent, places, { folders: 2000, found: 200, ms: -1 }).said).toContain("Stopped after 0 of 7 folders");
  });

  it.each([
    ["nothing typed", "   ", "Type the folder to look in."],
    ["a folder that is not there", "/no/such/folder/anywhere", "/no/such/folder/anywhere is not a folder."],
    ["something that is not text", { path: "x" }, "Type the folder to look in."],
  ])("says so for %s", (_what, typed, said) => {
    expect(lookIn(typed, places)).toMatchObject({ found: [], looked: 0, said });
  });

  it("reads ~ as the home folder without reading the home folder's contents into the answer", () => {
    expect(lookIn("~/no-such-folder-for-moji-tests", places).said).toBe("~/no-such-folder-for-moji-tests is not a folder.");
  });
});

describe("the list of fonts on this computer", () => {
  it("is made, folder and all, when the first font is added, and keeps the folder that was looked in", () => {
    const a = repo("alpha", { "fonts/Alpha-Regular.otf": fontBytes("Alpha", "Regular") });
    const b = repo("Beta Font!", { "moji-editor/font.json": JSON.stringify({ name: "Beta" }) });
    expect(existsSync(places.list)).toBe(false);
    expect(readListFile(places)).toEqual({ fonts: [] });
    const got = addFolders(places, [a, b, a, join(parent, "missing"), 7, ""]);
    expect(got.added).toEqual(["alpha", "beta-font"]);
    expect(got.said).toEqual([
      `${a} is already in the list`,
      `${join(parent, "missing")}: no font files and no moji-editor/font.json were found there`,
    ]);
    rememberLookIn(places, parent);
    expect(JSON.parse(readFileSync(places.list, "utf8"))).toEqual({
      lookIn: parent,
      fonts: [
        { id: "alpha", path: a },
        { id: "beta-font", path: b },
      ],
    });
    expect(readdirSync(join(tmp, "settings"))).toEqual(["fonts.json"]);
  });

  it("keeps everything else in an entry when another font is added or taken out", () => {
    const a = repo("alpha", { "fonts/Alpha-Regular.otf": fontBytes("Alpha", "Regular") });
    const b = repo("beta", { "fonts/Beta-Regular.otf": fontBytes("Beta", "Regular") });
    const mine = { id: "mine", path: a, runAdapter: true, font: { name: "Mine" } };
    writeListFile(places, { lookIn: parent, fonts: [mine] });
    expect(addFolders(places, [b]).added).toEqual(["beta"]);
    expect(readListFile(places)).toEqual({ lookIn: parent, fonts: [mine, { id: "beta", path: b }] });
    const before = snapshot(parent);
    expect(removeEntry(places, "beta")).toBe(true);
    expect(removeEntry(places, "beta")).toBe(false);
    expect(readListFile(places)).toEqual({ lookIn: parent, fonts: [mine] });
    expect(snapshot(parent)).toEqual(before);
  });

  it("gives each font a name for the list that is not taken", () => {
    expect(freeId("My Font.git", [])).toBe("my-font");
    expect(freeId("asanova", ["asanova", "asanova-2"])).toBe("asanova-3");
    expect(freeId("日本語", [])).toBe("font");
    expect(freeId("../../etc", [])).toBe("etc");
  });

  it("writes ~ for the home folder in the list, so the list reads the same for the person who owns it", () => {
    const here = join(homedir(), ".moji-editor-test-that-is-never-made");
    expect(fontFolder(here, places)).toBeNull();
    expect(lookIn(here, places).folder).toBe("~/.moji-editor-test-that-is-never-made");
  });

  it("is kept in the person's settings folder when nothing says otherwise and no list sits beside the editor", () => {
    const editor = join(tmp, "editor");
    mkdirSync(editor);
    expect(placesFromEnv({ XDG_CONFIG_HOME: join(tmp, "config") }, editor).list).toBe(join(tmp, "config", "moji-editor", "fonts.json"));
    expect(placesFromEnv({}, editor).list).toBe(join(homedir(), ".config", "moji-editor", "fonts.json"));
    writeFileSync(join(editor, "fonts.local.json"), '{"fonts":[]}');
    expect(placesFromEnv({ XDG_CONFIG_HOME: join(tmp, "config") }, editor).list).toBe(join(editor, "fonts.local.json"));
    expect(placesFromEnv({ MOJI_FONTS_LIST: join(tmp, "named.json") }, editor).list).toBe(join(tmp, "named.json"));
    expect(placesFromEnv({ MOJI_FONTS_LIST: "~/named.json" }, editor).list).toBe(join(homedir(), "named.json"));
  });
});

describe("a font added with no font.json of its own", () => {
  it("is described from its files, and the description is written with the first thing saved", () => {
    const root = repo("plain", {
      "fonts/Plain-Regular.otf": fontBytes("Plain Sans", "Regular"),
      "fonts/Plain-Bold.otf": fontBytes("Plain Sans", "Bold"),
    });
    expect(addFolders(places, [root]).added).toEqual(["plain"]);
    const font = resolveFont(readListFile(places).fonts[0] as never, places);
    expect(font.name).toBe("Plain Sans");
    expect(Object.keys(font.weights)).toEqual(["Bold", "Regular"]);
    expect(font.guides?.map((g) => g.label)).toEqual(expect.arrayContaining(["ascender", "cap height", "baseline", "descender"]));
    expect(existsSync(join(root, "moji-editor"))).toBe(false);
    writeGlyph(font, places, "0041-Regular", { format: "moji-editor/1", codepoint: "0041", weight: "Regular", strokes: [] });
    expect(JSON.parse(readFileSync(join(root, "moji-editor", "font.json"), "utf8"))).toEqual({
      format: "moji-editor/font/1",
      name: "Plain Sans",
      weights: { Bold: "fonts/Plain-Bold.otf", Regular: "fonts/Plain-Regular.otf" },
      guides: font.guides,
      preview: "",
      references: "",
    });
    expect(resolveFont(readListFile(places).fonts[0] as never, places)).toMatchObject({ name: "Plain Sans", guides: font.guides });
  });

  it("never runs a script and is never written to when it came from a git address, whatever its line in the list says", () => {
    const root = repo("cloned", {
      "fonts/Cloned-Regular.otf": fontBytes("Cloned", "Regular"),
      "moji-editor/font.json": JSON.stringify({ name: "Cloned", adapter: { script: "build.py" } }),
      "build.py": "raise SystemExit('never run')",
    });
    const byAddress = resolveFont({ id: "cloned", path: root, git: "https://example.com/x.git", runAdapter: true }, places);
    expect(byAddress.readOnly).toBe(true);
    expect(byAddress.adapter?.allowed).toBe(false);
    expect(byAddress.git).toBe("https://example.com/x.git");
    const inClones = join(places.data, "clones", "kept");
    mkdirSync(join(inClones, "moji-editor"), { recursive: true });
    writeFileSync(join(inClones, "moji-editor", "font.json"), JSON.stringify({ name: "Kept", adapter: { script: "build.py" } }));
    writeFileSync(join(inClones, "build.py"), "");
    const byPlace = resolveFont({ id: "kept", path: inClones, runAdapter: true }, places);
    expect(byPlace.readOnly).toBe(true);
    expect(byPlace.adapter?.allowed).toBe(false);
    const byHand = resolveFont({ id: "cloned", path: root, runAdapter: true }, places);
    expect(byHand.readOnly).toBe(false);
    expect(byHand.adapter?.allowed).toBe(true);
  });
});
