import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { confirmedGlyphs, type EditFile, unconfirmedWeights } from "../src/model.ts";

const [font, flag] = process.argv.slice(2);
if (!font || !/^[a-z0-9-]+$/.test(font) || (flag && flag !== "--json")) {
  console.error("usage: node scripts/confirmed.ts <font id> [--json]   (prints the glyphs whose confirmed version is ready for the font)");
  process.exit(1);
}

const dir = join(process.env.MOJI_EDITS_DIR ?? join(import.meta.dirname, "..", "edits"), font);
const files = existsSync(dir)
  ? readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as EditFile)
  : [];
const listed = JSON.parse(readFileSync(join(import.meta.dirname, "..", "fonts.json"), "utf8")).fonts.find(
  (f: { id: string }) => f.id === font,
);
const weights: string[] = listed ? Object.keys(listed.weights) : [...new Set(files.map((f) => f.weight))];
const list = confirmedGlyphs(files).map((g) => ({
  ...g,
  otherWeights: unconfirmedWeights(
    files.filter((f) => f.codepoint === g.codepoint),
    weights,
  ),
}));

if (flag === "--json") console.log(JSON.stringify(list, null, 2));
else if (!list.length) console.log(`No confirmed glyphs for ${font} (${files.length} edit files in ${dir}).`);
else
  for (const g of list) {
    console.log(
      `${g.char}  U+${g.codepoint}  ${g.weight}  confirmed "${g.tag}" at ${g.confirmedAt}${g.draftDiffers ? "  (the draft has changed since)" : ""}`,
    );
    g.strokes.forEach((s, i) => {
      const was = g.original[i];
      console.log(
        `  line ${i + 1}  width ${s.width}${s.gain ? ` (${s.weight} x ${s.gain})` : ""}${s.trim ? `  cut ${s.trim[0]} to ${s.trim[1]}` : ""}`,
      );
      console.log(`    was  ${was ? `${was.d}${was.width === s.width ? "" : `  (width ${was.width})`}` : "(no such line)"}`);
      console.log(`    now  ${s.d}`);
      if (s.sourceD) console.log(`    now, in the font script's coordinates  ${s.sourceD}`);
    });
    for (const was of g.original.slice(g.strokes.length)) console.log(`  removed line  ${was.d}`);
    console.log(`  sides ${g.sides[0]} ${g.sides[1]}  advance ${g.advance ?? "from the shape"}`);
    for (const o of g.otherWeights) console.log(`  ${o.weight}: not confirmed (draft: ${o.draft})`);
  }
