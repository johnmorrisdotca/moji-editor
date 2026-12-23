import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { centreLinesInto, fonts, placesFromEnv, tilde } from "../server/fonts.ts";
import { FOLDER, type Font, fontJsonOf, KEY, type Places, pretty } from "../server/store.ts";

/** The files of a font kept in the editor's own edits folder: one per saved glyph, and the guides. */
function kept(dir: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  if (!existsSync(dir)) return files;
  for (const name of readdirSync(dir).sort())
    if (name === "guides.json" || (name.endsWith(".json") && KEY.test(name.slice(0, -5)))) files.set(name, readFileSync(join(dir, name)));
  return files;
}

const placeIn = (folder: string, name: string) => (name === "guides.json" ? join(folder, name) : join(folder, "glyphs", name));

/**
 * Move a font's saved work from the editor's own edits folder into the font's repository, as the folder moji-editor.
 * The folder is built beside its place and renamed into it in one step, so the editor never sees half of it; from the
 * next request the editor reads and writes there. What was saved in the old place while the copy ran is copied after.
 * The old place is never changed. When the folder is already there nothing is written: the two places are compared.
 */
export async function moveToFolder(font: Font, places: Places, write: boolean, withLines = false, pause = 500): Promise<string[]> {
  const said: string[] = [];
  const old = join(places.edits, font.id);
  const first = kept(old);
  const glyphs = [...first.keys()].filter((n) => n !== "guides.json").length;
  if (font.readOnly) return [`${font.name} is read-only in the font list: nothing is moved.`];
  if (existsSync(font.folder)) {
    let same = 0;
    for (const [name, bytes] of first) {
      const there = placeIn(font.folder, name);
      if (!existsSync(there)) said.push(`only in the old place (not copied; a reverted glyph has no file): ${name}`);
      else if (readFileSync(there).equals(bytes)) same += 1;
      else said.push(`differs (the font's folder is the one in use, and is kept): ${name}`);
    }
    return [
      `${tilde(font.folder)} is already there, so nothing is written. ${same} of ${first.size} files are the same in both places.`,
      ...said,
    ];
  }
  const fontJson = `${pretty(fontJsonOf(font))}\n`;
  said.push(
    `${write ? "Making" : "Would make"} ${tilde(font.folder)}: font.json (${fontJson.length} bytes), ${glyphs} glyph files${first.has("guides.json") ? ", guides.json" : ""}${withLines ? ", centre-lines.json" : ""}, copied from ${tilde(old)}.`,
  );
  if (!write) return [...said, "Dry run: nothing was written. Add --write to do it."];
  const making = join(font.root, `.${FOLDER}-moving`);
  rmSync(making, { recursive: true, force: true });
  mkdirSync(join(making, "glyphs"), { recursive: true });
  writeFileSync(join(making, "font.json"), fontJson);
  const copied = kept(old);
  for (const [name, bytes] of copied) writeFileSync(placeIn(making, name), bytes);
  if (withLines) {
    const lines = centreLinesInto(font, places, making);
    said.push(
      lines ? `centre-lines.json: ${statSync(lines).size} bytes` : "centre-lines.json: left out, the font's script has not been run here",
    );
  }
  renameSync(making, font.folder);
  await new Promise((done) => setTimeout(done, pause));
  const late = kept(old);
  for (const [name, bytes] of late) {
    const there = placeIn(font.folder, name);
    const was = copied.get(name);
    if (was?.equals(bytes)) continue;
    if (was ? existsSync(there) && readFileSync(there).equals(was) : !existsSync(there)) {
      writeFileSync(there, bytes);
      said.push(`saved in the old place while the move ran, copied too: ${name}`);
    } else said.push(`saved in both places while the move ran; the font's folder is kept, look at ${join(tilde(old), name)}`);
  }
  for (const [name, was] of copied) {
    const there = placeIn(font.folder, name);
    if (late.has(name) || !existsSync(there) || !readFileSync(there).equals(was)) continue;
    rmSync(there);
    said.push(`removed in the old place while the move ran, removed too: ${name}`);
  }
  said.push(`Done. The editor uses ${tilde(font.folder)} from its next request. ${tilde(old)} is unchanged and no longer read.`);
  return said;
}

if (import.meta.main) {
  const [id, ...flags] = process.argv.slice(2);
  const places = placesFromEnv();
  const font = fonts(places).find((f) => f.id === id);
  if (!font || flags.some((f) => f !== "--write" && f !== "--with-centre-lines")) {
    console.error(
      `usage: node scripts/move-to-font-folder.ts <font id> [--write] [--with-centre-lines]\n  fonts listed in ${tilde(places.list)}: ${
        fonts(places)
          .map((f) => f.id)
          .join(", ") || "none"
      }`,
    );
    process.exit(1);
  }
  for (const line of await moveToFolder(font, places, flags.includes("--write"), flags.includes("--with-centre-lines"))) console.log(line);
}
