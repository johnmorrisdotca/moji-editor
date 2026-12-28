// Builds the public site into ./site: the home page inside the family's header and footer, the editor itself as try.html
// (the same src/*.ts, types stripped, answered in the page), and the fonts demo/fonts.json names, checked by SHA-256.
//   node scripts/site.mjs                                  fonts downloaded
//   SITE_FONTS_FROM=<folder> node scripts/site.mjs         fonts read from a folder
//   node scripts/site.mjs --pin                            write the hashes of the files it reads into demo/fonts.json
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { basename, join, resolve } from "node:path";
import process from "node:process";
import { buildFamilyParts } from "@johnmorrisdotca/kazoku-ui/family-style";
import {
  FAMILY_SCRIPT,
  familyFooter,
  familyHead,
  familyHeader,
  familyUnreviewed,
  withFamilyTabs,
} from "@johnmorrisdotca/kazoku-ui/family-template";
import opentype from "opentype.js";
import { ASANOVA, CREDITS, NPM, PACKAGE, PAGES, REPO, SITE, WORDS } from "../demo/words.mjs";

const root = resolve(import.meta.dirname, "..");
const at = (...parts) => join(root, ...parts);
const read = (path) => readFileSync(at(path), "utf8");
const id = "moji-editor";
const pin = process.argv.includes("--pin");
const from = process.env.SITE_FONTS_FROM;

async function file(url) {
  if (from) return readFileSync(join(resolve(from), basename(new URL(url).pathname)));
  if (!url.startsWith("https://")) throw new Error(`${url}: a font is downloaded over https only`);
  const got = await fetch(url);
  if (!got.ok) throw new Error(`${url}: ${got.status}`);
  return Buffer.from(await got.arrayBuffer());
}

rmSync(at("site"), { recursive: true, force: true });
mkdirSync(at("site/app"), { recursive: true });

// The fonts first: a build with the wrong bytes stops before anything else is made.
const list = JSON.parse(read("demo/fonts.json"));
const fonts = [];
for (const font of list.fonts) {
  if (!/^[a-z0-9-]+$/.test(font.id)) throw new Error(`demo/fonts.json: "${font.id}" is not an id`);
  mkdirSync(at("site/fonts", font.id), { recursive: true });
  const out = { id: font.id, name: font.name, font: font.font, weights: {} };
  for (const one of font.files) {
    const bytes = await file(one.url);
    const sum = createHash("sha256").update(bytes).digest("hex");
    if (pin) one.sha256 = sum;
    else if (sum !== one.sha256) throw new Error(`${one.url}: its SHA-256 is ${sum}, demo/fonts.json says ${one.sha256}`);
    const name = `fonts/${font.id}/${basename(new URL(one.url).pathname)}`;
    writeFileSync(at("site", name), bytes);
    if (one.centreLines) out.centreLines = name;
    else out.weights[one.weight] = { url: name, path: one.path };
  }
  fonts.push(out);
}
if (pin) writeFileSync(at("demo/fonts.json"), `${JSON.stringify(list, null, 2)}\n`);
writeFileSync(at("site/fonts.json"), `${JSON.stringify({ fonts })}\n`);

// The editor's modules and the site's, side by side in app/, each import pointing there.
process.removeAllListeners("warning");
for (const folder of ["src", "demo"])
  for (const name of readdirSync(at(folder)).filter((n) => n.endsWith(".ts"))) {
    const code = stripTypeScriptTypes(read(`${folder}/${name}`))
      .replace(/(\bfrom\s+)"(?:\.\.\/src\/|\.\/)([a-z-]+)\.ts"/g, '$1"./$2.js"')
      .replace(/^import opentype from "opentype\.js";/m, 'import * as opentype from "./opentype.js";');
    writeFileSync(at("site/app", name.replace(/\.ts$/, ".js")), code);
  }
cpSync(at("node_modules/opentype.js/dist/opentype.mjs"), at("site/app/opentype.js"));
cpSync(at("node_modules/opentype.js/LICENSE"), at("site/app/opentype.LICENSE.txt"));
writeFileSync(at("site/app/style.css"), `${read("src/style.css")}\n${read("demo/try.css")}`);

const json = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const swap = (html, find, put) => {
  if (!html.includes(find)) throw new Error(`the page has no ${find}`);
  return html.replace(find, () => put);
};

// try.html is the editor's own page with the site's bar, its way of adding a font, and its scripts.
const policy =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' blob:; img-src 'self' data: blob:; connect-src 'self' blob:";
let tryPage = read("src/index.html");
tryPage = swap(
  tryPage,
  "<title>Moji Editor</title>",
  `<meta http-equiv="Content-Security-Policy" content="${policy}" />\n    <meta name="description" content="${PAGES.index.en.description}" />\n    <link rel="icon" href="data:," />\n    <title>Moji Editor: try it</title>`,
);
tryPage = swap(tryPage, '"/src/style.css"', '"app/style.css"');
tryPage = swap(
  tryPage,
  '<header id="bar">',
  `<div id="site-bar">
      <a id="site-home" href="./" data-site="home"></a>
      <span id="site-note" data-site="nothingSent"></span>
      <button type="button" id="site-download" data-site="download"></button>
      <button type="button" id="site-again" data-site="again"></button>
      <output id="site-said"></output>
    </div>
    <header id="bar">`,
);
tryPage = swap(
  tryPage,
  '<button type="button" role="tab" id="way-tab-look"',
  '<button type="button" role="tab" id="way-tab-files" data-way="files" aria-controls="way-files" data-site="filesTab"></button>\n        <button type="button" role="tab" id="way-tab-look"',
);
tryPage = swap(
  tryPage,
  '<section role="tabpanel" id="way-look"',
  `<section role="tabpanel" id="way-files" aria-labelledby="way-tab-files" hidden>
        <p class="hint" data-site="filesHint"></p>
        <label><span data-site="filesChoose"></span> <input id="files-pick" type="file" accept=".ttf,.otf" multiple /></label>
      </section>
      <section role="tabpanel" id="way-look"`,
);
tryPage = swap(
  tryPage,
  '<script type="module" src="/src/app.ts"></script>',
  `<script type="application/json" id="site-words">${json(WORDS)}</script>
    <script type="module" src="app/answers.js"></script>
    <script type="module" src="app/bar.js"></script>`,
);
writeFileSync(at("site/try.html"), tryPage);

// The English is written into the built page, so it reads before any script runs.
const escaped = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const withWords = (html) =>
  html.replace(/(<(\w+)\b[^>]*\bdata-say="(\w+)"[^>]*>)(<\/\2>)/g, (whole, open, _, key, close) =>
    WORDS.en[key] === undefined ? whole : `${open}${escaped(WORDS.en[key])}${close}`,
  );
// A heading is in both languages whichever one the page is in: English / 日本語.
const withHeadings = (html) =>
  html.replace(
    /(<(h[23])\b[^>]*?) data-heading="(\w+)"([^>]*>)(<\/\2>)/g,
    (_, open, _tag, key, rest, close) =>
      `${open}${rest}<span lang="en">${WORDS.en[key]}</span> / <span lang="ja">${WORDS.ja[key]}</span>${close}`,
  );

// Every character of the first font, each a link to itself in the editor.
const shown = fonts[0];
const [weight, regular] = Object.entries(shown.weights)[0];
const bytes = readFileSync(at("site", regular.url));
const parsed = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const points = [...Array(parsed.glyphs.length).keys()]
  .map((n) => parsed.glyphs.get(n))
  .filter((glyph) => glyph.unicode > 0x20 && glyph.unicode !== 0xa0 && glyph.unicode !== 0xad && glyph.unicode !== 0x3000)
  .map((glyph) => glyph.unicode)
  .sort((a, b) => a - b);
const letters = points
  .map((point) => {
    const key = `${shown.id}/${weight}/${point.toString(16).toUpperCase().padStart(4, "0")}`;
    return `<li><a href="try.html#${key}" data-open="${key}">${escaped(String.fromCodePoint(point))}</a></li>`;
  })
  .join("");

const LINKS = [
  { href: "./", say: "pageDemo", also: ["index"] },
  { href: "try.html", say: "pageFull" },
  { href: "docs/", say: "pageDocs" },
  { href: ASANOVA, say: "pageAsanova", group: "resources" },
];
const texts = PAGES.index;
const social = `<meta property="og:image" content="${SITE}editor.png" />`;
const tabbed = withFamilyTabs(read("demo/index.html"), { id, own: [{ id: "what", en: WORDS.en.what, ja: WORDS.ja.what }] });
const home = withHeadings(
  withWords(
    tabbed
      .replace(
        "<!--family:head-->",
        () => `${familyHead({ id, title: `${texts.en.name}: ${texts.en.what}`, description: texts.en.description })}\n    ${social}`,
      )
      .replace("<!--family:header-->", () => familyHeader({ id, links: LINKS, current: "index" }))
      .replace("<!--family:unreviewed-->", () => familyUnreviewed({ id }))
      .replace("<!--family:footer-->", () =>
        familyFooter({
          id,
          credits: CREDITS.en,
          creditsJa: CREDITS.ja,
          creditsHref: `${REPO}#licence-and-credits--ライセンスとクレジット`,
        }),
      )
      .replace("<!--family:script-->", () => `<script>${FAMILY_SCRIPT}</script>`)
      .replace("<!--page:words-->", () => `<script type="application/json" id="page-words">${json(WORDS)}</script>`),
  ),
).replace(/\{\{(\w+)\}\}/g, (_, key) => ({ ASANOVA, LETTERS: letters, NPM, PACKAGE })[key]);
writeFileSync(at("site/index.html"), home);
for (const name of ["home.js", "home.css"]) cpSync(at("demo", name), at("site", name));
writeFileSync(
  at("site/letters.css"),
  `@font-face {\n  font-family: "Letters";\n  src: url("${regular.url}");\n  font-display: block;\n}\n`,
);
cpSync(at("docs/images/editor.png"), at("site/editor.png"));
await buildFamilyParts(at("site"), root);
console.log(`site built: ${fonts.map((f) => f.name).join(", ")}`);
