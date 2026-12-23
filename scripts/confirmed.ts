import { fonts, placesFromEnv, tilde } from "../server/fonts.ts";
import { readGlyphs, storeOf } from "../server/store.ts";
import { confirmedGlyphs, type EditFile, unconfirmedWeights } from "../src/model.ts";

const [font, flag] = process.argv.slice(2);
if (!font || !/^[a-z0-9-]+$/.test(font) || (flag && flag !== "--json")) {
  console.error("usage: node scripts/confirmed.ts <font id> [--json]   (prints the glyphs whose confirmed version is ready for the font)");
  process.exit(1);
}

const places = placesFromEnv();
const listed = fonts(places).find((f) => f.id === font);
if (!listed) {
  console.error(`No font "${font}" is listed in ${tilde(places.list)}.`);
  process.exit(1);
}
const dir = tilde(storeOf(listed, places).glyphs);
const files = Object.values(readGlyphs(listed, places)) as EditFile[];
const weights = Object.keys(listed.weights);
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
