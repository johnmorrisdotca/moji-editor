/* global document, familyLanguage, window */
const words = JSON.parse(document.getElementById("page-words").textContent);
const frame = document.getElementById("editor");
const wide = window.matchMedia("(min-width: 761px)");
let lang = "en";

// The editor is loaded only where there is room for it, and again when the language changes its bar.
function show() {
  const src = `${frame.dataset.src}?lang=${lang}`;
  if (wide.matches && frame.getAttribute("src") !== src) frame.src = src;
}

function words_() {
  for (const img of document.querySelectorAll("[data-say-alt]")) img.alt = words[lang][img.dataset.sayAlt];
  for (const link of document.querySelectorAll("a[data-docs]"))
    link.setAttribute("href", link.getAttribute("href").replace(/^docs\/(ja\/)?/, lang === "ja" ? "docs/ja/" : "docs/"));
}

const page = familyLanguage({
  id: "moji-editor",
  words,
  onChange: (next) => {
    lang = next;
    words_();
    show();
  },
});
lang = page.lang;
words_();
show();
wide.addEventListener("change", show);
