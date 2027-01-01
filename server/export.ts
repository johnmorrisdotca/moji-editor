import { existsSync } from "node:fs";
import { centreLinesInto, fonts, placesFromEnv, refreshSkeleton, tilde } from "./fonts.ts";
import { storeOf } from "./store.ts";

const [flag, id] = process.argv.slice(2);
if (flag && (flag !== "--to-folder" || !id)) {
  console.error(
    "usage: moji-editor export                        (run each listed font's script again for its centre lines)\n" +
      "       moji-editor export --to-folder <font id>  (and put them in the font's moji-editor folder, to commit there)\n" +
      "In the source, pnpm export does the same.",
  );
  process.exit(1);
}

const places = placesFromEnv();
for (const f of fonts(places)) {
  if (!f.adapter || (id && f.id !== id)) continue;
  console.log(`${f.name}: ${refreshSkeleton(f, places, true)}`);
  if (!id) continue;
  if (storeOf(f, places).kind !== "folder" || !existsSync(f.folder)) console.log(`${f.name}: no ${tilde(f.folder)} to put them in yet`);
  else
    console.log(`${f.name}: centre lines written to ${tilde(centreLinesInto(f, places, f.folder) ?? "nothing: the script did not run")}`);
}
