// What kazoku-docs-site writes for a program that is started with one command and imported by nothing: an npm install line, and an empty
// reference of entry points with a page of exports. All of it is taken out of the built docs.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const files = [
  ...readdirSync("site/docs", { recursive: true }).map((name) => join("site/docs", name)),
  "site/llms.txt",
  "site/llms-full.txt",
];
for (const file of files.filter((name) => /\.(html|md|txt)$/.test(name))) {
  const text = readFileSync(file, "utf8")
    .replace(/\s*<h2 id="install">[^<]*<\/h2>\s*<pre><code>npm install [^<]*<\/code><\/pre>/, "")
    .replace(/\s*<h2 id="reference">[^<]*<\/h2>\s*<div class="fam-table-box">.*?<tbody><\/tbody><\/table><\/div>/s, "")
    .replace(/\s*<h2>[^<]*<\/h2>\s*<ul>\s*<\/ul>/g, "")
    .replace(/<li><a href="[./]*api\.html">.*?<\/li>/g, "")
    .replace(/`npm install @johnmorrisdotca\/moji-editor`\n\n?/, "")
    .replace(/Install with `npm install @johnmorrisdotca\/moji-editor`\. /, "")
    .replace(/ The examples on the reference pages are run[^\n]*/, "")
    .replace(/^## Reference\n\n+(?=## )/m, "")
    .replace(/^- \[Every export, in full\]\([^)]*\)\n/m, "");
  writeFileSync(file, text);
}
rmSync("site/api.html", { force: true });
