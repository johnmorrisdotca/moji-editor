#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const HELP = `moji-editor [port]                     start the editor (port 9375, or another from 9375 to 9399)
moji-editor confirmed <font id> [--json]    list the characters whose confirmed version is ready for the font
moji-editor export [--to-folder <font id>]  run the listed fonts' own scripts again for their centre lines
moji-editor --version`;

// An installed copy is replaced whole by the next version, so nothing of the person's is kept beside it.
const home = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "moji-editor");
process.env.MOJI_FONTS_LIST ||= join(home, "fonts.json");
process.env.MOJI_DATA_DIR ||= join(home, "data");
process.env.MOJI_EDITS_DIR ||= join(home, "edits");

const first = process.argv[2] ?? "9375";
if (first === "--help" || first === "-h") console.log(HELP);
else if (first === "--version" || first === "-v")
  console.log(JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version);
else if (first === "confirmed" || first === "export") {
  process.argv.splice(2, 1);
  await (first === "confirmed" ? import("../scripts/confirmed.ts") : import("./export.ts"));
} else if (/^\d+$/.test(first)) {
  process.argv[2] = first;
  await import("./server.ts");
} else {
  console.error(HELP);
  process.exitCode = 1;
}
