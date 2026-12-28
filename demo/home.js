/* global document, familyLanguage, window */
const words = JSON.parse(document.getElementById("page-words").textContent);
const frame = document.getElementById("editor");
const wide = window.matchMedia("(min-width: 761px)");
let lang = "en";
let letter = "";
let opened = 0;

// The editor is loaded only where there is room for it, and again when the language changes its bar or a letter is chosen.
function show() {
  const src = `${frame.dataset.src}?lang=${lang}${letter && `&open=${opened}#${letter}`}`;
  if (wide.matches && !document.getElementById("type").hidden && frame.getAttribute("src") !== src) frame.src = src;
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
document.addEventListener("family-tab", show);

for (const link of document.querySelectorAll("[data-open]"))
  link.addEventListener("click", (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    letter = link.dataset.open;
    // The editor reads its address once, when it opens, so each letter gets an address of its own.
    opened += 1;
    document.getElementById("tab-type").click();
  });
