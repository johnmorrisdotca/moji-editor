import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLONE_LIMITS, cleanAddress, cloneFont } from "../server/clone.ts";
import { type Places, readGlyphs, readListFile, resolveFont, writeGlyph } from "../server/store.ts";
import { fontBytes } from "./made-up-font.ts";

let tmp = "";
let places: Places;
const home = process.env.HOME;

/** Git for the test's own repositories, with nothing of this computer's git set-up. */
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "protocol.file.allow=always", ...args], {
    cwd,
    env: { PATH: process.env.PATH ?? "", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" },
    stdio: "pipe",
  }).toString();

/** A made-up repository under the test's own folder, with one commit. */
function source(name: string, files: Record<string, Buffer | string>, more: (dir: string) => void = () => {}) {
  const dir = join(tmp, "sources", name);
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), body);
  }
  git(dir, "init", "-q", "-b", "main");
  more(dir);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "a made-up font");
  return `file://${dir}`;
}

const snapshot = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => `${join(e.parentPath, e.name)}:${readFileSync(join(e.parentPath, e.name)).length}`)
    .sort();

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "moji-clone-"));
  places = { list: join(tmp, "fonts.json"), data: join(tmp, "data"), edits: join(tmp, "edits") };
});
afterEach(() => {
  process.env.HOME = home;
  rmSync(tmp, { recursive: true, force: true });
});

describe("a git address", () => {
  it.each([
    ["https://github.com/someone/their-font", "https://github.com/someone/their-font"],
    ["  https://example.org/a/b.git  ", "https://example.org/a/b.git"],
  ])("is taken when it is plain https: %s", (typed, url) => {
    expect(cleanAddress(typed)).toEqual({ url });
  });

  it.each([
    ["a file address", "file:///tmp/repo"],
    ["a folder's path", "/tmp/repo"],
    ["a path going up", "../repo"],
    ["http", "http://example.org/a/b.git"],
    ["ssh", "ssh://git@example.org/a/b.git"],
    ["the git@ form", "git@github.com:someone/their-font.git"],
    ["the git protocol", "git://example.org/a/b.git"],
    ["a helper that runs a command", "ext::sh -c touch% /tmp/moji-pwned"],
    ["an option for git", "--upload-pack=touch /tmp/moji-pwned"],
    ["an option after a space", "https://example.org/a.git --upload-pack=x"],
    ["a short option", "-u"],
    ["a name and password", "https://name:secret@example.org/a/b.git"],
    ["a line break", "https://example.org/a\n--upload-pack=x"],
    ["a backslash", "https://example.org\\a"],
    ["no repository", "https://example.org"],
    ["nothing", "   "],
    ["something that is not text", ["https://example.org/a/b.git"]],
    ["far too long", `https://example.org/${"a".repeat(600)}`],
  ])("is refused when it is %s", async (_what, typed) => {
    expect("said" in cleanAddress(typed)).toBe(true);
    const got = await cloneFont(typed, places, CLONE_LIMITS, false);
    expect("said" in got).toBe(true);
    expect(existsSync(places.data)).toBe(false);
    expect(existsSync(places.list)).toBe(false);
    expect(existsSync("/tmp/moji-pwned")).toBe(false);
  });

  it("lets a file address through only for the tests", () => {
    expect(cleanAddress("file:///tmp/repo", true)).toEqual({ url: "file:///tmp/repo" });
    expect(cleanAddress("/tmp/repo", true)).toHaveProperty("said");
    expect(cleanAddress("--upload-pack=x", true)).toHaveProperty("said");
  });
});

describe("copying a font's repository from a git address", () => {
  it("copies the newest state only, lists it as a font that is only read, and never writes to the copy", async () => {
    const url = source("Their-Font", {
      "fonts/Theirs-Regular.otf": fontBytes("Theirs", "Regular"),
      "moji-editor/font.json": JSON.stringify({ name: "Theirs", adapter: { script: "build.py" } }),
      "build.py": "open('/tmp/moji-pwned', 'w')",
    });
    git(join(tmp, "sources", "Their-Font"), "commit", "-q", "--allow-empty", "-m", "a second commit");
    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({ added: "their-font" });
    const dir = join(places.data, "clones", "their-font");
    expect(readListFile(places).fonts).toEqual([{ id: "their-font", path: dir, git: url }]);
    expect(git(dir, "rev-list", "--count", "HEAD").trim()).toBe("1");
    expect(existsSync(join(dir, ".git", "hooks"))).toBe(false);

    const font = resolveFont(readListFile(places).fonts[0] as never, places);
    expect(font).toMatchObject({ name: "Theirs", readOnly: true, git: url });
    expect(font.adapter?.allowed).toBe(false);
    const before = snapshot(dir);
    const kept = writeGlyph(font, places, "0041-Regular", { format: "moji-editor/1", codepoint: "0041", weight: "Regular", strokes: [] });
    expect(kept).toBe(join(places.data, "overlay", "their-font", "glyphs", "0041-Regular.json"));
    expect(Object.keys(readGlyphs(font, places))).toEqual(["0041-Regular"]);
    expect(snapshot(dir)).toEqual(before);
    expect(existsSync("/tmp/moji-pwned")).toBe(false);

    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({ said: "That repository is already in the list, as their-font." });
  });

  it("runs no hook and uses no template, whatever this computer's git set-up says", async () => {
    const mark = join(tmp, "a-hook-ran");
    const hook = `#!/bin/sh\necho ran >> "${mark}"\n`;
    for (const dir of [join(tmp, "hooks"), join(tmp, "template", "hooks")]) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "post-checkout"), hook);
      chmodSync(join(dir, "post-checkout"), 0o755);
    }
    mkdirSync(join(tmp, "home"));
    writeFileSync(
      join(tmp, "home", ".gitconfig"),
      `[core]\n\thooksPath = ${join(tmp, "hooks")}\n[init]\n\ttemplateDir = ${join(tmp, "template")}\n`,
    );
    const url = source("hooked", { "Hooked-Regular.otf": fontBytes("Hooked", "Regular") });

    execFileSync("git", ["-c", "protocol.file.allow=always", "clone", "-q", url, join(tmp, "plain-clone")], {
      env: { PATH: process.env.PATH ?? "", HOME: join(tmp, "home"), GIT_CONFIG_NOSYSTEM: "1" },
      stdio: "pipe",
    });
    expect(existsSync(mark)).toBe(true);
    rmSync(mark);

    process.env.HOME = join(tmp, "home");
    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({ added: "hooked" });
    expect(existsSync(mark)).toBe(false);
  });

  it("fetches no submodule and makes no link", async () => {
    const inner = source("inner", { "Inner-Regular.otf": fontBytes("Inner", "Regular") });
    const url = source("outer", { "fonts/Outer-Regular.otf": fontBytes("Outer", "Regular") }, (dir) => {
      git(dir, "submodule", "add", "-q", inner, "sub");
      symlinkSync("/etc/hosts", join(dir, "fonts", "Linked-Bold.otf"));
      symlinkSync("/etc", join(dir, "dist"));
    });
    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({ added: "outer" });
    const dir = join(places.data, "clones", "outer");
    expect(readdirSync(join(dir, "sub"))).toEqual([]);
    expect(lstatSync(join(dir, "fonts", "Linked-Bold.otf")).isSymbolicLink()).toBe(false);
    expect(lstatSync(join(dir, "dist")).isSymbolicLink()).toBe(false);
    expect(Object.keys(resolveFont(readListFile(places).fonts[0] as never, places).weights)).toEqual(["Regular"]);
  });

  it("stops and removes a copy that is larger than the limit, and says the limit", async () => {
    const url = source("big", { "Big-Regular.otf": fontBytes("Big", "Regular"), "padding.bin": Buffer.alloc(400_000, 7) });
    expect(await cloneFont(url, places, { bytes: 200_000, ms: 60_000 }, true)).toEqual({
      said: "Stopped and removed: the repository is larger than 0 MB.",
    });
    expect(await cloneFont(url, places, { bytes: 2_000_000, ms: 60_000 }, true)).toEqual({ added: "big" });
    rmSync(join(places.data, "clones", "big"), { recursive: true });
    rmSync(places.list);
    expect(await cloneFont(url, places, { bytes: 1_000_000, ms: 60_000 }, true)).toEqual({ added: "big" });
  });

  it("stops and removes a copy that takes too long", async () => {
    const url = source("slow", { "Slow-Regular.otf": fontBytes("Slow", "Regular") });
    expect(await cloneFont(url, places, { bytes: 2_000_000, ms: 0 }, true)).toEqual({
      said: "Stopped and removed: it took longer than 0 seconds.",
    });
    expect(readdirSync(join(places.data, "clones"))).toEqual([]);
    expect(existsSync(places.list)).toBe(false);
  });

  it("removes a copy that holds no font, and says why git failed when it does", async () => {
    const url = source("no-font", { "README.md": "nothing to edit here" });
    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({
      said: "It was copied, but no font files and no moji-editor/font.json were found in it, so the copy was removed.",
    });
    const gone = await cloneFont(`file://${join(tmp, "sources", "never-made")}`, places, CLONE_LIMITS, true);
    expect(gone).toHaveProperty("said");
    expect((gone as { said: string }).said).toMatch(/^Git could not copy it: .*never-made/);
    expect(readdirSync(join(places.data, "clones"))).toEqual([]);
    expect(existsSync(places.list)).toBe(false);
  });

  it("gives a second copy of the same name its own folder, and leaves a folder of before alone", async () => {
    mkdirSync(join(places.data, "clones", "twin"), { recursive: true });
    writeFileSync(join(places.data, "clones", "twin", "kept.txt"), "left by an earlier copy");
    const url = source("twin", { "Twin-Regular.otf": fontBytes("Twin", "Regular") });
    expect(await cloneFont(url, places, CLONE_LIMITS, true)).toEqual({ added: "twin-2" });
    expect(readFileSync(join(places.data, "clones", "twin", "kept.txt"), "utf8")).toBe("left by an earlier copy");
  });
});
