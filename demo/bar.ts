// The site's own controls around the editor: what is kept where, taking it away, starting again, and adding fonts.
import { ask } from "../src/app.ts";
import { addFiles, changes } from "./answers.ts";
import * as kept from "./kept.ts";
import { zip } from "./zip.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const stored = (() => {
  try {
    return localStorage.getItem("moji-editor.page.lang");
  } catch {
    return null;
  }
})();
const lang = (new URLSearchParams(location.search).get("lang") ?? stored ?? navigator.language).startsWith("ja") ? "ja" : "en";
const WORDS = JSON.parse($("site-words").textContent as string)[lang] as Record<string, string>;
for (const el of document.querySelectorAll<HTMLElement>("[data-site]")) {
  el.textContent = WORDS[el.dataset.site as string] as string;
  el.lang = lang;
}
// Inside the home page's frame the way home is already there.
if (window.self !== window.top) $("site-home").hidden = true;

$("site-download").addEventListener("click", async () => {
  const files = await changes();
  $("site-said").textContent = files.length ? "" : (WORDS.nothing as string);
  if (!files.length) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([zip(files)], { type: "application/zip" }));
  link.download = `moji-editor-changes-${new Date().toLocaleDateString("en-CA")}.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
});

$("site-again").addEventListener("click", async () => {
  if ((await ask(WORDS.againAsk as string, [WORDS.againYes as string, WORDS.cancel as string])) !== WORDS.againYes) return;
  await kept.clear();
  for (const key of Object.keys(localStorage)) if (/^moji-(?!editor\.)/.test(key)) localStorage.removeItem(key);
  history.replaceState(null, "", location.pathname + location.search);
  location.reload();
});

$<HTMLInputElement>("files-pick").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const { added, said } = await addFiles([...(input.files ?? [])]);
  input.value = "";
  const told = said.map((s) => (WORDS[s.key as string] as string).replace(/\{(\w+)\}/g, (_, k: string) => s[k] as string)).join(" ");
  $("add-said").textContent = told;
  $("add-said").lang = lang;
  if (!added) return;
  // The page reads its fonts again, with the new one open. What went wrong with the others is said after.
  if (told) sessionStorage.setItem("moji-said", told);
  history.replaceState(null, "", `${location.pathname}${location.search}#${added}`);
  location.reload();
});

const left = sessionStorage.getItem("moji-said");
if (left) {
  sessionStorage.removeItem("moji-said");
  $("site-said").textContent = left;
}
