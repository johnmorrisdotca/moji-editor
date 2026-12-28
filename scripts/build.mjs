// Builds the package into ./dist: the server and the page's modules with the types taken out, because Node does not
// take types out of files inside node_modules. dist/ keeps the folders of the source, so every path stays the same.
import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join, resolve } from "node:path";
import process from "node:process";

process.removeAllListeners("warning");
const root = resolve(import.meta.dirname, "..");
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
const files = [
  ...["server", "src"].flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => `${folder}/${name}`),
  ),
  "scripts/confirmed.ts",
];
for (const file of files) {
  const out = join(dist, file.replace(/\.ts$/, ".js"));
  mkdirSync(join(out, ".."), { recursive: true });
  const code = stripTypeScriptTypes(readFileSync(join(root, file), "utf8")).replace(
    /((?:\bfrom\s+|\bimport\()")(\.{1,2}\/[a-z/-]+)\.ts"/g,
    '$1$2.js"',
  );
  writeFileSync(out, code);
}
chmodSync(join(dist, "server/cli.js"), 0o755);
cpSync(join(root, "src/style.css"), join(dist, "src/style.css"));
const page = readFileSync(join(root, "src/index.html"), "utf8");
if (!page.includes('src="/src/app.ts"')) throw new Error("src/index.html no longer loads /src/app.ts");
writeFileSync(join(dist, "src/index.html"), page.replace('src="/src/app.ts"', 'src="/src/app.js"'));
console.log(`package built: ${files.length} modules in dist/`);
