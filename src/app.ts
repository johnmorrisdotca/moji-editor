import { inSource } from "./font-data.ts";
import * as G from "./geometry.ts";
import { marksOf } from "./marks.ts";
import * as M from "./model.ts";
import { type Drawing, type SheetInput, sheetSvg } from "./sheet.ts";

type FontSummary = {
  id: string;
  name: string;
  weights: string[];
  mode: string;
  where: string;
  there: boolean;
  kept: string;
  readOnly: boolean;
  git: string;
  /** A font that cannot be taken out of the list. */
  fixed?: boolean;
};
type FontsNow = {
  list: string;
  found: boolean;
  lookIn: string;
  clones: { where: string; megabytes: number; seconds: number };
  /** The ways of adding a font this editor offers, when not the ones of the installed editor. */
  ways?: string[];
  fonts: FontSummary[];
};
type FoundFont = { path: string; name: string; weights: string[]; hasFolder: boolean; listed: string | null };
type FontDetail = {
  id: string;
  name: string;
  weights: string[];
  upm: number;
  baseline: number;
  mode: "skeleton" | "outline";
  guides: { y: number; label: string; line?: boolean }[];
  chars: [number, string][];
  pairs: Record<string, string>;
  glyphs?: Record<string, Record<string, M.GlyphData>>;
  cmap?: Record<string, Record<string, string>>;
  preview: string;
  ghosts: string;
  ghostInk: G.InkAlign;
  view: {
    ghosts?: "behind" | "beside";
    other?: "" | "over" | "beside";
    locks?: Record<string, [number, number]>;
    rulers?: boolean;
    shape?: boolean;
    built?: boolean;
    guides?: boolean;
    raw?: boolean;
    extremes?: boolean;
    centres?: boolean;
    names?: boolean;
    marks?: boolean;
  };
  bold: M.BoldRule;
  compare: { set?: M.CompareSet } & Partial<Record<M.Extreme, string>>;
  licence: string;
  git: string;
  store: Store;
  problems: string[];
  script: { name: string; allowed: boolean } | null;
  lines: string;
  refresh?: string;
  /** Where each weight's file is, when not behind /api/. */
  files?: Record<string, string>;
};
/** Where the open font's work is kept: its own folder, this editor's folder of before, or this editor's copy of a read-only font. */
type Store = { kind: "folder" | "legacy" | "overlay" | "browser"; where: string; made: boolean };
type Ref = { s: number; c: number; n: number };
type SegRef = { s: number; c: number; i: number };
type HandleRef = Ref & { which: "in" | "out" };
type Outline = { d: string; advance: number };
type Target =
  | { type: "handle"; ref: HandleRef }
  | { type: "node"; ref: Ref }
  | { type: "seg"; ref: SegRef; t: number }
  | { type: "ghost"; label: string; angle: number; from: RefFrom };
/** The piece a reference angle was read from: a glyph, one segment of it, and for a curve how far along. */
type RefFrom = { key: string; s: number; c: number; i: number; t: number | null };
type Drag =
  | { kind: "pan"; cx: number; cy: number; vx: number; vy: number }
  | {
      kind: "nodes";
      start: G.Pt;
      grab: G.Pt;
      base: [G.Node, G.Node][];
      before: string;
      moved: boolean;
      twice: Target | null;
      exact?: boolean;
    }
  | { kind: "handle"; ref: HandleRef; dir: G.Pt; before: string; moved: boolean; exact?: boolean }
  | { kind: "marquee"; start: G.Pt; end: G.Pt; add: boolean }
  | { kind: "guide"; id: string }
  | { kind: "side"; which: "left" | "right"; from: number; sides: [number, number]; advance: number | null; before: string; moved: boolean }
  | { kind: "ref"; key: string; start: G.Pt; at: [number, number]; moved: boolean; click: Extract<Target, { type: "ghost" }> }
  | { kind: "pen"; ref: Ref; cx: number; cy: number; exact?: boolean };

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const svg = document.getElementById("canvas") as unknown as SVGSVGElement;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
const fmt = (v: number, digits = 1) => G.formatNumber(v, digits);

let font: FontDetail;
let weight = "";
let key = "";
let docs: Record<string, M.Doc> = {};
let originals: Record<string, M.Doc> = {};
type Fit = { sy: number; ty: number };
/**
 * The height fit each weight's lines are worked on through. The build squeezes a tall Bold glyph to Regular's height, so
 * docs holds such a glyph as built (what is seen, dragged, typed and measured), and stored() gives it back in the script's
 * own heights for saving, copying and comparing. A weight with no entry is worked on as stored.
 */
let fits: Record<string, Fit> = {};
let rawView = false;
let showRulers = true;
const PANELS = ["selection", "glyph", "versions", "ghosts", "guides"];
let panel = PANELS.includes(localStorage.getItem("moji-panel") ?? "") ? (localStorage.getItem("moji-panel") as string) : "selection";
/** A guide a person added. `glyph` names the one glyph it belongs to, or is null for every glyph of the font. */
type OwnGuide = G.Guide & { id: string; label: string; locked: boolean; glyph: string | null };
let ownGuides: OwnGuide[] = [];
let guideSel = "";
let showGuides = true;
const RULER = { top: 18, left: 30 };
/** Where every point of the fitted weight on the canvas was after the last finished edit, in the script's own heights. */
let known: Set<string> | null = null;
/** Set by an edit that snaps (a drag, a whole nudge, Align): the points it moved are saved on whole numbers. */
let wholeNext = false;
let otherMode: "" | "over" | "beside" = "";
let otherPlaced: { dx: number; doc: M.Doc; label: string } | null = null;
const differs = new Map<string, boolean>();
let showExtremes = false;
let showCentres = false;
let showNames = true;
let showMarks = true;
/** Which glyphs of the grid have something to check, by weight and key, until that glyph is saved again. */
const marked = new Map<string, boolean>();
let compare: FontDetail["compare"] = {};
let inkCache = new Map<string, G.Box | null>();
/** The two drawings chosen for comparing, and, while they are on the canvas, how and what to go back to. */
let pickA = "original";
let pickB = "draft";
let versusMode: "side" | "over" = "side";
let versus: { view: typeof view; handView: boolean } | null = null;
let linked = false;
let edits: Record<string, M.EditFile> = {};
let versions: Record<string, { tags: M.Tag[]; chosen: string | null }> = {};
let picked = "";
let tagName = "";
let sel: { nodes: Ref[]; seg: SegRef | null; handle: HandleRef | null; first?: SegRef } = { nodes: [], seg: null, handle: null };
let active = 0;
let pivotEnd = false;
let pivotFirst = false;
let mirrored = false;
type Reference = { label: string; angle: number; from: RefFrom };
let reference: Reference | null = null;
let ghostText = "";
let home = "";
const histories = new Map<string, { undo: string[]; redo: string[] }>();
let ghostMode: "behind" | "beside" = "beside";
let ghostAlign: G.InkAlign = "left";
let inkAtDown: G.Box | null = null;
let ghostPlaced: { char: string; key: string; dx: number; dy: number; usual: number; doc: M.Doc }[] = [];
/** The ghosts locked as references: each stays where it is pinned, whatever is edited, opened or switched. */
let locks: Record<string, [number, number]> = {};
let view = { x: -300, y: -200, w: 1600, h: 1100 };
let handView = false;
let showFill = true;
let showBuilt = false;
let snap = true;
let tool: "select" | "pen" = "select";
let pen: { s: number; c: number } | null = null;
let undoStack: string[] = [];
let redoStack: string[] = [];
let drag: Drag | null = null;
type Hover = { id: string; char: string; width: number; a: G.Node; b: G.Node; dx: number; dy: number; moved: number; point?: boolean };
let pointer: { clientX: number; clientY: number } | null = null;
let hoverId = "";
let hoverFrame = 0;
let spaceDown = false;
let filter = "All";
let outlineCache: Record<string, Record<string, Outline>> = {};
let docCache = new Map<string, M.Doc>();
let lastDown: { t: number; x: number; y: number; reference?: Reference | null } = { t: -Infinity, x: 0, y: 0 };
let keyOfCp = new Map<number, string>();
const pendingPairs = new Set<string>();
let saveTimer = 0;
let dirty = false;
let saving: Promise<void> | null = null;
let writing: Record<string, M.EditFile> = {};
const pageId = crypto.getRandomValues(new Uint32Array(1))[0];
let order = 0;
let clipN = 0;
let opening = 0;
let spaceRequest = 0;

const doc = () => docs[weight] as M.Doc;
/** A weight's lines in the script's own heights: what is saved, tagged, copied and compared. */
function stored(w = weight): M.Doc {
  const f = fits[w];
  return f ? M.unfitDoc(docs[w] as M.Doc, f.sy, f.ty) : (docs[w] as M.Doc);
}
/** Lines read in the script's own heights (a typed or pasted path), as the weight on the canvas works on them. */
function toWorking(contours: G.Contour[]): G.Contour[] {
  const f = fits[weight];
  return f ? G.transformContours(contours, [1, 0, 0, f.sy, 0, f.ty]) : contours;
}
/**
 * Work out each weight's height fit again from the lines as stored, and move the working lines through it where it
 * changed. Never called in the middle of a drag: the fit follows the shape's own height, and the shape must not swim
 * under the pointer.
 */
function settle() {
  const raw: Record<string, M.Doc> = {};
  for (const w of font.weights) if (docs[w]) raw[w] = stored(w);
  for (const [w, d] of Object.entries(raw)) {
    const found = !rawView && font.mode === "skeleton" && isBold(w) && raw.Regular ? M.boldFit(raw.Regular, d, font.bold) : null;
    const f = found && (Math.abs(found.sy - 1) > 1e-9 || Math.abs(found.ty) > 1e-9) ? found : null;
    const was = fits[w];
    if ((!f && !was) || (f && was && Math.abs(f.sy - was.sy) < 1e-9 && Math.abs(f.ty - was.ty) < 1e-9)) continue;
    docs[w] = f ? M.fitDoc(d, f.sy, f.ty) : d;
    if (f) fits[w] = f;
    else delete fits[w];
  }
}
function remember() {
  known = fits[weight] ? M.pointKeys(stored()) : null;
}
function copyToLinked() {
  if (!linked) return;
  const from = stored();
  for (const w of font.weights) {
    if (w === weight || !docs[w]) continue;
    const to = stored(w);
    M.copyLines(from, to, isBold(w), font.bold);
    const f = fits[w];
    docs[w] = f ? M.fitDoc(to, f.sy, f.ty) : to;
  }
}
/**
 * The end of one edit. In a fitted view a snapped edit lands on whole numbers as built, which are not whole in the
 * script's own heights: the points it moved are put on whole numbers there, and drawn again from them. Then the linked
 * weight gets the lines and each weight's fit is worked out again.
 */
function finishEdit() {
  const f = fits[weight];
  if (f && known && wholeNext && snap) {
    const raw = stored();
    if (M.roundMoved(raw, known)) docs[weight] = M.fitDoc(raw, f.sy, f.ty);
  }
  wholeNext = false;
  copyToLinked();
  settle();
  remember();
}
const otherWeight = () => font.weights.find((w) => w !== weight && docs[w]);
/** A font guide's height on the canvas: a centre-line height follows the fit of the glyph being edited. */
function guideY(g: FontDetail["guides"][number]): number {
  const f = fits[weight];
  return g.line && f ? g.y * f.sy + f.ty : g.y;
}
/** How the two weights of the glyph on the canvas stand to each other, from the lines as they are now. */
function weightsNow(): (ReturnType<typeof M.compareWeights> & { other: string }) | null {
  const other = otherWeight();
  const [mine, theirs] = [originals[weight], other ? originals[other] : undefined];
  if (!other || !mine || !theirs || mine.mode !== "skeleton") return null;
  return { ...M.compareWeights({ now: stored(), original: mine }, { now: stored(other), original: theirs }), other };
}
/** The same for any glyph of the font, from its saved drafts: true when its weights are out of step. */
function weightsDiffer(k: string): boolean {
  if (k === key) return (weightsNow()?.state ?? "in step") !== "in step";
  const [a, b] = font.weights;
  if (!a || !b || font.mode !== "skeleton" || (!edits[`${k}-${a}`] && !edits[`${k}-${b}`])) return false;
  let found = differs.get(k);
  if (found === undefined) {
    const of = (w: string) => ({ now: effectiveDoc(w, k), original: originalDoc(w, k) });
    const [mine, theirs] = [of(a), of(b)];
    found = Boolean(
      mine.now && mine.original && theirs.now && theirs.original && M.compareWeights(mine as never, theirs as never).state !== "in step",
    );
    differs.set(k, found);
  }
  return found;
}

export function ask(text: string, choices: string[]): Promise<string> {
  const box = $<HTMLDialogElement>("ask");
  $("ask-text").textContent = text;
  $("ask-buttons").innerHTML = choices.map((c) => `<button type="button" data-choice="${esc(c)}">${esc(c)}</button>`).join("");
  return new Promise((done) => {
    const finish = (answer: string) => {
      box.removeEventListener("close", closed);
      $("ask-buttons").onclick = null;
      if (box.open) box.close();
      done(answer);
    };
    const closed = () => finish("Cancel");
    box.addEventListener("close", closed);
    $("ask-buttons").onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-choice]");
      if (b) finish(b.dataset.choice as string);
    };
    box.showModal();
  });
}
const contourAt = (r: { s: number; c: number }) => doc().strokes[r.s]?.contours[r.c] as G.Contour;
const nodeAt = (r: Ref) => contourAt(r).nodes[r.n] as G.Node;
const isBold = (w: string) => w === "Bold";
const sameRef = (a: Ref, b: Ref) => a.s === b.s && a.c === b.c && a.n === b.n;

/** How the open glyph stands with its file: saving, saved, or why not. */
function setStatus(text: string) {
  $("status").textContent = text;
  $("status").title = text;
}

/** Something said to the person, on its own line, so no save that finishes later takes its place. */
function say(text: string) {
  $("notice").textContent = text;
}
// It stays until the next thing the person does.
for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, () => say(""), true);

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

/** Write something of the open font. Each answer says where the font's work is kept now, so a move shows at once. */
async function send(method: "PUT" | "DELETE" | "POST", url: string, body?: string): Promise<{ saved?: string }> {
  const id = font.id;
  const got = await getJson<{ saved?: string; store?: Store }>(url, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body, keepalive: body.length < 60000 }),
  });
  if (got.store && font.id === id) {
    font.store = got.store;
    renderKept();
  }
  return got;
}

const fileOf = (k: string, w: string) => `${font.store.where}${font.store.kind === "legacy" ? "" : "/glyphs"}/${k}-${w}.json`;
const editUrl = (k: string, w: string) => `/api/edits/${font.id}/${k}-${w}?pair=${font.pairs[k] ?? ""}&order=${pageId}-${++order}`;

function renderKept() {
  const s = font.store;
  const where =
    s.kind === "browser"
      ? 'Kept in this browser only. "Download my changes" gives you the files.'
      : s.kind === "folder"
        ? `${s.made ? "Kept" : "Will be kept"} in the font's own folder: ${s.where}${s.made ? "" : " (made on the first save)"}`
        : s.kind === "legacy"
          ? `Kept in this editor: ${s.where}. The font's repository has no moji-editor folder yet.`
          : `This font is ${font.git ? `a copy of ${font.git} and is only read` : "read-only here"}. Your changes are kept in this editor: ${s.where}`;
  const lines =
    font.mode === "skeleton"
      ? `Centre lines from ${font.lines}.`
      : font.script && !font.script.allowed
        ? `Outlines from the font file. The font names a script (${font.script.name}); ${font.git ? "a script is never run for a font copied from a git address" : "it is not run unless your font list allows it"}.`
        : "Outlines from the font file.";
  const rows = [where, lines, ...(font.licence ? [`Licence: ${font.licence}`] : []), ...font.problems.map((p) => `Problem: ${p}`)];
  $("kept").innerHTML = rows.map((r) => `<div${r.startsWith("Problem") ? ' class="warn"' : ""}>${esc(r)}</div>`).join("");
  $("kept").title = rows.join("\n");
}

async function ensureOutlines(w: string, keys: string[]) {
  outlineCache[w] ??= {};
  const cache = outlineCache[w];
  const need = [...new Set(keys)].filter((k) => !(k in cache));
  if (!need.length) return;
  const got = await getJson<Record<string, Outline>>(
    `/api/fonts/${font.id}/${w}/outlines?baseline=${font.baseline}&keys=${need.join(",")}`,
  );
  for (const k of need) cache[k] = got[k] ?? { d: "", advance: 0 };
}

function glyphOf(w: string, k: string) {
  const cp = Number.parseInt(k, 16);
  const name = font.cmap?.[w]?.[k];
  if (!name && ((cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122))) return undefined;
  return font.glyphs?.[w]?.[name ?? k];
}

function originalDoc(w: string, k: string): M.Doc | null {
  const g = glyphOf(w, k);
  if (g?.strokes) return M.docFromGlyph(g);
  const o = outlineCache[w]?.[k];
  return o ? M.docFromOutline(o.d, o.advance) : null;
}

function effectiveDoc(w: string, k: string): M.Doc | null {
  if (k === key && docs[w]) return stored(w);
  const id = `${w}/${k}`;
  let found = docCache.get(id);
  if (!found) {
    const e = edits[`${k}-${w}`];
    found = (e ? M.docFromEdit(e) : originalDoc(w, k)) ?? undefined;
    if (found) docCache.set(id, found);
  }
  return found ?? null;
}

function fitFor(w: string, k: string): Fit | null {
  if (font.mode !== "skeleton" || !isBold(w) || !font.weights.includes("Regular")) return null;
  const r = effectiveDoc("Regular", k);
  const b = effectiveDoc(w, k);
  return r && b ? M.boldFit(r, b, font.bold) : null;
}

/** True when a glyph, in the weight on the canvas, has something to check. */
function hasMarks(k: string): boolean {
  if (k === key && docs[weight]) return marksOf(stored(), font.upm).length > 0;
  const at = `${weight}/${k}`;
  let found = marked.get(at);
  if (found === undefined) {
    const d = effectiveDoc(weight, k);
    found = Boolean(d && marksOf(d, font.upm).length);
    marked.set(at, found);
  }
  return found;
}

/** A ring and a few words at each thing to check, where it is seen: found again for every drawing. */
function marksMarkup(u: number): string {
  if (!showMarks || font.mode !== "skeleton") return "";
  const fit = fits[weight];
  return marksOf(stored(), font.upm)
    .map((m) => {
      const [x, y] = [m.at.x, fit ? m.at.y * fit.sy + fit.ty : m.at.y];
      return `<circle class="mark" data-mark="${m.kind}" cx="${x}" cy="${y}" r="${12 * u}"/><text class="mk" x="${x + 15 * u}" y="${y - 9 * u}" font-size="${11 * u}">${m.text}</text>`;
    })
    .join("");
}

function strokesMarkup(d: M.Doc): string {
  let out = "";
  for (const s of d.strokes) {
    const path = G.serialisePath(s.contours);
    if (!path) continue;
    let clip = "";
    if (s.trim) {
      const id = `clip${clipN++}`;
      out += `<clipPath id="${id}"><rect x="-99999" y="${s.trim[0]}" width="199998" height="${s.trim[1] - s.trim[0]}"/></clipPath>`;
      clip = ` clip-path="url(#${id})"`;
    }
    out +=
      s.width > 0
        ? `<path class="ink" d="${path}" style="stroke-width:${s.width}" stroke-linecap="butt" stroke-linejoin="round"${clip}/>`
        : `<path class="ink filled" d="${path}"${clip}/>`;
  }
  return out;
}

const unit = () => view.w / Math.max(1, svg.clientWidth);

const shownGuides = () => (showGuides ? ownGuides.filter((g) => !g.glyph || g.glyph === key) : []);
/** Everything a dragged point snaps to and can be lined up with: the guides shown, and the font's own heights. */
const snapGuides = (): G.Guide[] => [...shownGuides(), ...font.guides.map((g) => ({ axis: "y" as const, at: guideY(g) }))];
const pickedGuide = () => ownGuides.find((g) => g.id === guideSel);
const guideName = (g: G.Guide) => `${g.axis === "y" ? "level" : "upright"} ${fmt(g.at, 2)}`;

function saveGuides() {
  send("PUT", `/api/guides/${font.id}`, JSON.stringify({ guides: ownGuides })).catch((e: Error) => {
    say(`Could not save the guides: ${e.message}`);
  });
}

/** The font's guides, from where its work is kept. Guides an earlier version kept in this browser are moved there once. */
async function loadGuides(id: string) {
  ownGuides = (await getJson<{ guides: OwnGuide[] }>(`/api/guides/${id}`)).guides;
  guideSel = "";
  const before = localStorage.getItem(`moji-guides-${id}`);
  if (!before) return;
  if (!ownGuides.length) {
    try {
      const sent = await getJson<{ guides: OwnGuide[] }>(`/api/guides/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: before,
      });
      ownGuides = sent.guides;
    } catch {
      return;
    }
  }
  localStorage.removeItem(`moji-guides-${id}`);
}

let settingsTimer = 0;
/** The preview text shown for a font that has none of its own; it is not saved as the font's. */
const PREVIEW = "ABC abc 123";
let settingsDue = false;
/** The preview text, the ghost characters, the ghost rule and what is shown go with the font, a moment after the last change. */
function saveSettings() {
  settingsDue = true;
  clearTimeout(settingsTimer);
  settingsTimer = window.setTimeout(sendSettings, 500);
}

function sendSettings() {
  clearTimeout(settingsTimer);
  if (!settingsDue) return;
  settingsDue = false;
  const body = JSON.stringify({
    preview: font.preview || $<HTMLInputElement>("preview-text").value !== PREVIEW ? $<HTMLInputElement>("preview-text").value : "",
    references: ghostText,
    ghostInk: ghostAlign,
    view: {
      ghosts: ghostMode,
      other: otherMode,
      ...(Object.keys(locks).length ? { locks } : {}),
      rulers: showRulers,
      shape: showFill,
      built: showBuilt,
      guides: showGuides,
      raw: rawView,
      ...(showExtremes ? { extremes: true } : {}),
      ...(showCentres ? { centres: true } : {}),
      ...(showNames ? {} : { names: false }),
      ...(showMarks ? {} : { marks: false }),
    },
    compare: Object.keys(compare).length || Object.keys(font.compare).length ? compare : undefined,
  });
  send("PUT", `/api/settings/${font.id}`, body).catch((e: Error) => {
    say(`Could not save the font's settings: ${e.message}`);
  });
}

function addGuide(axis: "x" | "y", at: number): OwnGuide {
  const g = { id: `g${Date.now().toString(36)}${ownGuides.length}`, axis, at, label: "", locked: false, glyph: null };
  ownGuides.push(g);
  guideSel = g.id;
  if (!showGuides) saveSettings();
  showGuides = true;
  return g;
}

function removeGuide(g: OwnGuide | undefined) {
  if (!g) return;
  if (g.locked) return say("This guide is locked. Unlock it to move or delete it.");
  ownGuides = ownGuides.filter((o) => o !== g);
  if (guideSel === g.id) guideSel = "";
  guidesChanged();
}

function guidesChanged() {
  saveGuides();
  renderCanvas();
  renderGuides();
}

/** The side bar's list of guides and the tools for the picked one. The rows and tools keep their places. */
function renderGuides() {
  $("guide-list").innerHTML = ownGuides
    .map(
      (g) =>
        `<button type="button" role="option" aria-selected="${g.id === guideSel}" class="${g.id === guideSel ? "on" : ""}" data-guide="${g.id}">${guideName(g)} · ${g.glyph ? `only ${esc(String.fromCodePoint(Number.parseInt(g.glyph, 16)))}` : "all glyphs"}${g.locked ? " · locked" : ""}</button>`,
    )
    .join("");
  const g = pickedGuide();
  const at = $<HTMLInputElement>("guide-at");
  if (document.activeElement !== at) at.value = g ? fmt(g.at, 2) : "";
  at.disabled = !g || g.locked;
  $<HTMLButtonElement>("guide-lock").disabled = !g;
  $("guide-lock").textContent = g?.locked ? "Unlock guide" : "Lock guide";
  $<HTMLButtonElement>("guide-scope").disabled = !g;
  $("guide-scope").textContent = g?.glyph ? "All glyphs" : "This glyph only";
  $<HTMLButtonElement>("guide-delete").disabled = !g || g.locked;
  $<HTMLButtonElement>("guide-align").disabled = !sel.nodes.length || !snapGuides().length;
  $("guides-show").classList.toggle("on", showGuides);
}

const overRuler = (e: { clientX: number; clientY: number }) => {
  const r = svg.getBoundingClientRect();
  return showRulers && (e.clientY - r.top < RULER.top || e.clientX - r.left < RULER.left);
};

/**
 * The two rulers, in the canvas's own units and drawn from the view every time: marks and numbers, the selection's
 * extent, and the font's guide heights. The pointer's marks are put in place by placeMarkers.
 */
function rulersMarkup(u: number, x0: number, y0: number, x1: number, y1: number): string {
  const [h, w] = [RULER.top * u, RULER.left * u];
  const fs = 9 * u;
  let out = `<g class="rulers"><rect class="ruler" x="${x0}" y="${y0}" width="${x1 - x0}" height="${h}"/><rect class="ruler" x="${x0}" y="${y0}" width="${w}" height="${y1 - y0}"/>`;
  let marks = "";
  const across = G.rulerTicks(x0 + w, x1, u);
  const down = G.rulerTicks(y0 + h, y1, u);
  for (const x of across.small) marks += `M${x} ${y0 + h * 0.65}V${y0 + h}`;
  for (const x of across.labels) {
    marks += `M${x} ${y0}V${y0 + h}`;
    out += `<text class="rt" x="${x + 3 * u}" y="${y0 + 10 * u}" font-size="${fs}">${fmt(x)}</text>`;
  }
  for (const y of down.small) marks += `M${x0 + w * 0.75} ${y}H${x0 + w}`;
  for (const y of down.labels) {
    marks += `M${x0} ${y}H${x0 + w}`;
    out += `<text class="rl" x="${x0 + 2 * u}" y="${y - 2 * u}" font-size="${fs}">${fmt(y)}</text>`;
  }
  out += `<path class="rtick" d="${marks}"/>`;
  const nodes = sel.nodes.map((r) => contourAt(r)?.nodes[r.n]).filter((n): n is G.Node => Boolean(n));
  if (nodes.length) {
    const [xs, ys] = [nodes.map((n) => n.x), nodes.map((n) => n.y)];
    const [ax, bx, ay, by] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    out += `<rect class="rsel" x="${ax - u}" y="${y0}" width="${bx - ax + 2 * u}" height="${h}"/>`;
    out += `<rect class="rsel" x="${x0}" y="${ay - u}" width="${w}" height="${by - ay + 2 * u}"/>`;
  }
  let last = Number.NEGATIVE_INFINITY;
  for (const y of font.guides.map(guideY).sort((a, b) => a - b)) {
    if (y < y0 + h || y > y1) continue;
    out += `<line class="rg" x1="${x0}" x2="${x0 + w}" y1="${y}" y2="${y}"/>`;
    if (y - last >= 10 * u)
      out += `<text class="rg" x="${x0 + 2 * u}" y="${y - 2 * u}" font-size="${fs}" stroke-width="${3 * u}">${fmt(y)}</text>`;
    if (y - last >= 10 * u) last = y;
  }
  for (const g of shownGuides()) {
    if (g.axis === "y" && g.at > y0 + h && g.at < y1) {
      out += `<line class="ro" x1="${x0}" x2="${x0 + w}" y1="${g.at}" y2="${g.at}"/>`;
      out += `<text class="ro" x="${x0 + 2 * u}" y="${g.at - 2 * u}" font-size="${fs}" stroke-width="${3 * u}">${fmt(g.at, 2)}</text>`;
    }
    if (g.axis === "x" && g.at > x0 + w && g.at < x1) {
      out += `<line class="ro" x1="${g.at}" x2="${g.at}" y1="${y0}" y2="${y0 + h}"/>`;
      out += `<text class="ro" x="${g.at + 3 * u}" y="${y0 + 10 * u}" font-size="${fs}" stroke-width="${3 * u}">${fmt(g.at, 2)}</text>`;
    }
  }
  out += `<rect class="ruler" x="${x0}" y="${y0}" width="${w}" height="${h}"/>`;
  out += `<line class="rp" id="ruler-px" y1="${y0}" y2="${y0 + h}" visibility="hidden"/><line class="rp" id="ruler-py" x1="${x0}" x2="${x0 + w}" visibility="hidden"/>`;
  return `${out}</g>`;
}

/** The pointer's place on each ruler, from where the pointer is now; nothing when it is not over the canvas. */
function placeMarkers() {
  const [mx, my] = [document.getElementById("ruler-px"), document.getElementById("ruler-py")];
  if (!mx || !my) return;
  const p = pointer && svg.matches(":hover") ? toDesign(pointer) : null;
  mx.setAttribute("visibility", p ? "visible" : "hidden");
  my.setAttribute("visibility", p ? "visible" : "hidden");
  if (!p) return;
  mx.setAttribute("x1", `${p.x}`);
  mx.setAttribute("x2", `${p.x}`);
  my.setAttribute("y1", `${p.y}`);
  my.setAttribute("y2", `${p.y}`);
}

function segPath(a: G.Node, b: G.Node): string {
  if (G.isLine(a, b)) return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  const c1 = a.out ?? a;
  const c2 = b.in ?? b;
  return `M${a.x} ${a.y}C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
}

function nodeCount(): number {
  let n = 0;
  for (const s of doc().strokes) for (const c of s.contours) n += c.nodes.length;
  return n;
}

function handleShown(r: Ref): boolean {
  if (nodeCount() <= 60) return true;
  return sel.nodes.some((q) => {
    if (q.s !== r.s || q.c !== r.c) return false;
    const len = contourAt(q).nodes.length;
    const gap = Math.abs(q.n - r.n);
    return gap <= 1 || gap === len - 1;
  });
}

/**
 * The segment under the pointer, in this glyph or a ghost. Nothing while a drag is going on, or when the pointer is not
 * over the canvas. Worked out again for every drawing of the canvas and never kept, so it cannot show what was there before.
 */
function findHover(): Hover | null {
  if (!pointer || drag || spaceDown || versus || !docs[weight] || !svg.matches(":hover") || overRuler(pointer)) return null;
  const own = Number.parseInt(key, 16);
  const shapes = [
    ...doc().strokes.map((s) => ({ contours: s.contours, dx: 0, dy: 0, moved: 0, char: String.fromCodePoint(own), width: s.width })),
    ...ghostPlaced.flatMap((g) =>
      g.doc.strokes.map((s) => ({
        contours: s.contours,
        dx: g.dx,
        dy: g.dy,
        moved: ghostMode === "behind" || locks[g.key] ? g.dx : 0,
        char: g.char,
        width: s.width,
      })),
    ),
    ...(otherPlaced?.doc.strokes ?? []).map((s) => ({
      contours: s.contours,
      dx: otherPlaced?.dx ?? 0,
      dy: 0,
      moved: otherMode === "over" ? (otherPlaced?.dx ?? 0) : 0,
      char: otherPlaced?.label ?? "",
      width: s.width,
    })),
  ];
  const at = `${font.id}/${weight}/${key}/${view.x},${view.y},${view.w}`;
  const dot = G.nearestNode(shapes, toDesign(pointer), 6 * unit());
  if (dot) {
    const shape = shapes[dot.shape] as (typeof shapes)[number];
    const n = shape.contours[dot.contour]?.nodes[dot.node] as G.Node;
    const id = `${at}/${shape.char}/${shape.dx},${shape.dy}/${dot.shape}/${dot.contour}/point${dot.node}`;
    return { id, char: shape.char, width: 0, a: n, b: n, dx: shape.dx, dy: shape.dy, moved: shape.moved, point: true };
  }
  const found = G.nearestSegment(shapes, toDesign(pointer), 6 * unit());
  if (!found) return null;
  const shape = shapes[found.shape] as (typeof shapes)[number];
  const [a, b] = G.segmentNodes(shape.contours[found.hit.contour] as G.Contour, found.hit.segment);
  const id = `${at}/${shape.char}/${shape.dx},${shape.dy}/${found.shape}/${found.hit.contour}/${found.hit.segment}`;
  return { id, char: shape.char, width: shape.width, a, b, dx: shape.dx, dy: shape.dy, moved: shape.moved };
}

/**
 * Where the reference angle was read from, if that piece is on the canvas now and still has that angle.
 * Found again for every drawing, so the mark never stays where a piece used to be.
 */
function referenceMark(): [G.Pt, G.Pt] | null {
  if (!reference) return null;
  const f = reference.from;
  const shape = f.key === key ? { doc: doc(), dx: 0, dy: 0 } : ghostPlaced.find((g) => g.key === f.key);
  const c = shape?.doc.strokes[f.s]?.contours[f.c];
  if (!shape || !c || f.i >= G.segmentCount(c)) return null;
  const [a, b] = G.segmentNodes(c, f.i);
  let ends: [G.Pt, G.Pt] = [a, b];
  if (f.t !== null) {
    if (G.isLine(a, b)) return null;
    const on = G.pointOnSegment(a, b, f.t);
    const t = G.tangentOnSegment(a, b, f.t);
    const len = 40 * unit();
    ends = [
      { x: on.x - t.x * len, y: on.y - t.y * len },
      { x: on.x + t.x * len, y: on.y + t.y * len },
    ];
  }
  if (Math.abs(G.angleBetween(reference.angle, G.lineAngle(...ends))) > 0.005) return null;
  return [
    { x: ends[0].x + shape.dx, y: ends[0].y + shape.dy },
    { x: ends[1].x + shape.dx, y: ends[1].y + shape.dy },
  ];
}

/** The two selected lines: the one clicked first, then the one shift-clicked, named by where they sit. Null unless both are there. */
function pair(): { ends: [[G.Node, G.Node], [G.Node, G.Node]]; names: [string, string] } | null {
  if (!docs[weight] || !sel.first || !sel.seg) return null;
  const [p, q] = [sel.first, sel.seg].map((r) => {
    const c = contourAt(r);
    return c && r.i < G.segmentCount(c) ? G.segmentNodes(c, r.i) : null;
  });
  if (!p || !q) return null;
  const across = Math.abs(q[0].x + q[1].x - p[0].x - p[1].x) >= Math.abs(q[0].y + q[1].y - p[0].y - p[1].y);
  const inOrder = across ? p[0].x + p[1].x <= q[0].x + q[1].x : p[0].y + p[1].y <= q[0].y + q[1].y;
  const [one, other] = across ? ["left", "right"] : ["upper", "lower"];
  return { ends: [p, q], names: inOrder ? [one as string, other as string] : [other as string, one as string] };
}

/** The points a selection of bare points stands for, when it is not a line: for the distance between two, or the box of more. */
function looseNodes(): G.Node[] {
  if (!docs[weight] || sel.seg || sel.handle || sel.nodes.length < 2) return [];
  const nodes = sel.nodes.map((r) => contourAt(r)?.nodes[r.n]);
  return nodes.every(Boolean) ? (nodes as G.Node[]) : [];
}

/**
 * The glyphs worked on together: the one opened from the grid, then the ghosts in the order of their box.
 * Stepping changes which of them is edited; the others are drawn as ghosts, in this order.
 */
function workingSet(): { key: string; char: string }[] {
  const first = home || key;
  const set = [{ key: first, char: String.fromCodePoint(Number.parseInt(first, 16)) }];
  for (const ch of ghostText) {
    const k = keyOfCp.get(ch.codePointAt(0) as number);
    if (k && !set.some((m) => m.key === k) && effectiveDoc(weight, k)) set.push({ key: k, char: ch });
  }
  return set;
}

function stepSet(by: 1 | -1) {
  const set = workingSet();
  const free = set.filter((m) => m.key === key || !locks[m.key]);
  const j = free.findIndex((m) => m.key === key);
  const next = free[j < 0 ? (by > 0 ? 0 : free.length - 1) : (j + by + free.length) % free.length];
  if (next && next.key !== key) openGlyph(next.key, true);
}

/** The row of each ghost in the Ghosts tab: lock it where it is, how far that is from its usual place, and putting it back. */
function renderLocks() {
  const rows = ghostPlaced.map((g) => {
    const at = locks[g.key];
    const off = at ? [at[0] - g.usual, at[1]] : null;
    const moved = off?.some((v) => Math.abs(v) >= 0.5);
    const name = esc(g.char);
    let row = `<div class="fields"><button type="button" data-a="lock:${g.key}" class="${at ? "on" : ""}" aria-pressed="${Boolean(at)}" title="${at ? "Unlock it: it goes back to its usual place and can be opened again" : "Lock it as a reference: it cannot be opened by accident, and can be dragged anywhere"}">${at ? "Unlock" : "Lock"} ${name}</button>`;
    if (off) {
      row += `<span class="note">${moved ? `Offset x ${fmt(off[0] as number, 0)}, y ${fmt(off[1] as number, 0)}` : "In its usual place"}</span>`;
      row += `<button type="button" data-a="back:${g.key}" ${moved ? "" : "disabled"}>Put it back</button>`;
    }
    return `${row}</div>`;
  });
  $("locks").innerHTML =
    rows.join("") || '<div class="note">Put a character in the ghost box above the canvas to lock it as a reference.</div>';
}

const lockedSay = (char: string) => `${char} is locked: it cannot be edited. Drag it to move it; a click takes its angle.`;

const shiftedNote = (dx: number) => (Math.abs(dx) < 0.005 ? "" : ` · shown shifted by ${fmt(dx, 2)}`);

function segmentLines(char: string, width: number, a: G.Node, b: G.Node, extra = "", dx = 0): string[] {
  const line = G.isLine(a, b);
  const bends = line
    ? ""
    : ` · leaves ${fmt(G.lineAngle({ x: 0, y: 0 }, G.tangentOnSegment(a, b, 0)), 1)}° arrives ${fmt(G.lineAngle({ x: 0, y: 0 }, G.tangentOnSegment(a, b, 1)), 1)}°`;
  return [
    `${char} · ${line ? "line" : "curve"} · ${fmt(G.lineAngle(a, b), 2)}°${line ? "" : " end to end"}${extra}`,
    `length ${fmt(G.dist(a, b), 2)}${width ? ` · width ${width}` : ""}${shiftedNote(dx)}`,
    `${fmt(a.x)}, ${fmt(a.y)} to ${fmt(b.x)}, ${fmt(b.y)}${bends}`,
  ];
}

/** The two fixed rows of the side bar: what is selected, and what the pointer is over. */
function renderMeasure(hover: Hover | null) {
  const put = (id: string, lines: string[]) => {
    $(id).innerHTML = [0, 1, 2].map((i) => `<div title="${esc(lines[i] ?? "")}">${esc(lines[i] ?? "")}</div>`).join("");
  };
  let chosen: [G.Node, G.Node] | null = null;
  let selected = ["–"];
  const two = pair();
  const loose = looseNodes();
  if (two) {
    const row = (i: 0 | 1) => {
      const [a, b] = two.ends[i];
      return `${two.names[i]} · ${G.isLine(a, b) ? "line" : "curve"} · ${fmt(G.lineAngle(a, b), 2)}° · length ${fmt(G.dist(a, b), 2)}`;
    };
    const apart = G.angleGap(G.lineAngle(...two.ends[0]), G.lineAngle(...two.ends[1]), mirrored);
    selected = [
      row(0),
      row(1),
      `${mirrored ? "mirrored · " : ""}${Math.abs(apart) < 0.005 ? "the same angle" : `differ by ${fmt(Math.abs(apart), 2)}°`}`,
    ];
  } else if (loose.length === 2) {
    const [a, b] = loose as [G.Node, G.Node];
    const g = G.gap(a, b);
    selected = [
      `2 points · distance ${fmt(g.distance, 2)} · angle ${fmt(g.angle, 2)}°`,
      `across ${fmt(Math.abs(g.across), 2)} · up/down ${fmt(Math.abs(g.down), 2)}`,
      `${fmt(a.x)}, ${fmt(a.y)} to ${fmt(b.x)}, ${fmt(b.y)}`,
    ];
  } else if (loose.length > 2) {
    const xs = loose.map((n) => n.x);
    const ys = loose.map((n) => n.y);
    selected = [
      `${loose.length} points`,
      `width ${fmt(Math.max(...xs) - Math.min(...xs), 2)} · height ${fmt(Math.max(...ys) - Math.min(...ys), 2)}`,
      `${fmt(Math.min(...xs))}, ${fmt(Math.min(...ys))} to ${fmt(Math.max(...xs))}, ${fmt(Math.max(...ys))}`,
    ];
  } else if (docs[weight] && sel.seg && contourAt(sel.seg) && sel.seg.i < G.segmentCount(contourAt(sel.seg))) {
    chosen = G.segmentNodes(contourAt(sel.seg), sel.seg.i);
    selected = segmentLines(String.fromCodePoint(Number.parseInt(key, 16)), doc().strokes[sel.seg.s]?.width ?? 0, ...chosen);
  } else if (docs[weight] && sel.handle && nodeAt(sel.handle)?.[sel.handle.which]) {
    const n = nodeAt(sel.handle);
    const h = n[sel.handle.which] as G.Pt;
    selected = [
      `handle ${sel.handle.which} · ${fmt(G.lineAngle(n, h), 2)}°`,
      `length ${fmt(G.dist(n, h), 2)}`,
      `from ${fmt(n.x)}, ${fmt(n.y)}`,
    ];
  }
  put("m-sel", selected);
  if (!hover) return put("m-hov", ["–"]);
  if (hover.point) {
    const one = sel.nodes.length === 1 && !sel.handle ? contourAt(sel.nodes[0] as Ref)?.nodes[(sel.nodes[0] as Ref).n] : null;
    const g = one && one !== hover.a ? G.gap(one, { x: hover.a.x + hover.dx, y: hover.a.y + hover.dy }) : null;
    return put("m-hov", [
      `${hover.char} · point · ${fmt(hover.a.x)}, ${fmt(hover.a.y)}${shiftedNote(hover.moved)}`,
      g ? `${fmt(g.distance, 2)} from selected · angle ${fmt(g.angle, 2)}°` : "",
      g ? `across ${fmt(Math.abs(g.across), 2)} · up/down ${fmt(Math.abs(g.down), 2)}` : "",
    ]);
  }
  const both = chosen && G.isLine(...chosen) && G.isLine(hover.a, hover.b);
  const turn = both ? G.angleBetween(G.lineAngle(...(chosen as [G.Node, G.Node])), G.lineAngle(hover.a, hover.b)) : 0;
  put(
    "m-hov",
    segmentLines(
      hover.char,
      hover.width,
      hover.a,
      hover.b,
      both ? ` · ${turn > 0 ? "+" : ""}${fmt(turn, 2)}° from selected` : "",
      hover.moved,
    ),
  );
}

/** The ink of a glyph in the weight on the canvas, where it is seen: a fitted Bold glyph as built. */
function inkOf(k: string): G.Box | null {
  if (k === key) return M.docBounds(doc());
  const at = `${weight}/${k}/${rawView}`;
  let found = inkCache.get(at);
  if (found === undefined) {
    const d = effectiveDoc(weight, k);
    if (!d) return null;
    const fit = rawView ? null : fitFor(weight, k);
    found = M.docBounds(fit ? M.fitDoc(d, fit.sy, fit.ty) : d);
    inkCache.set(at, found);
  }
  return found;
}

const setKeys = (set: M.CompareSet) => [...new Set(font.chars.filter(([cp]) => M.COMPARE_SETS[set].has(cp)).map(([, k]) => k))];
const setsHere = () => (Object.keys(M.COMPARE_SETS) as M.CompareSet[]).filter((s) => setKeys(s).length);

type Measured = { char: string; box: G.Box | null };
/**
 * The widest, narrowest, tallest and shortest glyph of the chosen set, or the ones the person named instead.
 * Null while outlines that are needed are still being read from the font file.
 */
function extremesNow(): { set: M.CompareSet | undefined; found: Partial<Record<M.Extreme, Measured>> } | null {
  const here = setsHere();
  const set = compare.set && here.includes(compare.set) ? compare.set : here[0];
  const keys = set ? setKeys(set) : [];
  const named = M.EXTREMES.flatMap((e) => keyOfCp.get(compare[e]?.codePointAt(0) ?? -1) ?? []);
  const w = weight;
  const unread = [...keys, ...named].filter((k) => !glyphOf(w, k)?.strokes && !outlineCache[w]?.[k]);
  if (unread.length) {
    ensureOutlines(w, unread).then(renderCanvas);
    return null;
  }
  const measured = (k: string, char = String.fromCodePoint(font.chars.find((c) => c[1] === k)?.[0] ?? 0x3f)): Measured => ({
    char,
    box: inkOf(k),
  });
  const found = M.extremesOf(keys.map((k) => measured(k)));
  for (const e of M.EXTREMES) {
    const char = compare[e];
    const k = char ? keyOfCp.get(char.codePointAt(0) as number) : undefined;
    if (char) found[e] = k ? measured(k, char) : { char, box: null };
  }
  return { set, found };
}

const sizeOf = (e: M.Extreme, box: G.Box) => (e === "widest" || e === "narrowest" ? box.x1 - box.x0 : box.y1 - box.y0);
const isMost = (e: M.Extreme) => e === "widest" || e === "tallest";

/** The guide lines of the four: widths placed against this glyph's ink by the ghost ink rule, heights where they stand. */
function extremesMarkup(found: Partial<Record<M.Extreme, Measured>>, ink: G.Box | null, u: number): string {
  let out = "";
  const x1 = view.x + view.w;
  M.EXTREMES.forEach((e, i) => {
    const m = found[e];
    if (!m?.box) return;
    const cls = isMost(e) ? "most" : "least";
    const label = `${e} ${esc(m.char)} · ${fmt(sizeOf(e, m.box))}`;
    if (e === "widest" || e === "narrowest") {
      const dx = G.inkShift(ink, m.box, ghostAlign);
      for (const x of [m.box.x0 + dx, m.box.x1 + dx])
        out += `<line class="x ${cls}" data-x="${e}" x1="${x}" x2="${x}" y1="${view.y}" y2="${view.y + view.h}"/>`;
      out += `<text class="x ${cls}" x="${m.box.x0 + dx + 4 * u}" y="${view.y + (120 + i * 16) * u}" font-size="${11 * u}">${label}</text>`;
    } else {
      for (const y of [m.box.y0, m.box.y1]) out += `<line class="x ${cls}" data-x="${e}" x1="${view.x}" x2="${x1}" y1="${y}" y2="${y}"/>`;
      out += `<text class="x ${cls}" x="${x1 - (e === "tallest" ? 260 : 130) * u}" y="${m.box.y0 - 3 * u}" font-size="${11 * u}">${label}</text>`;
    }
  });
  return out;
}

const offAcross = (v: number) => (v ? `ink ${fmt(Math.abs(v), 2)} ${v > 0 ? "right" : "left"} of the frame` : "centred");
const offDown = (v: number) => (v ? `ink ${fmt(Math.abs(v), 2)} ${v > 0 ? "below" : "above"} the frame` : "centred");

/** The true centre lines of the ink (solid) and of the frame (dashed), each named with its place and the distance apart. */
function centresMarkup(u: number): string {
  const c = M.centresOf(doc(), font.baseline);
  if (!c) return "";
  const [x1, y1] = [view.x + view.w, view.y + view.h];
  let out = "";
  for (const [cls, at] of [
    ["frame", c.frame],
    ["inked", c.ink],
  ] as const) {
    out += `<line class="centre ${cls}" data-c="${cls}-x" x1="${at.x}" x2="${at.x}" y1="${view.y}" y2="${y1}"/>`;
    out += `<line class="centre ${cls}" data-c="${cls}-y" x1="${view.x}" x2="${x1}" y1="${at.y}" y2="${at.y}"/>`;
  }
  const fs = 11 * u;
  out += `<text class="centre inked" x="${c.ink.x + 4 * u}" y="${y1 - 80 * u}" font-size="${fs}">ink centre ${fmt(c.ink.x, 2)}</text>`;
  out += `<text class="centre frame" x="${c.frame.x + 4 * u}" y="${y1 - 64 * u}" font-size="${fs}">frame centre ${fmt(c.frame.x, 2)} · ${offAcross(c.off.x)}</text>`;
  const [upper, lower] = c.ink.y <= c.frame.y ? [-4, 12] : [12, -4];
  out += `<text class="centre inked" x="${view.x + 40 * u}" y="${c.ink.y + upper * u}" font-size="${fs}">ink centre ${fmt(c.ink.y, 2)} · ${offDown(c.off.y)}</text>`;
  out += `<text class="centre frame" x="${view.x + 40 * u}" y="${c.frame.y + lower * u}" font-size="${fs}">frame centre ${fmt(c.frame.y, 2)}</text>`;
  return out;
}

/** The same numbers in the side bar, with the button that centres the ink across. The rows are there with the lines on or off. */
function centresHtml(): string {
  const c = M.centresOf(doc(), font.baseline);
  const row = (name: string, ink: number, frame: number, off: string) =>
    `<div class="note">${name}: ink ${fmt(ink, 2)} · frame ${fmt(frame, 2)} · ${off}</div>`;
  const rows = c
    ? row("Across", c.ink.x, c.frame.x, offAcross(c.off.x)) + row("Up and down", c.ink.y, c.frame.y, offDown(c.off.y))
    : '<div class="note">This glyph has no ink.</div>';
  const why =
    doc().mode === "outline"
      ? "Move the points so the ink sits in the middle of the advance"
      : "Share the two side spaces out so the ink sits in the middle of the advance; the lines and the advance stay";
  return `<div id="centres"><h2>True centres</h2>${rows}<div class="fields"><button type="button" data-a="centre-ink" title="${why}" ${M.centreInk(M.cloneDoc(doc()), snap) ? "" : "disabled"}>Centre the ink across</button></div></div>`;
}

/** The side bar's four rows: which glyph each is, its size, and this glyph's. A box being typed in is left alone. */
function renderCompare(now: ReturnType<typeof extremesNow>) {
  $("extremes-show").classList.toggle("on", showExtremes);
  if (!now) return;
  const sets = setsHere()
    .map(
      (s) =>
        `<button type="button" data-a="compare-set:${s}" class="${s === now.set ? "on" : ""}" aria-pressed="${s === now.set}">${M.COMPARE_SETS[s].label}</button>`,
    )
    .join("");
  if ($("compare-sets").innerHTML !== sets) $("compare-sets").innerHTML = sets;
  const mine = M.docBounds(doc());
  for (const e of M.EXTREMES) {
    const m = now.found[e];
    const box = $<HTMLInputElement>(`cmp-${e}`);
    if (document.activeElement !== box) box.value = m?.char ?? "";
    const size = m?.box ? sizeOf(e, m.box) : null;
    const by = size === null || !mine ? null : sizeOf(e, mine) - size;
    $(`size-${e}`).textContent =
      size === null
        ? m
          ? "not in this font, or empty"
          : "–"
        : `${fmt(size)} units${by === null ? "" : ` · this glyph ${by > 0 ? "+" : ""}${fmt(by)}`}`;
  }
}

/** A label whose line is on the canvas is read whole: one that would run past the right edge is moved back inside it. */
function keepLabelsInside(u: number) {
  const right = view.x + view.w;
  for (const t of svg.querySelectorAll<SVGTextElement>(":scope > text, :scope > .va > text, :scope > .vb > text")) {
    if (Number(t.getAttribute("x")) >= right) continue;
    const box = t.getBBox();
    if (box.x + box.width > right - 4 * u) t.setAttribute("x", `${right - 4 * u - box.width}`);
  }
}

function renderCanvas() {
  const d = docs[weight];
  if (!d) return;
  const u = unit();
  const x0 = view.x;
  const x1 = view.x + view.w;
  const y0 = view.y;
  const y1 = view.y + view.h;
  let out = "";
  const minor = [1, 5, 10, 50, 100, 500, 1000, 5000].find((s) => s / u >= 9) ?? 5000;
  let g1 = "";
  let g2 = "";
  for (let x = Math.ceil(x0 / minor) * minor; x <= x1; x += minor) {
    if (x % (minor * 10) === 0) g2 += `M${x} ${y0}V${y1}`;
    else g1 += `M${x} ${y0}V${y1}`;
  }
  for (let y = Math.ceil(y0 / minor) * minor; y <= y1; y += minor) {
    if (y % (minor * 10) === 0) g2 += `M${x0} ${y}H${x1}`;
    else g1 += `M${x0} ${y}H${x1}`;
  }
  out += `<path class="g1" d="${g1}"/><path class="g2" d="${g2}"/>`;
  const fs = 11 * u;
  font.guides.forEach((g, i) => {
    const y = guideY(g);
    out += `<line class="guide" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>`;
    out += `<text x="${x0 + (38 + (i % 2) * 120) * u}" y="${y - 3 * u}" font-size="${fs}">${esc(g.label)}${y === g.y ? "" : ` · as built ${fmt(y)}`}</text>`;
  });
  for (const g of shownGuides()) {
    const on = g.id === guideSel ? " on" : "";
    const label = `${fmt(g.at, 2)}${g.locked ? " · locked" : ""}${g.glyph ? " · this glyph" : ""}`;
    if (g.axis === "y") {
      out += `<line class="og${on}" data-guide="${g.id}" x1="${x0}" x2="${x1}" y1="${g.at}" y2="${g.at}"/>`;
      out += `<text class="og" x="${x1 - 96 * u}" y="${g.at - 3 * u}" font-size="${fs}">${label}</text>`;
    } else {
      out += `<line class="og${on}" data-guide="${g.id}" x1="${g.at}" x2="${g.at}" y1="${y0}" y2="${y1}"/>`;
      out += `<text class="og" x="${g.at + 4 * u}" y="${y1 - 34 * u}" font-size="${fs}">${label}</text>`;
    }
  }
  if (versus) {
    out += versusMarkup(u);
    if (showRulers) out += rulersMarkup(u, x0, y0, x1, y1);
    svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    svg.innerHTML = out;
    keepLabelsInside(u);
    placeMarkers();
    return renderMeasure(null);
  }
  const metrics = M.docMetrics(d);
  const left = d.mode === "outline" ? 0 : metrics.box ? metrics.box.x0 - d.sides[0] : 0;
  const right = left + metrics.advance;
  out += `<line class="metric" x1="${left}" x2="${left}" y1="${y0}" y2="${y1}"/><line class="metric" x1="${right}" x2="${right}" y1="${y0}" y2="${y1}"/>`;
  out += `<text class="m" x="${left + 4 * u}" y="${y0 + 96 * u}" font-size="${fs}">left edge</text>`;
  out += `<text class="m" x="${right + 4 * u}" y="${y0 + 96 * u}" font-size="${fs}">advance ${metrics.advance}</text>`;

  otherPlaced = null;
  let cursor = right;
  const ink = drag && inkAtDown ? inkAtDown : metrics.box;
  let otherLines = "";
  const ow = otherMode ? otherWeight() : undefined;
  if (ow && docs[ow]) {
    const od = docs[ow] as M.Doc;
    const raw = stored(ow);
    const om = M.docMetrics(raw);
    const dx = otherMode === "over" ? G.inkShift(ink, om.box, ghostAlign) : cursor + om.shift;
    const of = fits[ow];
    otherPlaced = { dx, doc: od, label: `${String.fromCodePoint(Number.parseInt(key, 16))} ${ow}` };
    out += `<g class="other" transform="translate(${dx} 0)">${of ? `<g transform="matrix(1 0 0 ${of.sy} 0 ${of.ty})">${strokesMarkup(raw)}</g>` : strokesMarkup(raw)}</g>`;
    otherLines = `<g class="other" transform="translate(${dx} 0)">${od.strokes.map((s) => `<path class="cl" d="${G.serialisePath(s.contours)}"/>`).join("")}</g>`;
    if (otherMode === "beside") {
      const end = cursor + om.advance;
      out += `<line class="metric" x1="${end}" x2="${end}" y1="${y0}" y2="${y1}"/>`;
      out += `<text class="ow" x="${cursor + 4 * u}" y="${y0 + 128 * u}" font-size="${fs}">${esc(ow)} · advance ${om.advance}</text>`;
      cursor = end;
    } else out += `<text class="ow" x="${left + 4 * u}" y="${y0 + 128 * u}" font-size="${fs}">${esc(ow)} over ${esc(weight)}</text>`;
  }
  ghostPlaced = [];
  for (const { key: k, char: ch } of workingSet()) {
    const gd = k !== key ? effectiveDoc(weight, k) : null;
    if (!gd) continue;
    const gm = M.docMetrics(gd);
    const usual = ghostMode === "behind" ? G.inkShift(ink, gm.box, ghostAlign) : cursor + gm.shift;
    const pinned = locks[k];
    const [dx, dy] = pinned ?? [usual, 0];
    if (ghostMode === "beside") cursor += gm.advance;
    const fit = rawView ? null : fitFor(weight, k);
    const seen = fit ? M.fitDoc(gd, fit.sy, fit.ty) : gd;
    ghostPlaced.push({ char: ch, key: k, dx, dy, usual, doc: seen });
    out += `<g class="ghost${pinned ? " locked" : ""}" transform="translate(${dx} ${dy})">${fit ? `<g transform="matrix(1 0 0 ${fit.sy} 0 ${fit.ty})">${strokesMarkup(gd)}</g>` : strokesMarkup(gd)}`;
    for (const s of seen.strokes) out += `<path class="cl" d="${G.serialisePath(s.contours)}"/>`;
    out += "</g>";
    if (pinned && gm.box)
      out += `<text class="gh" text-anchor="middle" x="${dx + (gm.box.x0 + gm.box.x1) / 2}" y="${dy + gm.box.y1 + 20 * u}" font-size="${fs}">${esc(ch)} · locked</text>`;
    else if (ghostMode === "beside" && gm.box)
      out += `<text class="gh" x="${dx + gm.box.x0}" y="${y0 + 112 * u}" font-size="${fs}">${esc(ch)}</text>`;
  }

  if (showBuilt && d.mode === "skeleton") {
    const o = outlineCache[weight]?.[key];
    const g = glyphOf(weight, key);
    if (o?.d && g) {
      const [sy, ty] = rawView ? (g.fitY ?? [1, 0]) : [1, 0];
      out += `<path class="built" transform="matrix(1 0 0 ${1 / sy} ${-(g.shift ?? 0)} ${-ty / sy})" d="${o.d}"/>`;
    }
  }

  const fit = fits[weight];
  // Held Space shows the letters even when the shape is turned off.
  if (showFill || spaceDown)
    out += fit
      ? `<g class="own" transform="matrix(1 0 0 ${fit.sy} 0 ${fit.ty})">${strokesMarkup(stored())}</g>`
      : strokesMarkup(d).replaceAll('class="ink', 'class="own ink');
  out += otherLines;
  d.strokes.forEach((s, si) => {
    out += `<path class="cl${si === active || d.strokes.length === 1 ? "" : " dim"}" d="${G.serialisePath(s.contours)}"/>`;
  });
  const act = d.strokes[active];
  if (act?.trim)
    for (const [i, y] of act.trim.entries()) {
      out += `<line class="trimline" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>`;
      out += `<text class="t" x="${x1 - 120 * u}" y="${y - 3 * u}" font-size="${fs}">cut ${i ? "bottom" : "top"} ${fmt(y)}</text>`;
    }
  const extremes = showExtremes || panel === "ghosts" ? extremesNow() : null;
  if (showExtremes && extremes) out += extremesMarkup(extremes.found, ink, u);
  if (showCentres) out += centresMarkup(u);
  const from = referenceMark();
  if (from) out += `<path class="refmark" d="M${from[0].x} ${from[0].y}L${from[1].x} ${from[1].y}"/>`;
  const two = pair();
  for (const [i, r] of [sel.first, sel.seg].entries()) {
    const c = r && (i || two) ? contourAt(r) : null;
    if (!r || !c || r.i >= G.segmentCount(c)) continue;
    const [a, b] = G.segmentNodes(c, r.i);
    const mid = G.pointOnSegment(a, b, 0.5);
    out += `<path class="segsel" d="${segPath(a, b)}"/>`;
    out += `<text class="t" x="${mid.x + 10 * u}" y="${mid.y - 8 * u}" font-size="${fs * 1.2}">${two ? `${two.names[i]} ` : ""}${fmt(G.lineAngle(a, b))}°</text>`;
  }
  const loose = looseNodes();
  if (loose.length === 2) {
    const [a, b] = loose as [G.Node, G.Node];
    out += `<path class="measure" d="M${a.x} ${a.y}L${b.x} ${b.y}"/>`;
    out += `<text class="t" x="${(a.x + b.x) / 2 + 10 * u}" y="${(a.y + b.y) / 2 - 8 * u}" font-size="${fs * 1.2}">${fmt(G.dist(a, b))}</text>`;
  }
  const hover = findHover();
  hoverId = hover?.id ?? "";
  if (hover?.point) out += `<circle class="hover" cx="${hover.a.x + hover.dx}" cy="${hover.a.y + hover.dy}" r="${7 * u}"/>`;
  else if (hover) {
    const mid = G.pointOnSegment(hover.a, hover.b, 0.5);
    out += `<g transform="translate(${hover.dx} ${hover.dy})"><path class="hover" d="${segPath(hover.a, hover.b)}"/>`;
    out += `<text class="hv" x="${mid.x + 10 * u}" y="${mid.y + 16 * u}" font-size="${fs * 1.2}">${fmt(G.lineAngle(hover.a, hover.b))}°</text></g>`;
  }
  const r = 4 * u;
  let handles = "";
  let points = "";
  d.strokes.forEach((s, si) => {
    s.contours.forEach((c, ci) => {
      c.nodes.forEach((n, ni) => {
        const ref = { s: si, c: ci, n: ni };
        const isSel = sel.nodes.some((q) => sameRef(q, ref));
        if (handleShown(ref))
          for (const which of ["in", "out"] as const) {
            const h = n[which];
            if (!h) continue;
            const hs = sel.handle && sameRef(sel.handle, ref) && sel.handle.which === which;
            handles += `<line class="hl" x1="${n.x}" y1="${n.y}" x2="${h.x}" y2="${h.y}"/><circle class="h${hs ? " sel" : ""}" cx="${h.x}" cy="${h.y}" r="${r * 0.85}"/>`;
          }
        const cls = `pt${isSel ? " sel" : ""}${n.locked ? " lock" : ""}`;
        if (n.locked)
          points += `<path class="shackle" d="M${n.x - r * 0.6} ${n.y - r}v${-r * 0.8}a${r * 0.6} ${r * 0.6} 0 0 1 ${r * 1.2} 0v${r * 0.8}"/>`;
        points += n.smooth
          ? `<circle class="${cls}" cx="${n.x}" cy="${n.y}" r="${r * 1.15}"/>`
          : `<rect class="${cls}" x="${n.x - r}" y="${n.y - r}" width="${2 * r}" height="${2 * r}"/>`;
      });
    });
  });
  out += marksMarkup(u) + handles + points;
  if (drag?.kind === "marquee") {
    const m = drag;
    out += `<rect class="marquee" x="${Math.min(m.start.x, m.end.x)}" y="${Math.min(m.start.y, m.end.y)}" width="${Math.abs(m.end.x - m.start.x)}" height="${Math.abs(m.end.y - m.start.y)}"/>`;
  }
  if (showRulers) out += rulersMarkup(u, x0, y0, x1, y1);
  // While Space is held only the letters are seen, filled, so that shapes and weights are judged without the workings.
  svg.classList.toggle("filled", spaceDown);
  svg.classList.toggle("behind", ghostMode === "behind");
  svg.classList.toggle("over", otherMode === "over");
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
  svg.innerHTML = out;
  keepLabelsInside(u);
  placeMarkers();
  renderMeasure(hover);
  renderCompare(extremes);
}

function renderPreview() {
  const text = $<HTMLInputElement>("preview-text").value;
  const rows = font.weights;
  const rowH = font.upm * 1.25;
  const top = -font.upm * 0.16;
  let out = "";
  let widest = 0;
  const missing: Record<string, string[]> = {};
  rows.forEach((w, ri) => {
    let x = font.upm * 1.1;
    let part = "";
    for (const ch of text) {
      const k = keyOfCp.get(ch.codePointAt(0) as number);
      if (!k) {
        x += font.upm * 0.3;
        continue;
      }
      const gd = effectiveDoc(w, k);
      if (!gd) {
        missing[w] ??= [];
        missing[w].push(k);
        continue;
      }
      const m = M.docMetrics(gd);
      const fit = fitFor(w, k);
      // A box behind each letter: it opens that letter, and shows which one is open.
      if (ch.trim())
        part += `<rect class="pick${k === key && w === weight ? " on" : ""}" data-k="${k}" data-w="${esc(w)}" x="${x}" y="${top}" width="${m.advance}" height="${rowH}"><title>Edit ${esc(ch)}</title></rect>`;
      part += `<g transform="translate(${x + m.shift} 0)${fit ? ` matrix(1 0 0 ${fit.sy} 0 ${fit.ty})` : ""}">${strokesMarkup(gd)}</g>`;
      x += m.advance;
    }
    out += `<g transform="translate(0 ${ri * rowH})"><text x="0" y="${font.baseline}" style="font-size:${font.upm * 0.26}px">${esc(w)}</text>${part}</g>`;
    widest = Math.max(widest, x);
  });
  const p = $("preview") as unknown as SVGSVGElement;
  const height = rows.length * rowH;
  p.setAttribute("viewBox", `0 ${top} ${widest} ${height}`);
  p.style.width = `${(widest / height) * 92}px`;
  p.innerHTML = out;
  const wanted = Object.entries(missing);
  if (wanted.length) Promise.all(wanted.map(([w, keys]) => ensureOutlines(w, keys))).then(renderPreview);
}

/** What a symbol was last drawn from, so an unchanged one is left alone: nothing for a character with no saved work. */
const drawnFrom = (k: string) => (k === key && dirty ? null : (edits[`${k}-${weight}`]?.savedAt ?? ""));

/** A character in a line of text: drawn from the work on it when there is any, else from the built font file. */
function symbol(k: string, char: string): string {
  const d = drawnFrom(k) === "" ? null : effectiveDoc(weight, k);
  if (!d) return esc(char);
  const m = M.docMetrics(d);
  const fit = fitFor(weight, k);
  const size = `width:${m.advance / font.upm}em;height:${font.baseline / font.upm}em`;
  return `<svg class="symbol" viewBox="0 0 ${m.advance} ${font.baseline}" style="${size}" aria-hidden="true"><g transform="translate(${m.shift} 0)${fit ? ` matrix(1 0 0 ${fit.sy} 0 ${fit.ty})` : ""}">${strokesMarkup(d)}</g></svg><span class="spoken">${esc(char)}</span>`;
}

/** A side space or advance box: text, so that a sum or =n can be typed in it. */
function spaceField(k: string, label: string, value: number | string, attrs = ""): string {
  return `<label>${label}<input type="text" inputmode="decimal" autocomplete="off" class="space" data-k="${k}" value="${value}" title="A number, a sum such as 62+10 or +10, or =n for the same as n (=n+10). Up and down arrows step by 1, with Shift by 10." ${attrs}/></label>`;
}

function numField(k: string, label: string, value: number | string, attrs = ""): string {
  return `<label>${label}<input type="number" step="any" data-k="${k}" value="${value}" ${attrs}/></label>`;
}

function alignRow(): string {
  const names: [G.Alignment, string, string][] = [
    ["top", "Top", "Give the selected points the height of the highest one"],
    ["middle", "Middle", "Give the selected points the height halfway between the highest and the lowest"],
    ["bottom", "Bottom", "Give the selected points the height of the lowest one"],
    ["left", "Left", "Put the selected points under the leftmost one"],
    ["centre", "Centre", "Put the selected points halfway between the leftmost and the rightmost"],
    ["right", "Right", "Put the selected points under the rightmost one"],
  ];
  return `<div class="fields">Align<div class="group tight">${names.map(([how, label, title]) => `<button type="button" data-a="align:${how}" title="${title}">${label}</button>`).join("")}</div></div>`;
}

function lockButtons(): string {
  const nodes = sel.nodes.map(nodeAt);
  const locked = nodes.filter((n) => n.locked).length;
  const lock = `<button type="button" data-a="lock" title="Keep the selected points where they are; their handles can still be moved (L)">Lock</button>`;
  const unlock = `<button type="button" data-a="unlock" title="Let the selected points move again (L)">Unlock</button>`;
  return `${locked < nodes.length ? lock : ""}${locked ? unlock : ""}`;
}

/** The two ends of the selected line as [the one that stays, the one that moves]; a locked end is the one that stays. */
function segmentEnds(): [G.Node, G.Node] | null {
  if (!sel.seg) return null;
  const ends = G.turnEnds(...G.segmentNodes(contourAt(sel.seg), sel.seg.i), pivotEnd);
  if (!ends) say("Both ends of this line are locked: unlock one to turn or resize it.");
  return ends;
}

/** The panel for two selected lines: which end of each stays, and the buttons that give them one angle. */
function pairHtml(two: NonNullable<ReturnType<typeof pair>>): string {
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);
  const stuck = two.ends.map((e, i) => !G.turnEnds(...e, i ? pivotEnd : pivotFirst));
  const stays = (i: 0 | 1) => {
    const [a, b] = two.ends[i];
    const end = i ? pivotEnd : pivotFirst;
    const pre = i ? "pivot" : "pivot1";
    const at = (n: G.Node) => `${fmt(n.x)}, ${fmt(n.y)}${n.locked ? " (locked)" : ""}`;
    return `<div class="fields">${cap(two.names[i])} line turns about its <div class="group"><button type="button" data-a="${pre}-start" class="${end ? "" : "on"}" title="${at(a)}">start</button><button type="button" data-a="${pre}-end" class="${end ? "on" : ""}" title="${at(b)}">end</button></div></div>`;
  };
  const use = (i: 0 | 1) => {
    const turns = i ? 0 : 1;
    const why = stuck[turns]
      ? `The ${two.names[turns]} line is locked at both ends, so it cannot turn`
      : `Turn the ${two.names[turns]} line to the ${two.names[i]} line's angle`;
    return `<button type="button" data-a="same:${i ? "second" : "first"}" title="${why}" ${stuck[turns] ? "disabled" : ""}>Use ${two.names[i]}'s angle</button>`;
  };
  const order: (0 | 1)[] = two.names[0] === "left" || two.names[0] === "upper" ? [0, 1] : [1, 0];
  const both = stuck[0] || stuck[1];
  let out = `<div><b>Two lines</b> · ${two.ends.some((e) => !G.isLine(...e)) ? "curves are measured end to end" : "shift-click a line to change the pair"}</div>`;
  out += stays(order[0] as 0 | 1) + stays(order[1] as 0 | 1);
  out += `<div class="fields"><div class="group">${use(order[0] as 0 | 1)}${use(order[1] as 0 | 1)}<button type="button" data-a="same:average" title="${both ? "A line locked at both ends cannot turn" : "Turn both lines to the angle halfway between them"}" ${both ? "disabled" : ""}>Average</button></div></div>`;
  out += `<div class="fields"><label title="For two sides that lean opposite ways, as in A or V: the same means the same lean about the upright"><input type="checkbox" data-k="mirrored" ${mirrored ? "checked" : ""}/>Mirrored</label><button type="button" data-a="use-ref" title="Take the ${two.names[1]} line's angle as the reference angle">Use as reference</button></div>`;
  if (both) out += `<div class="note">The ${two.names[stuck[0] ? 0 : 1]} line is locked at both ends: unlock one end to turn it.</div>`;
  out += `<div class="fields">End points ${lockButtons()}</div>`;
  return out + alignRow();
}

const SHAPE_BUTTON =
  '<button type="button" data-a="del-shape" title="Delete all of the shape or line the selection is part of (Shift and Delete)">Delete whole shape</button>';

function selectionHtml(): string {
  const d = doc();
  const two = pair();
  if (two) return pairHtml(two);
  if (sel.seg && contourAt(sel.seg) && sel.seg.i < G.segmentCount(contourAt(sel.seg))) {
    const [a, b] = G.segmentNodes(contourAt(sel.seg), sel.seg.i);
    const line = G.isLine(a, b);
    let out = `<div><b>${line ? "Straight line" : "Curve"}</b> from ${fmt(a.x)}, ${fmt(a.y)} to ${fmt(b.x)}, ${fmt(b.y)}</div>`;
    out += `<div class="fields">${numField("seg-a", line ? "Angle °" : "Angle ° (end to end)", fmt(G.lineAngle(a, b), 2))}${numField("seg-l", "Length", fmt(G.dist(a, b), 2))}</div>`;
    if (!line) {
      const t0 = G.tangentOnSegment(a, b, 0);
      const t1 = G.tangentOnSegment(a, b, 1);
      out += `<div class="note">Leaves at ${fmt(G.lineAngle({ x: 0, y: 0 }, t0), 1)}°, arrives at ${fmt(G.lineAngle({ x: 0, y: 0 }, t1), 1)}°. Click a point to type its handle angles.</div>`;
    }
    out += `<div class="fields">Typing moves the <div class="group"><button type="button" data-a="pivot-start" class="${pivotEnd ? "" : "on"}">end point</button><button type="button" data-a="pivot-end" class="${pivotEnd ? "on" : ""}">start point</button></div></div>`;
    out += `<div class="fields"><button type="button" data-a="line" ${line ? "disabled" : ""}>Make straight</button><button type="button" data-a="curve" ${line ? "" : "disabled"}>Make curved</button><button type="button" data-a="add-mid">Add a point</button></div>`;
    out += `<div class="note">0° is level, 90° is upright; angles run 0 to 180.</div>`;
    out += `<div class="fields">End points${a.locked || b.locked ? ` (${a.locked && b.locked ? "both" : "one"} locked)` : ""} ${lockButtons()}${SHAPE_BUTTON}</div>`;
    out += alignRow();
    return out;
  }
  if (sel.nodes.length === 1) {
    const n = nodeAt(sel.nodes[0] as Ref);
    if (!n) return "";
    const held = n.locked ? 'readonly title="Locked: unlock the point to move it"' : "";
    let out = `<div class="fields">${numField("x", "X", fmt(n.x, 2), held)}${numField("y", "Y", fmt(n.y, 2), held)}<div class="group"><button type="button" data-a="corner" class="${n.smooth ? "" : "on"}">Corner</button><button type="button" data-a="smooth" class="${n.smooth ? "on" : ""}">Smooth</button></div></div>`;
    for (const which of ["in", "out"] as const) {
      const h = n[which];
      if (!h) continue;
      out += `<div class="fields"><b>${which === "in" ? "Handle in" : "Handle out"}</b>${numField(`${which}-a`, "Angle °", fmt(G.lineAngle(n, h), 2))}${numField(`${which}-l`, "Length", fmt(G.dist(n, h), 2))}</div>`;
    }
    const evenable = G.canEven(n);
    const why = evenable
      ? `Give both handles the length of the ${sel.handle ? "selected" : "longer"} one`
      : "Only for a smooth point with two handles";
    out += `<div class="fields" title="${why}"><button type="button" data-a="even" ${evenable ? "" : "disabled"}>Even handles</button><label><input type="checkbox" data-k="keep-even" ${n.even ? "checked" : ""} ${evenable ? "" : "disabled"}/>Keep handles even</label></div>`;
    out += `<div class="fields"><button type="button" data-a="del" ${n.locked ? "disabled" : ""}>Delete point</button>${SHAPE_BUTTON}${lockButtons()}${n.locked ? '<span class="note">Locked: only its handles move.</span>' : ""}</div>`;
    return out;
  }
  if (sel.nodes.length > 1) {
    let out = `<div class="fields"><b>${sel.nodes.length} points</b><button type="button" data-a="del">Delete points</button>${SHAPE_BUTTON}${lockButtons()}</div>`;
    const loose = looseNodes();
    if (loose.length === 2) {
      const [a, b] = loose as [G.Node, G.Node];
      const g = G.gap(a, b);
      const held = b.locked
        ? 'readonly title="The point selected last is locked: unlock it to move it"'
        : 'title="From the first selected point to the one selected last; typing moves the last one"';
      out += `<div class="fields">${numField("gap-x", "Across", fmt(g.across, 2), held)}${numField("gap-y", "Down", fmt(g.down, 2), held)}</div>`;
    }
    return out + alignRow();
  }
  return `<div class="note">Click a point, a handle or a line${d.strokes.length ? "" : " (this glyph is empty: use the Pen or paste a path)"}. Drag across empty space to select several points.</div>`;
}

function renderInspector() {
  const d = docs[weight];
  if (!d) return;
  const keep = (document.activeElement as HTMLElement | null)?.dataset?.k;
  const cps = font.chars.filter((c) => c[1] === key).map((c) => c[0]);
  const own = Number.parseInt(key, 16);
  const also = cps.filter((c) => c !== own);
  const m = M.docMetrics(d);
  let info = `<div class="row"><div class="big" style="font-family:'${fontFamily(weight)}'">${symbol(key, String.fromCodePoint(own))}</div><div><b>U+${key}</b> · ${esc(font.name)} ${esc(weight)} · ${d.mode === "skeleton" ? "centre lines" : "outline"}`;
  if (also.length)
    info += `<div class="note">Also used for ${also
      .slice(0, 6)
      .map((c) => `${esc(String.fromCodePoint(c))} U+${hex(c)}`)
      .join(", ")}${also.length > 6 ? "…" : ""}</div>`;
  info += "</div></div>";
  if (d.mode === "skeleton") {
    info += `<div class="fields">${spaceField("side-l", "Left space", d.sides[0])}${spaceField("side-r", "Right space", d.sides[1])}</div>`;
    info += `<div class="fields">${spaceField("advance", "Advance", d.advance ?? "", `placeholder="${m.advance} auto"`)}<span class="note">empty = from the shape</span></div>`;
    if (d.strokes.some((s) => s.m))
      info += `<div class="note">The font script scales, flips or reuses these lines from another glyph. The saved file also gives each line mapped back to the script's own coordinates (sourceD).</div>`;
    const fit = fitFor(weight, key);
    if (fit && Math.abs(fit.sy - 1) > 0.0005)
      info += `<div class="note">${rawView ? "Shown before the height fit: the build" : "Shown as built: the build"} fits this Bold glyph to Regular's height (× ${fmt(fit.sy, 3)})${rawView ? "." : "; the path boxes keep the script's own heights."}</div>`;
  } else {
    info += `<div class="fields">${spaceField("advance", "Advance", d.advance ?? 0)}</div>`;
  }
  $("glyph-info").innerHTML = info + centresHtml();
  renderLocks();
  $("versions").innerHTML = (versus ? "" : versionsHtml()) + compareHtml();
  $("sel").innerHTML = selectionHtml();

  const canApply = Boolean(reference && (sel.seg || sel.handle));
  $("ref").innerHTML =
    `<div>${reference ? `<b>${fmt(reference.angle, 2)}°</b> from ${esc(reference.label)}` : '<span class="note">None yet. Click a line of a ghost glyph, or select a line here and press "Use selected".</span>'}</div>` +
    `<div class="fields"><button type="button" data-a="use-ref" ${sel.seg ? "" : "disabled"}>Use selected</button><button type="button" data-a="apply-ref" ${canApply ? "" : "disabled"}>Apply to selected ${sel.handle ? "handle" : "line"}</button></div>`;

  $("strokes-title").textContent = d.mode === "skeleton" ? "Lines and stroke widths" : "Outline";
  let st = "";
  const raw = stored();
  d.strokes.forEach((s, i) => {
    st += `<div class="stroke${i === active ? " on" : ""}"><div class="fields">`;
    if (d.mode === "skeleton") {
      st += `<button type="button" data-a="stroke:${i}" class="${i === active ? "on" : ""}">Line ${i + 1}</button>`;
      st += numField(`w:${i}`, "Width", s.width, 'min="0"');
      if (isBold(weight) && s.weight && s.width !== s.weight)
        st += `<span class="note">${s.weight} × ${fmt(s.gain ?? s.width / s.weight, 3)}</span>`;
      st += `</div><div class="fields"><label><input type="checkbox" data-k="trim:${i}" ${s.trim ? "checked" : ""}/>Cut flat at</label>`;
      if (s.trim)
        st += `${numField(`t0:${i}`, "top", fmt(s.trim[0], 2), 'class="narrow"')}${numField(`t1:${i}`, "bottom", fmt(s.trim[1], 2), 'class="narrow"')}`;
      st += `</div><div class="fields"><button type="button" data-a="del-stroke:${i}" title="Delete this line">Delete line</button>`;
    }
    st += `<button type="button" data-a="copy:${i}">Copy path</button></div>`;
    st += `<textarea data-k="d:${i}" rows="${d.mode === "skeleton" ? 3 : 4}" spellcheck="false" aria-label="Path of line ${i + 1}">${esc(G.serialisePath(raw.strokes[i]?.contours ?? []))}</textarea></div>`;
  });
  st += `<div class="fields">${d.mode === "skeleton" ? '<button type="button" data-a="new-stroke">New line (pen)</button>' : ""}<button type="button" data-a="paste">Paste a path…</button>${d.strokes.length > 1 ? '<button type="button" data-a="copy-all">Copy all</button>' : ""}</div>`;
  $("strokes").innerHTML = st;
  if (keep) (document.querySelector(`#right [data-k="${keep}"]`) as HTMLElement | null)?.focus();
  renderGuides();
}

const stateOf = (k: string) => M.glyphState(font.weights.map((w) => edits[`${k}-${w}`]));
/** Confirmed in one weight while another weight is not. */
const halfConfirmed = (k: string) =>
  M.unconfirmedWeights(
    font.weights.map((w) => edits[`${k}-${w}`]),
    font.weights,
  ).length > 0;

/** One part of the side bar is shown at a time; the rows for the selected and the pointed-at piece stay above them all. */
function showPanel() {
  for (const p of PANELS) {
    $(`panel-${p}`).hidden = p !== panel;
    $(`tab-${p}`).classList.toggle("on", p === panel);
    $(`tab-${p}`).setAttribute("aria-selected", String(p === panel));
  }
}

function renderChrome() {
  if (!key) return;
  for (const b of $("weights").querySelectorAll("button")) b.classList.toggle("on", b.dataset.w === weight);
  $("tool-select").classList.toggle("on", tool === "select");
  $("tool-pen").classList.toggle("on", tool === "pen");
  $("view-fill").classList.toggle("on", showFill);
  $("view-built").classList.toggle("on", showBuilt);
  $("view-built").hidden = font.mode !== "skeleton";
  $("raw-view").hidden = font.mode !== "skeleton" || !font.weights.some(isBold);
  $("raw-view").classList.toggle("on", rawView);
  $("view-rulers").classList.toggle("on", showRulers);
  $("view-centres").classList.toggle("on", showCentres);
  $("view-marks").classList.toggle("on", showMarks);
  $("view-marks").hidden = font.mode !== "skeleton";
  renderGuides();
  $("view-snap").classList.toggle("on", snap);
  $("ghost-behind").classList.toggle("on", ghostMode === "behind");
  $("ghost-beside").classList.toggle("on", ghostMode === "beside");
  for (const b of $("ghost-align").querySelectorAll("button")) {
    b.classList.toggle("on", b.dataset.a === `ghost-align:${ghostAlign}`);
    b.disabled = ghostMode !== "behind" && otherMode !== "over" && !showExtremes && !versus;
  }
  $<HTMLButtonElement>("undo").disabled = !undoStack.length;
  $<HTMLButtonElement>("redo").disabled = !redoStack.length;
  $<HTMLInputElement>("linked").checked = linked;
  $("link-wrap").hidden = font.weights.length < 2;
  const edited = font.weights.some((w) => edits[`${key}-${w}`]);
  $<HTMLButtonElement>("revert").disabled = !edited && !dirty;
  const s = docs[weight] ? standing() : null;
  $<HTMLButtonElement>("confirm").disabled = !s || s.state === "confirmed" || s.state === "untouched";
  $("confirm").classList.toggle("done", s?.state === "confirmed");
  $("confirm").title =
    s?.state === "confirmed"
      ? `“${s.chosen?.name}” is confirmed as final for the font, and the canvas shows it`
      : "Mark the shape on the canvas as final for the font. It is saved as a version (a tag) first.";
  svg.classList.toggle("pen", tool === "pen");
  svg.classList.toggle("pan", spaceDown);
  const own = Number.parseInt(key, 16);
  const stand =
    s?.state === "confirmed"
      ? `confirmed “${s.chosen?.name}”`
      : s?.state === "changed"
        ? `changed since “${s.chosen?.name}” was confirmed`
        : s?.state === "draft"
          ? "draft"
          : "";
  const apart = weightsNow();
  $("glyph-title").textContent =
    `${String.fromCodePoint(own)}  U+${key}  ·  ${font.name} ${weight}${stand ? `  ·  ${stand}` : ""}${apart && apart.state !== "in step" ? "  ·  weights differ" : ""}`;
  const ow = otherWeight();
  $("other").innerHTML = ow
    ? `<span>${esc(ow)}</span>${(["over", "beside"] as const).map((m) => `<button type="button" data-other="${m}" class="${otherMode === m ? "on" : ""}" title="Show this glyph in ${esc(ow)} ${m === "over" ? "over the one being edited" : "beside the one being edited"}; click again to hide it. It is only shown: ${esc(ow)} is edited after W.">${m === "over" ? "Over" : "Beside"}</button>`).join("")}`
    : "";
  const moved = movedWeights(key);
  $("moved").hidden = !moved.length || Boolean(versus);
  $("moved-text").textContent = moved.length
    ? `The font's own ${moved.join(" and ")} drawing of this glyph changed after your draft began.`
    : "";
  const set = workingSet();
  $("set").style.fontFamily = `'${fontFamily(weight)}', system-ui`;
  $("set").innerHTML =
    set.length > 1
      ? `<kbd>[</kbd>${set.map((m) => `<button type="button" data-step="${m.key}" class="${m.key === key ? "on" : ""}" title="${locks[m.key] && m.key !== key ? `${esc(m.char)} is a locked reference: unlock it in the Ghosts tab to edit it` : `Edit ${esc(m.char)}; the others stay as ghosts`}">${symbol(m.key, m.char)}${locks[m.key] && m.key !== key ? "<small> locked</small>" : ""}</button>`).join("")}<kbd>]</kbd>`
      : "";
  const chip = $("set").querySelector(".on")?.getBoundingClientRect();
  const strip = $("set").getBoundingClientRect();
  if (chip && chip.left < strip.left) $("set").scrollLeft -= strip.left - chip.left;
  else if (chip && chip.right > strip.right) $("set").scrollLeft += chip.right - strip.right;
  for (const c of $("grid").querySelectorAll<HTMLElement>(".cell")) {
    const state = stateOf(c.dataset.key as string);
    const from = drawnFrom(c.dataset.key as string);
    const stamp = from ? `${weight} ${from}` : from;
    if (stamp === null || c.dataset.drawn !== stamp) {
      const face = c.firstElementChild as HTMLElement;
      face.innerHTML = symbol(c.dataset.key as string, face.textContent as string);
      c.dataset.drawn = stamp ?? "now";
    }
    c.classList.toggle("on", c.dataset.key === key);
    c.classList.toggle("edited", state === "draft" || state === "changed");
    c.classList.toggle("confirmed", state === "confirmed" || state === "changed");
    c.classList.toggle("half", halfConfirmed(c.dataset.key as string));
    c.classList.toggle("differ", weightsDiffer(c.dataset.key as string));
    const stale = movedWeights(c.dataset.key as string).length > 0;
    c.classList.toggle("moved", stale);
    c.title = `${c.title.split(" · ")[0]}${stale ? " · the font's drawing changed after your draft began" : ""}`;
  }
  lockForVersus();
}

function renderAll() {
  renderCanvas();
  renderInspector();
  renderPreview();
  renderChrome();
}

const snapshot = () => JSON.stringify({ docs, linked, active, fits });

function pushUndo(before = snapshot()) {
  undoStack.push(before);
  if (undoStack.length > 300) undoStack.shift();
  redoStack = [];
}

function restore(s: string) {
  const v = JSON.parse(s);
  docs = v.docs;
  fits = v.fits ?? {};
  linked = v.linked;
  active = v.active;
  sel = { nodes: [], seg: null, handle: null };
  pen = null;
  settle();
  remember();
  markDirty();
  renderAll();
}

function markDirty() {
  dirty = true;
  spaceRequest++;
  if (!drag && filter === "To check") renderGrid();
  setStatus("Saving…");
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 350);
}

/** Call after every change to the current glyph. */
function touch() {
  const d = doc();
  if (active >= d.strokes.length) active = Math.max(0, d.strokes.length - 1);
  if (drag) copyToLinked();
  else finishEdit();
  markDirty();
  renderAll();
}

async function saveNow(note?: string, closing = false) {
  clearTimeout(saveTimer);
  if (!closing) {
    while (saving) await saving;
  }
  if (!dirty) return;
  dirty = false;
  const k = key;
  const own = Number.parseInt(k, 16);
  const stamp = new Date().toISOString();
  const jobs: Promise<unknown>[] = [];
  const files: Record<string, M.EditFile> = {};
  const partner = font.pairs[k];
  for (const w of font.weights) {
    const o = originals[w];
    if (!docs[w] || !o) continue;
    const d = stored(w);
    const unchanged = JSON.stringify(M.docToVersion(d)) === JSON.stringify(M.docToVersion(o));
    const v = versions[w];
    const id = `${k}-${w}`;
    if (unchanged && !edits[id] && !writing[id] && !v?.tags.length) continue;
    const file = M.docToEdit(
      d,
      o,
      {
        font: font.id,
        weight: w,
        codepoint: k,
        char: String.fromCodePoint(own),
        linked,
        space: { unitsPerEm: font.upm, baseline: font.baseline, yDown: true },
      },
      stamp,
      {
        original: edits[id]?.original,
        keptOver: edits[id]?.keptOver,
        tags: v?.tags,
        chosen: v?.chosen ?? undefined,
      },
    );
    const glyph = partner ? glyphOf(w, k) : undefined;
    files[id] = inSource(file, glyph);
    jobs.push(send("PUT", editUrl(k, w), JSON.stringify(files[id])));
  }
  writing = files;
  saving = Promise.allSettled(jobs).then((results) => {
    if (writing !== files) return;
    Object.keys(files).forEach((id, i) => {
      if (results[i]?.status !== "fulfilled") return;
      const file = files[id] as M.EditFile;
      edits[id] = file;
      marked.delete(`${file.weight}/${k}`);
    });
    differs.delete(k);
    if (["Draft", "Confirmed", "Differ"].includes(filter)) renderGrid();
    const failed = results.find((r) => r.status === "rejected");
    if (failed?.status === "rejected") {
      dirty = true;
      setStatus(`Could not save: ${failed.reason.message}`);
      return;
    }
    if (jobs.length && partner && pendingPairs.delete(k)) {
      const small = String.fromCodePoint(Number.parseInt(partner, 16));
      note = `${note ?? "Saved"} · ${String.fromCodePoint(own)} and ${small} now have the same edits and versions`;
    }
    if (!dirty) setStatus(jobs.length ? `${note ?? `Saved ${new Date().toLocaleTimeString()}`} · ${fileOf(k, weight)}` : "");
  });
  try {
    await saving;
  } finally {
    if (writing === files) {
      writing = {};
      saving = null;
    }
  }
  renderChrome();
}

const besideGhosts = () => ghostMode === "beside" && ghostText.trim() !== "";

function edges(): { left: number; advance: number; box: G.Box | null } {
  const d = doc();
  const m = M.docMetrics(d);
  return { left: d.mode === "outline" ? 0 : m.box ? m.box.x0 - d.sides[0] : 0, advance: m.advance, box: m.box };
}

/** The x that stays at one place on screen from character to character: the left edge, or the middle of the advance. */
function anchorX(): number {
  const e = edges();
  return besideGhosts() ? e.left : e.left + e.advance / 2;
}

/**
 * The font's own view: the same scale and guide heights for every character and weight.
 * It runs from 36% of the cap height above the cap line to 27% below the baseline.
 */
function fitView() {
  const above = font.baseline * 0.36;
  const vh = font.baseline * 1.27 + above;
  const vw = (vh * svg.clientWidth) / Math.max(1, svg.clientHeight);
  const pad = vh * 0.05;
  const e = edges();
  const leftFirst = besideGhosts() || e.advance + pad * 2 > vw;
  view = { x: leftFirst ? e.left - pad : e.left + e.advance / 2 - vw / 2, y: -above, w: vw, h: vh };
  handView = false;
  rememberView();
}

/** A view set by hand is kept for the font across reloads; the font's own view is the default and is not stored. */
function rememberView() {
  if (versus) return;
  const id = `moji-view-${font.id}`;
  if (handView) localStorage.setItem(id, JSON.stringify({ dx: view.x - anchorX(), y: view.y, w: view.w }));
  else localStorage.removeItem(id);
}

function fitGlyph() {
  const e = edges();
  let box: G.Box = { x0: e.left, y0: 0, x1: e.left + Math.max(e.advance, font.upm * 0.3), y1: font.baseline };
  box = G.unionBox(box, e.box) as G.Box;
  const pad = font.upm * 0.16;
  const w = box.x1 - box.x0 + pad * 2;
  const h = box.y1 - box.y0 + pad * 2;
  const aspect = svg.clientWidth / Math.max(1, svg.clientHeight);
  const vw = Math.max(w, h * aspect);
  const vh = vw / aspect;
  view = { x: (box.x0 + box.x1) / 2 - vw / 2, y: (box.y0 + box.y1) / 2 - vh / 2, w: vw, h: vh };
  handView = true;
  rememberView();
}

function zoom(factor: number, at?: G.Pt) {
  const c = at ?? { x: view.x + view.w / 2, y: view.y + view.h / 2 };
  const w = Math.min(font.upm * 40, Math.max(font.upm * 0.02, view.w * factor));
  const f = w / view.w;
  view = { x: c.x - (c.x - view.x) * f, y: c.y - (c.y - view.y) * f, w, h: view.h * f };
  handView = true;
  rememberView();
  renderCanvas();
}

const tagWeights = () => (linked ? font.weights.filter((w) => docs[w] && versions[w]) : [weight]);
const pickedTag = () => (picked.startsWith("tag:") ? versions[weight]?.tags.find((t) => t.name === picked.slice(4)) : undefined);

/** Where the glyph on the canvas stands: "" untouched, or draft, confirmed, changed. */
function standing(): { state: M.GlyphState; chosen?: M.Tag; same?: M.Tag; original: boolean } {
  const v = versions[weight];
  const cur = M.docToVersion(stored());
  const chosen = v?.tags.find((t) => t.name === v.chosen);
  const same = v?.tags.find((t) => M.sameShape(t, cur));
  const original = Boolean(originals[weight] && M.sameShape(M.docToVersion(originals[weight]), cur));
  const touched = dirty || Boolean(v?.tags.length) || font.weights.some((w) => edits[`${key}-${w}`]);
  const state = chosen ? (M.sameShape(chosen, cur) ? "confirmed" : "changed") : touched ? "draft" : "untouched";
  return { state, chosen, same, original };
}

function versionsChanged(note: string) {
  dirty = true;
  renderAll();
  saveNow(note);
}

function addTag(name: string, confirmed: boolean): boolean {
  const ws = tagWeights();
  if (!name || name.length > 40) {
    say("A version's name is 1 to 40 characters.");
    return false;
  }
  if (ws.some((w) => versions[w]?.tags.some((t) => t.name === name))) {
    say(`There is already a version named “${name}”. Type another name.`);
    return false;
  }
  const at = new Date().toISOString();
  for (const w of ws) {
    const v = versions[w] as (typeof versions)[string];
    v.tags.push({ name, at, ...M.docToVersion(stored(w)) });
    if (confirmed) v.chosen = name;
  }
  tagName = "";
  versionsChanged(confirmed ? `Tagged “${name}” and confirmed` : `Tagged “${name}”`);
  return true;
}

const freeName = () => M.nextTagName(Object.values(versions).map((v) => v.tags));

/** Makes a tag the one that is final for the font, or with null takes that mark off the named tag. */
function choose(name: string, on: boolean) {
  for (const w of tagWeights()) {
    const v = versions[w] as (typeof versions)[string];
    if (on && v.tags.some((t) => t.name === name)) v.chosen = name;
    if (!on && v.chosen === name) v.chosen = null;
  }
  versionsChanged(on ? `Confirmed “${name}”` : `“${name}” is no longer confirmed`);
}

/**
 * Confirm the shape on the canvas as final for the font, tagged first when no tag holds it yet. When another weight
 * would be left without a confirmed version of that name, this asks whether to confirm it too.
 */
async function confirmNow(typed = "") {
  const s = standing();
  if (s.state === "confirmed") return;
  const name = s.same?.name ?? (typed || tagName.trim() || freeName());
  const mine = tagWeights();
  const behind = font.weights.filter((w) => {
    const v = versions[w];
    if (mine.includes(w) || !docs[w] || !v) return false;
    const held = v.tags.find((t) => t.name === name);
    return !(v.chosen === name && held && M.sameShape(held, M.docToVersion(stored(w))));
  });
  const alone = () => (s.same ? choose(s.same.name, true) : addTag(name, true));
  if (!behind.length) return alone();
  const w = weightsNow();
  const others = behind.join(" and ");
  const what = !w?.shared
    ? `${others} has its own drawing for this glyph, so Both confirms ${others} as it is now.`
    : w.state === "in step"
      ? "The lines are the same in both."
      : `Both copies these lines to ${others} first; ${others} keeps its stroke widths and cuts.`;
  const only = `${weight} only`;
  const answer = await ask(`Confirm ${weight} only, or both weights, as “${name}”? ${what}`, ["Both", only, "Cancel"]);
  if (answer === only) return alone();
  if (answer !== "Both") return;
  if (!s.same && versions[weight]?.tags.some((t) => t.name === name))
    return say(`There is already a version named “${name}”. Type another name.`);
  const next: Record<string, M.Doc> = {};
  for (const o of behind) {
    const to = M.cloneDoc(stored(o));
    if (w?.shared && !M.sameLines(stored(), to)) M.copyCentreLines(stored(), to, isBold(o), font.bold);
    const held = versions[o]?.tags.find((t) => t.name === name);
    if (held && !M.sameShape(held, M.docToVersion(to)))
      return say(`${o} already has a different version named “${name}”. Type another name.`);
    next[o] = to;
  }
  if (behind.some((o) => !M.sameLines(next[o] as M.Doc, stored(o)))) pushUndo();
  for (const o of behind) {
    docs[o] = next[o] as M.Doc;
    delete fits[o];
  }
  settle();
  const at = new Date().toISOString();
  for (const o of [...mine, ...behind]) {
    const v = versions[o] as (typeof versions)[string];
    if (!v.tags.some((t) => t.name === name)) v.tags.push({ name, at, ...M.docToVersion(stored(o)) });
    v.chosen = name;
  }
  tagName = "";
  versionsChanged(`Confirmed “${name}” in ${[...mine, ...behind].join(" and ")}`);
}

function startAgain() {
  const tag = pickedTag();
  if (picked !== "original" && !tag) return;
  const label = tag ? `“${tag.name}”` : "Original";
  const s = standing();
  if (!s.same && !s.original) {
    const name = prompt(
      `The current draft is in no version yet.\nType a name to keep it as a version before starting again from ${label}, or empty the box to drop it.`,
      freeName(),
    );
    if (name === null) return;
    if (name.trim() && !addTag(name.trim(), false)) return;
  }
  pushUndo();
  for (const w of tagWeights()) {
    const from = tag ? versions[w]?.tags.find((t) => t.name === tag.name) : originals[w] && M.docToVersion(originals[w]);
    if (!from || !docs[w]) continue;
    docs[w] = M.docFromVersion(structuredClone(from), docs[w].mode);
    delete fits[w];
  }
  sel = { nodes: [], seg: null, handle: null };
  active = 0;
  pen = null;
  picked = "";
  touch();
  say(`Started again from ${label}`);
}

function renameTag() {
  const tag = pickedTag();
  if (!tag) return;
  const old = tag.name;
  const name = prompt(`New name for “${old}”`, old)?.trim();
  if (!name || name === old) return;
  const ws = tagWeights();
  if (name.length > 40 || ws.some((w) => versions[w]?.tags.some((t) => t.name === name)))
    return say(`There is already a version named “${name}”, or the name is over 40 characters.`);
  for (const w of ws) {
    const v = versions[w] as (typeof versions)[string];
    for (const t of v.tags) if (t.name === old) t.name = name;
    if (v.chosen === old) v.chosen = name;
  }
  picked = `tag:${name}`;
  versionsChanged(`Renamed “${old}” to “${name}”`);
}

function deleteTag() {
  const tag = pickedTag();
  if (!tag) return;
  const final = versions[weight]?.chosen === tag.name;
  if (!confirm(`Delete the version “${tag.name}”${final ? ", which is the confirmed one" : ""}? The draft on the canvas stays.`)) return;
  for (const w of tagWeights()) {
    const v = versions[w] as (typeof versions)[string];
    v.tags = v.tags.filter((t) => t.name !== tag.name);
    if (v.chosen === tag.name) v.chosen = null;
  }
  picked = "";
  versionsChanged(`Deleted the version “${tag.name}”`);
}

/** The weights of a glyph whose own drawing in the font has changed under the saved draft. */
const movedWeights = (k: string) =>
  font.weights.filter((w) => edits[`${k}-${w}`] && M.draftOutdated(edits[`${k}-${w}`], originalDoc(w, k)));

/** Go on with the draft: remember which drawing of the font that was chosen over, so it is not asked about again. */
function keepDraft() {
  const moved = movedWeights(key);
  if (!moved.length) return;
  for (const w of moved) (edits[`${key}-${w}`] as M.EditFile).keptOver = M.linesOf(originals[w] as M.Doc);
  dirty = true;
  saveNow("Kept your draft");
  renderChrome();
}

/** Start the glyph again from what the font draws now. The draft is kept as a version first, so nothing is lost. */
function takeFontDrawing() {
  const moved = movedWeights(key);
  if (!moved.length) return;
  const taken = new Set(Object.values(versions).flatMap((v) => v.tags.map((t) => t.name)));
  let name = "draft before font change";
  for (let n = 2; taken.has(name); n++) name = `draft before font change ${n}`;
  const at = new Date().toISOString();
  const drafts = moved.map((w) => [w, M.docToVersion(stored(w))] as const);
  pushUndo();
  let held = false;
  for (const [w, draft] of drafts) {
    const v = versions[w] as (typeof versions)[string];
    if (!v.tags.some((t) => M.sameShape(t, draft))) {
      v.tags.push({ name, at, ...draft });
      held = true;
    }
    docs[w] = M.cloneDoc(originals[w] as M.Doc);
    delete fits[w];
    const { keptOver: _, ...file } = edits[`${key}-${w}`] as M.EditFile;
    edits[`${key}-${w}`] = { ...file, original: M.linesOf(originals[w] as M.Doc) };
  }
  const [a, b] = font.weights;
  if (linked && a && b && docs[a] && docs[b]) linked = M.sameLines(stored(a), stored(b));
  settle();
  remember();
  sel = { nodes: [], seg: null, handle: null };
  active = 0;
  pen = null;
  versionsChanged(`Took the font's new drawing${held ? `; your draft is the version “${name}”` : ""}`);
}

/** The drawings of the glyph on the canvas that can be compared, in the weight shown. */
function drawings(): { id: string; name: string }[] {
  return [
    { id: "original", name: "The font's drawing" },
    { id: "draft", name: "Draft" },
    ...(versions[weight]?.tags ?? []).map((t) => ({ id: `t:${t.name}`, name: t.name })),
  ];
}

/** One of those, in the script's own heights. A version a weight does not have gives that weight's draft. */
function drawing(id: string, w: string): M.Doc | null {
  if (!docs[w]) return null;
  if (id === "original") return originals[w] ?? null;
  const tag = versions[w]?.tags.find((t) => `t:${t.name}` === id);
  return tag ? M.docFromVersion(structuredClone(tag), docs[w].mode) : stored(w);
}

type Side = { name: string; raw: M.Doc; seen: M.Doc; fit: Fit | null; box: G.Box | null; left: number; advance: number; dx: number };
/** The two chosen drawings and where each is put: one after the other, or both from one left edge by the ghost ink rule. */
function versusSides(): [Side, Side] {
  const [a, b] = [pickA, pickB].map((id) => {
    const raw = drawing(id, weight) as M.Doc;
    const regular = !rawView && font.mode === "skeleton" && isBold(weight) ? drawing(id, "Regular") : null;
    const fit = regular ? M.boldFit(regular, raw, font.bold) : null;
    const seen = fit ? M.fitDoc(raw, fit.sy, fit.ty) : raw;
    const { box, shift, advance } = M.docMetrics(seen);
    const name = drawings().find((d) => d.id === id)?.name ?? "Draft";
    return { name, raw, seen, fit, box, advance, left: 0, dx: shift };
  }) as [Side, Side];
  if (versusMode === "side") {
    b.left = a.advance + font.upm * 0.16;
    b.dx += b.left;
  } else {
    b.dx = a.dx + G.inkShift(a.box, b.box, ghostAlign);
    b.left = b.dx - M.docMetrics(b.seen).shift;
  }
  return [a, b];
}

/** A view that holds both, at the font's own scale unless they are too wide for it. */
function fitVersus() {
  const [a, b] = versusSides();
  const x0 = Math.min(a.left, b.left, a.dx + (a.box?.x0 ?? 0), b.dx + (b.box?.x0 ?? 0));
  const x1 = Math.max(a.left + a.advance, b.left + b.advance, a.dx + (a.box?.x1 ?? 0), b.dx + (b.box?.x1 ?? 0));
  const aspect = svg.clientWidth / Math.max(1, svg.clientHeight);
  const tall = font.baseline * 1.63;
  const w = Math.max(tall * aspect, (x1 - x0) * 1.2);
  const h = w / aspect;
  view = { x: (x0 + x1) / 2 - w / 2, y: -font.baseline * 0.36 - (h - tall) / 2, w, h };
  handView = true;
}

function versusMarkup(u: number): string {
  const [y0, y1] = [view.y, view.y + view.h];
  let out = "";
  versusSides().forEach((s, i) => {
    const cls = i ? "vb" : "va";
    out += `<g class="${cls}">`;
    for (const x of [s.left, s.left + s.advance]) out += `<line class="adv" x1="${x}" x2="${x}" y1="${y0}" y2="${y1}"/>`;
    const fill = strokesMarkup(s.raw);
    out += `<g transform="translate(${s.dx} 0)">${s.fit ? `<g transform="matrix(1 0 0 ${s.fit.sy} 0 ${s.fit.ty})">${fill}</g>` : fill}`;
    out += `${s.seen.strokes.map((l) => `<path class="cl" d="${G.serialisePath(l.contours)}"/>`).join("")}</g>`;
    // Clear of the ruler down the left side, and B always a line under A, so the two names never meet.
    const x = Math.max(versusMode === "side" ? s.left : Math.min(s.left, 0), view.x + 34 * u) + 4 * u;
    out += `<text x="${x}" y="${y0 + (120 + i * 16) * u}" font-size="${12 * u}">${i ? "B" : "A"}: ${esc(s.name)} · advance ${fmt(s.advance)}</text></g>`;
  });
  return out;
}

/** The chooser in the Versions tab, and while comparing, what differs. */
function compareHtml(): string {
  const all = drawings();
  if (!all.some((d) => d.id === pickA)) pickA = "original";
  if (!all.some((d) => d.id === pickB)) pickB = "draft";
  const row = (which: "a" | "b", chosen: string) =>
    `<div class="fields pick"><b>${which.toUpperCase()}</b>${all.map((d) => `<button type="button" data-a="cmp-${which}:${esc(d.id)}" class="${d.id === chosen ? "on" : ""}" aria-pressed="${d.id === chosen}">${esc(d.name)}</button>`).join("")}</div>`;
  let out = `<h2>Compare</h2>${row("a", pickA)}${row("b", pickB)}`;
  if (!versus)
    return `${out}<div class="fields"><button type="button" data-a="cmp-go" title="Show the two on the canvas; nothing can be edited while they are">Compare</button></div>`;
  const [a, b] = [drawing(pickA, weight) as M.Doc, drawing(pickB, weight) as M.Doc];
  const name = (id: string) => esc(all.find((d) => d.id === id)?.name ?? "");
  out += `<div class="note">From A (${name(pickA)}) to B (${name(pickB)}), in ${esc(weight)}:</div>`;
  out += `<ul id="differences">${M.versionDiff(a, b)
    .map((line) => `<li>${esc(line)}</li>`)
    .join("")}</ul>`;
  return out;
}

function startVersus() {
  if (versus || !docs[weight]) return;
  endPen();
  versus = { view: { ...view }, handView };
  sel = { nodes: [], seg: null, handle: null };
  pen = null;
  drag = null;
  fitVersus();
  renderAll();
}

function leaveVersus() {
  if (!versus) return;
  ({ view, handView } = versus);
  versus = null;
}

/** While two drawings are compared, the parts of the page that change the glyph are out of reach. */
function lockForVersus() {
  const on = Boolean(versus);
  for (const id of ["panel-selection", "panel-glyph", "panel-guides", "strip"]) $(id).inert = on;
  $("strip").style.visibility = on ? "hidden" : "";
  $("versus").hidden = !on;
  for (const m of ["side", "over"]) $(`versus-${m}`).classList.toggle("on", versusMode === m);
  for (const id of ["tool-select", "tool-pen", "confirm", "revert", "undo", "redo", "linked"])
    if (on) $<HTMLButtonElement>(id).disabled = true;
    else if (id === "tool-select" || id === "tool-pen" || id === "linked") $<HTMLButtonElement>(id).disabled = false;
}

/** One line on how the two weights stand to each other, and the buttons that put them in step. Always the same height. */
function weightsHtml(): string {
  const w = weightsNow();
  if (!w) return "";
  const o = esc(w.other);
  const draft = edits[`${key}-${w.other}`] ? "did not change" : "has no draft";
  const own = w.shared ? "" : ` ${o} has its own drawing for this glyph.`;
  const text =
    w.state === "in step"
      ? `Weights in step.${linked ? " Same lines in both." : own}`
      : w.state === "this changed"
        ? `${esc(weight)} changed, ${o} ${draft}.${own}`
        : w.state === "other changed"
          ? `${o} changed, ${esc(weight)} did not.${own}`
          : "Both weights changed, differently.";
  const where = w.state === "in step" || !w.where ? "" : esc(w.where);
  const off = w.state === "in step" ? "disabled" : "";
  const buttons = w.shared
    ? `<button type="button" data-a="copy-other" ${off} title="Give ${o} the centre lines on the canvas. ${o} keeps its own stroke widths and cuts. One undo step.">Copy these lines to ${o}</button><button type="button" data-a="link-weights" ${linked ? "disabled" : ""} title="Copy the lines to ${o} now and keep the two weights the same from here on">Link the weights</button>`
    : `<button type="button" data-a="other-over" title="Show ${o} over this weight to compare them">Show other weight</button><button type="button" data-a="copy-other" ${M.sameLines(stored(), stored(w.other)) ? "disabled" : ""} title="${o} has its own drawing for this glyph, so this asks first">Copy lines anyway…</button>`;
  return `<div class="wline${w.state === "in step" ? "" : " apart"}" title="${text}">${text}</div><div class="wline where" title="${where}">${where}</div><div class="fields wbuttons">${buttons}</div>`;
}

async function copyToOther() {
  const w = weightsNow();
  if (!w) return;
  if (!w.shared) {
    const go = `Replace ${w.other}'s lines`;
    const answer = await ask(
      `${w.other} has its own drawing for this glyph. Replace its centre lines with the ${weight} lines on the canvas? ${w.other} keeps its stroke widths and cuts; Undo brings its own lines back.`,
      [go, "Cancel"],
    );
    if (answer !== go) return;
  }
  pushUndo();
  const to = stored(w.other);
  M.copyCentreLines(stored(), to, isBold(w.other), font.bold);
  docs[w.other] = to;
  delete fits[w.other];
  touch();
  say(`Copied these lines to ${w.other}`);
}

function setOther(mode: typeof otherMode) {
  otherMode = mode;
  saveSettings();
  if (!handView) fitView();
  renderCanvas();
  renderChrome();
}

function versionsHtml(): string {
  const v = versions[weight];
  if (!v) return "";
  if (picked.startsWith("tag:") && !pickedTag()) picked = "";
  const s = standing();
  const row = (value: string, body: string, cls = "") =>
    `<label class="ver${picked === value ? " on" : ""}${cls}"><input type="radio" name="ver" data-k="pick" value="${esc(value)}" ${picked === value ? "checked" : ""}/>${body}</label>`;
  const when = (at: string) =>
    new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  let out = weightsHtml();
  out += row("original", `<span>Original</span><span class="note">the font's own drawing</span>`);
  const file = edits[`${key}-${weight}`];
  if (file && originals[weight] && M.fontMovedOn(file, originals[weight]))
    out += '<div class="note moved">The font\'s drawing changed after this draft began.</div>';
  for (const t of v.tags)
    out += row(
      `tag:${t.name}`,
      `<b>${esc(t.name)}</b>${v.chosen === t.name ? '<span class="final">confirmed</span>' : ""}<span class="note">${esc(when(t.at))}</span>`,
      v.chosen === t.name ? " chosen" : "",
    );
  const where = s.same ? `same as “${esc(s.same.name)}”` : s.original ? "same as Original" : "not in a version yet";
  out += row("", `<span>Current draft</span><span class="note">${where}</span>`);
  out += `<div class="fields"><input type="text" data-k="tag-name" value="${esc(tagName)}" placeholder="${esc(freeName())}" maxlength="40" aria-label="Name for a new version"/><button type="button" data-a="tag" ${s.same ? "disabled" : ""} title="Save the current draft as a named version">Tag</button><button type="button" data-a="tag-confirm" ${s.state === "confirmed" ? "disabled" : ""} title="Save the current draft as a version and mark it as final for the font">Tag and confirm</button></div>`;
  const tag = pickedTag();
  out += '<div class="fields ver-actions">';
  if (picked === "original") out += '<button type="button" data-a="ver:start">Start again from Original</button>';
  else if (tag) {
    out += `<button type="button" data-a="ver:start">Start again from “${esc(tag.name)}”</button>`;
    out +=
      v.chosen === tag.name
        ? '<button type="button" data-a="ver:unconfirm">Unconfirm</button>'
        : '<button type="button" data-a="ver:confirm">Confirm</button>';
    out += '<button type="button" data-a="ver:rename">Rename</button><button type="button" data-a="ver:delete">Delete</button>';
  } else out += '<span class="note">Pick Original or a version to start again from it, confirm, rename or delete it.</span>';
  return `${out}</div>`;
}

/** Open a glyph for editing. From the grid it starts a new working set; a step inside the set keeps the set. */
async function openGlyph(k: string, keepSet = false) {
  spaceRequest++;
  await saveNow();
  if (dirty) return false;
  const turn = ++opening;
  leaveVersus();
  const outline = font.mode === "outline" || !font.weights.every((w) => glyphOf(w, k)?.strokes);
  if (outline || showBuilt) await Promise.all(font.weights.map((w) => ensureOutlines(w, [k])));
  if (turn !== opening || dirty) return false;
  const kept = handView && docs[weight] ? view.x - anchorX() : null;
  const inkX = () => {
    const box = docs[weight] && M.docBounds(doc());
    return box ? G.inkAt(box, ghostAlign) : null;
  };
  const before = keepSet && ghostMode === "behind" ? inkX() : null;
  if (key && docs[weight]) histories.set(key, { undo: undoStack, redo: redoStack });
  if (!keepSet) home = k;
  key = k;
  docs = {};
  fits = {};
  originals = {};
  versions = {};
  picked = "";
  tagName = "";
  for (const w of font.weights) {
    const o = originalDoc(w, k);
    if (!o) continue;
    originals[w] = o;
    const e = edits[`${k}-${w}`];
    docs[w] = e ? M.docFromEdit(e) : M.cloneDoc(o);
    versions[w] = { tags: structuredClone(e?.tags ?? []), chosen: e?.chosen ?? null };
  }
  if (!docs[weight]) weight = font.weights.find((w) => docs[w]) ?? weight;
  settle();
  remember();
  const saved = font.weights.map((w) => edits[`${k}-${w}`]).find(Boolean);
  const [first, second] = font.weights.map((w) => originals[w]);
  linked = saved ? saved.linked : Boolean(first && second && first.mode === "skeleton" && M.sameLines(first, second));
  sel = { nodes: [], seg: null, handle: null };
  active = 0;
  pen = null;
  undoStack = histories.get(k)?.undo ?? [];
  redoStack = histories.get(k)?.redo ?? [];
  dirty = false;
  docCache = new Map();
  inkCache = new Map();
  setStatus(saved ? `Edited · ${fileOf(k, weight)}` : "");
  if (pendingPairs.has(k)) {
    const letters = String.fromCodePoint(Number.parseInt(k, 16), Number.parseInt(font.pairs[k] as string, 16));
    say(`The next save will put the same edits and versions in both ${letters[0]} and ${letters[1]}.`);
  }
  history.replaceState(null, "", `#${font.id}/${weight}/${k}`);
  const after = before === null ? null : inkX();
  if (before !== null && after !== null) {
    view.x += after - before;
    rememberView();
  } else if (kept === null) fitView();
  else view.x = anchorX() + kept;
  if (filter === "To check") renderGrid();
  renderAll();
  $("grid").querySelector(".cell.on")?.scrollIntoView({ block: "nearest" });
  return true;
}

const fontFamily = (w: string) => `moji-${font.id}-${w}`;

function block(cp: number): string {
  if ((cp >= 0x20 && cp <= 0x24f) || (cp >= 0x1e00 && cp <= 0x1eff) || (cp >= 0xfb00 && cp <= 0xfb06)) return "Latin";
  if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff) || (cp >= 0xff61 && cp <= 0xff9f)) return "Kana";
  return "Other";
}

function renderGrid() {
  const present = new Set(font.chars.map((c) => block(c[0])));
  const names = ["All", ...["Latin", "Kana", "Other"].filter((b) => present.has(b) && present.size > 1), "Draft", "Confirmed"];
  if (font.mode === "skeleton" && font.weights.length > 1) names.push("Differ");
  if (font.mode === "skeleton") names.push("To check");
  const hint: Record<string, string> = {
    Differ: "Glyphs whose weights are out of step: one weight changed and the other did not",
    "To check": "Glyphs with something to check in this weight: an end that sticks out, a near miss, a line or points nearly in place",
  };
  $("filters").innerHTML = names
    .map((n) => `<button type="button" data-f="${n}" class="${n === filter ? "on" : ""}" title="${hint[n] ?? ""}">${n}</button>`)
    .join("");
  const shown = font.chars.filter(([cp, k]) => {
    if (font.pairs[k] === hex(cp)) return false;
    if (filter === "All") return true;
    if (filter === "Draft") return ["draft", "changed"].includes(stateOf(k));
    if (filter === "Confirmed") return ["confirmed", "changed"].includes(stateOf(k));
    if (filter === "Differ") return weightsDiffer(k);
    if (filter === "To check") return hasMarks(k);
    return block(cp) === filter;
  });
  $("grid").style.fontFamily = `'${fontFamily(weight)}', system-ui`;
  $("grid").innerHTML = shown
    .filter(([cp]) => cp > 0x20 && cp !== 0xa0 && cp !== 0x3000)
    .map(
      ([cp, k]) =>
        `<button type="button" class="cell" data-key="${k}" data-drawn="" title="U+${hex(cp)}"><span>${esc(String.fromCodePoint(cp))}</span>${showNames ? `<small aria-hidden="true">${esc(String.fromCodePoint(cp))}</small>` : ""}</button>`,
    )
    .join("");
  $("grid").classList.toggle("named", showNames);
  $("view-names").classList.toggle("on", showNames);
  $("view-names").setAttribute("aria-pressed", String(showNames));
}

/** A pair has one working copy, even when an earlier editor saved only one of its letters. */
function joinPairs() {
  pendingPairs.clear();
  if (!Object.keys(font.pairs).length) return;
  const capitals = new Map(Object.entries(font.pairs).map(([upper, lower]) => [lower, upper]));
  for (const c of font.chars) c[1] = capitals.get(c[1]) ?? c[1];
  for (const [upper, lower] of Object.entries(font.pairs)) {
    for (const w of font.weights) {
      const a = edits[`${upper}-${w}`];
      const b = edits[`${lower}-${w}`];
      if (!a && !b) continue;
      const char = String.fromCodePoint(Number.parseInt(upper, 16));
      const glyph = glyphOf(w, upper);
      const small = b && inSource({ ...b, codepoint: upper, char }, glyph);
      if (JSON.stringify(a) !== JSON.stringify(small)) pendingPairs.add(upper);
      if (small && (!a || small.savedAt > a.savedAt)) edits[`${upper}-${w}`] = small;
      delete edits[`${lower}-${w}`];
    }
  }
}

async function selectFont(id: string, wantWeight?: string, wantKey?: string) {
  spaceRequest++;
  if (font) await saveNow();
  if (dirty) return;
  if (font) sendSettings();
  const [was, turn] = [font?.id, opening];
  [font, edits] = await Promise.all([getJson<FontDetail>(`/api/fonts/${id}`), getJson<Record<string, M.EditFile>>(`/api/edits/${id}`)]);
  renderKept();
  outlineCache = {};
  docCache = new Map();
  inkCache = new Map();
  joinPairs();
  keyOfCp = new Map(font.chars);
  const currentKey = (k: string) => keyOfCp.get(Number.parseInt(k, 16)) ?? k;
  handView = false;
  // A draft made from the font file's outline is compared with that outline, so those are read before the grid is marked.
  for (const w of font.weights)
    await ensureOutlines(
      w,
      Object.values(edits)
        .filter((e) => e.weight === w && e.mode === "outline")
        .map((e) => e.codepoint),
    );
  weight = wantWeight && font.weights.includes(wantWeight) ? wantWeight : (font.weights[0] as string);
  for (const w of font.weights) {
    const face = new FontFace(fontFamily(w), `url(${font.files?.[w] ?? `/api/fonts/${font.id}/${w}/file`})`);
    document.fonts.add(face);
    face.load().catch(() => {});
  }
  for (const b of $("fonts").querySelectorAll("button")) b.classList.toggle("on", b.dataset.font === id);
  $("weights").innerHTML = font.weights.map((w) => `<button type="button" data-w="${w}">${w}</button>`).join("");
  ghostText = font.ghosts;
  await loadGuides(id);
  for (const guide of ownGuides) if (guide.glyph) guide.glyph = currentKey(guide.glyph);
  ghostAlign = font.ghostInk;
  const align = localStorage.getItem(`moji-ghost-align-${id}`);
  if (align) {
    if (align === "centre" || align === "right") {
      ghostAlign = align;
      saveSettings();
    }
    localStorage.removeItem(`moji-ghost-align-${id}`);
  }
  ghostMode = font.view.ghosts ?? "beside";
  otherMode = font.view.other ?? "";
  locks = structuredClone(font.view.locks ?? {});
  for (const [k, at] of Object.entries(locks)) {
    const current = currentKey(k);
    if (current === k) continue;
    locks[current] ??= at;
    delete locks[k];
  }
  showRulers = font.view.rulers ?? true;
  showFill = font.view.shape ?? true;
  showBuilt = font.mode === "skeleton" && (font.view.built ?? false);
  showGuides = font.view.guides ?? true;
  rawView = font.view.raw ?? false;
  showExtremes = font.view.extremes ?? false;
  showCentres = font.view.centres ?? false;
  showNames = font.view.names ?? true;
  showMarks = font.view.marks ?? true;
  compare = { ...font.compare };
  const other = localStorage.getItem(`moji-other-${id}`);
  const rulers = localStorage.getItem("moji-rulers");
  if (other || rulers) {
    if (font.view.other === undefined && (other === "over" || other === "beside")) otherMode = other;
    if (font.view.rulers === undefined && rulers === "off") showRulers = false;
    saveSettings();
    localStorage.removeItem(`moji-other-${id}`);
    localStorage.removeItem("moji-rulers");
  }
  differs.clear();
  marked.clear();
  histories.clear();
  undoStack = [];
  redoStack = [];
  $<HTMLInputElement>("ghosts").value = ghostText;
  $<HTMLInputElement>("preview-text").value = font.preview || PREVIEW;
  filter = "All";
  reference = null;
  renderGrid();
  if (wantKey) wantKey = currentKey(wantKey);
  const start =
    wantKey && font.chars.some((c) => c[1] === wantKey)
      ? wantKey
      : (keyOfCp.get(0x26) ?? keyOfCp.get(0x41) ?? (font.chars.find((c) => c[0] > 0x20)?.[1] as string));
  const before = localStorage.getItem(`fude-view-${id}`);
  if (before) localStorage.setItem(`moji-view-${id}`, before);
  localStorage.removeItem(`fude-view-${id}`);
  const held = JSON.parse(localStorage.getItem(`moji-view-${id}`) ?? "null");
  // A glyph picked while the same font was being read again stays the one open.
  await openGlyph(was === id && opening !== turn ? key : start);
  if (held && held.w > 0) {
    view = { x: anchorX() + held.dx, y: held.y, w: held.w, h: (held.w * svg.clientHeight) / Math.max(1, svg.clientWidth) };
    handView = true;
    rememberView();
    renderCanvas();
  }
  if (font.refresh && /failed|not found/.test(font.refresh))
    say(`The font's centre lines could not be read again, so the last good ones are shown: ${font.refresh}`);
}

function setWeight(w: string) {
  if (!docs[w] || w === weight) return;
  leaveVersus();
  const kept = handView ? view.x - anchorX() : null;
  weight = w;
  remember();
  if (!linked) sel = { nodes: [], seg: null, handle: null };
  pen = null;
  active = Math.min(active, doc().strokes.length - 1);
  history.replaceState(null, "", `#${font.id}/${weight}/${key}`);
  $("grid").style.fontFamily = `'${fontFamily(weight)}', system-ui`;
  if (showBuilt) ensureOutlines(weight, [key]).then(renderCanvas);
  if (kept === null) fitView();
  else view.x = anchorX() + kept;
  if (filter === "To check") renderGrid();
  renderAll();
}

function toDesign(e: { clientX: number; clientY: number }): G.Pt {
  const r = svg.getBoundingClientRect();
  return { x: view.x + ((e.clientX - r.left) * view.w) / r.width, y: view.y + ((e.clientY - r.top) * view.h) / r.height };
}

function hitTest(p: G.Pt): Target | null {
  const u = unit();
  const d = doc();
  let best: Target | null = null;
  let bestDist = 8 * u;
  d.strokes.forEach((s, si) => {
    s.contours.forEach((c, ci) => {
      c.nodes.forEach((n, ni) => {
        const ref = { s: si, c: ci, n: ni };
        if (!handleShown(ref)) return;
        for (const which of ["in", "out"] as const) {
          const h = n[which];
          if (h && G.dist(h, p) < bestDist) {
            bestDist = G.dist(h, p);
            best = { type: "handle", ref: { ...ref, which } };
          }
        }
      });
    });
  });
  if (best) return best;
  d.strokes.forEach((s, si) => {
    s.contours.forEach((c, ci) => {
      c.nodes.forEach((n, ni) => {
        if (G.dist(n, p) < bestDist) {
          bestDist = G.dist(n, p);
          best = { type: "node", ref: { s: si, c: ci, n: ni } };
        }
      });
    });
  });
  if (best) return best;
  bestDist = 7 * u;
  d.strokes.forEach((s, si) => {
    const hit = G.nearestOnContours(s.contours, p);
    if (hit && hit.dist < bestDist) {
      bestDist = hit.dist;
      best = { type: "seg", ref: { s: si, c: hit.contour, i: hit.segment }, t: hit.t };
    }
  });
  if (best) return best;
  for (const g of ghostPlaced)
    for (const [si, s] of g.doc.strokes.entries()) {
      const hit = G.nearestOnContours(s.contours, { x: p.x - g.dx, y: p.y - g.dy });
      if (!hit || hit.dist >= bestDist) continue;
      bestDist = hit.dist;
      const [a, b] = G.segmentNodes(s.contours[hit.contour] as G.Contour, hit.segment);
      const from = { key: g.key, s: si, c: hit.contour, i: hit.segment };
      if (G.isLine(a, b)) {
        best = { type: "ghost", label: `${g.char} (straight line)`, angle: G.lineAngle(a, b), from: { ...from, t: null } };
      } else {
        const t = G.tangentOnSegment(a, b, hit.t);
        best = {
          type: "ghost",
          label: `${g.char} (curve, where clicked)`,
          angle: G.lineAngle({ x: 0, y: 0 }, t),
          from: { ...from, t: hit.t },
        };
      }
    }
  return best;
}

/** A point of a locked reference wins; otherwise the guides, the font's heights and the reference's level and upright lines. */
function snapPt(p: G.Pt, off: boolean): G.Pt {
  if (!snap || off) return p;
  const near = 5 * unit();
  const lines: G.Guide[] = [];
  let best: G.Pt | null = null;
  for (const g of ghostPlaced.filter((x) => locks[x.key]))
    for (const c of g.doc.strokes.flatMap((s) => s.contours)) {
      for (const n of c.nodes) {
        const q = { x: n.x + g.dx, y: n.y + g.dy };
        if (G.dist(q, p) < (best ? G.dist(best, p) : near)) best = q;
      }
      for (let i = 0; i < G.segmentCount(c); i++) {
        const [a, b] = G.segmentNodes(c, i);
        if (!G.isLine(a, b)) continue;
        if (Math.abs(a.y - b.y) < 0.005) lines.push({ axis: "y", at: a.y + g.dy });
        if (Math.abs(a.x - b.x) < 0.005) lines.push({ axis: "x", at: a.x + g.dx });
      }
    }
  return best ?? G.snapToGuides(p, [...snapGuides(), ...lines], near, true);
}

function newStroke(): M.Stroke {
  const d = doc();
  const like = d.strokes[active] ?? d.strokes[0];
  const width = like ? like.width : d.mode === "outline" ? 0 : isBold(weight) ? 195 : 150;
  return {
    contours: [],
    weight: like ? like.weight : d.mode === "outline" ? 0 : 150,
    gain: like ? like.gain : null,
    width,
    trim: like?.trim ? [...like.trim] : null,
    m: null,
  };
}

function endPen() {
  if (pen) {
    const s = doc().strokes[pen.s];
    const c = s?.contours[pen.c];
    if (s && c && c.nodes.length < 2) s.contours.splice(pen.c, 1);
    pen = null;
    sel = { nodes: [], seg: null, handle: null };
    touch();
  }
}

function penDown(p: G.Pt, e: PointerEvent) {
  const d = doc();
  const hit = hitTest(p);
  const q = snapPt(p, e.altKey);
  if (!pen && hit?.type === "node") {
    const c = contourAt(hit.ref);
    if (!c.closed && (hit.ref.n === 0 || hit.ref.n === c.nodes.length - 1)) {
      pushUndo();
      if (hit.ref.n === 0 && c.nodes.length > 1) G.reverseContour(c);
      pen = { s: hit.ref.s, c: hit.ref.c };
      active = hit.ref.s;
      sel = { nodes: [{ ...pen, n: c.nodes.length - 1 }], seg: null, handle: null };
      touch();
      return;
    }
  }
  pushUndo();
  if (pen) {
    const c = contourAt(pen);
    if (hit?.type === "node" && hit.ref.s === pen.s && hit.ref.c === pen.c && hit.ref.n === 0 && c.nodes.length > 1) {
      c.closed = true;
      pen = null;
      sel = { nodes: [], seg: null, handle: null };
      touch();
      return;
    }
    c.nodes.push({ x: q.x, y: q.y, in: null, out: null, smooth: false });
  } else {
    if (!d.strokes.length) d.strokes.push(newStroke());
    active = Math.min(active, d.strokes.length - 1);
    const s = d.strokes[active] as M.Stroke;
    s.contours.push({ nodes: [{ x: q.x, y: q.y, in: null, out: null, smooth: false }], closed: false });
    pen = { s: active, c: s.contours.length - 1 };
  }
  const ref = { ...pen, n: contourAt(pen).nodes.length - 1 };
  sel = { nodes: [ref], seg: null, handle: null };
  drag = { kind: "pen", ref, cx: e.clientX, cy: e.clientY };
  touch();
}

function doubleClick(hit: Target) {
  if (hit.type === "node") {
    pushUndo();
    G.setSmooth(contourAt(hit.ref), hit.ref.n, !nodeAt(hit.ref).smooth);
    sel = { nodes: [hit.ref], seg: null, handle: null };
    touch();
  } else if (hit.type === "seg") {
    pushUndo();
    const c = contourAt(hit.ref);
    const n = G.insertNode(c, hit.ref.i, hit.t);
    if (snap) {
      const node = c.nodes[n] as G.Node;
      G.moveNode(node, Math.round(node.x) - node.x, Math.round(node.y) - node.y);
    }
    sel = { nodes: [{ s: hit.ref.s, c: hit.ref.c, n }], seg: null, handle: null };
    touch();
  }
}

function readout(p: G.Pt, extra = "") {
  $("readout").textContent = `x ${fmt(p.x, 0)}  y ${fmt(p.y, 0)}${extra}`;
}

svg.addEventListener("pointerdown", (e) => {
  if (e.button === 2 || !docs[weight]) return;
  if (versus) {
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    drag = { kind: "pan", cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y };
    return;
  }
  if (overRuler(e) && e.button === 0 && !spaceDown) {
    const r = svg.getBoundingClientRect();
    const [top, side] = [e.clientY - r.top < RULER.top, e.clientX - r.left < RULER.left];
    if (top && side) return;
    const at = toDesign(e);
    const again = e.timeStamp - lastDown.t < 400 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 5;
    lastDown = { t: again ? -Infinity : e.timeStamp, x: e.clientX, y: e.clientY };
    if (again) {
      const along = top ? at.x : at.y;
      addGuide(top ? "x" : "y", snap ? Math.round(along) : Math.round(along * 100) / 100);
      return guidesChanged();
    }
    const g = addGuide(top ? "y" : "x", top ? at.y : at.x);
    svg.setPointerCapture(e.pointerId);
    drag = { kind: "guide", id: g.id };
    renderCanvas();
    return renderGuides();
  }
  inkAtDown = M.docBounds(doc());
  (document.activeElement as HTMLElement | null)?.blur();
  svg.setPointerCapture(e.pointerId);
  const p = toDesign(e);
  if (e.button === 1 || spaceDown) {
    drag = { kind: "pan", cx: e.clientX, cy: e.clientY, vx: view.x, vy: view.y };
    return;
  }
  if (tool === "pen") return penDown(p, e);
  const hit = hitTest(p);
  const twice = !e.shiftKey && e.timeStamp - lastDown.t < 400 && Math.hypot(e.clientX - lastDown.x, e.clientY - lastDown.y) < 5;
  lastDown = { t: twice || e.shiftKey ? -Infinity : e.timeStamp, x: e.clientX, y: e.clientY };
  const guide = hit ? undefined : shownGuides()[G.nearestGuide(shownGuides(), p, 4 * unit())];
  // A ghost's line can lie under an edge; the edge of the glyph being edited wins.
  const edge = !guide && !e.shiftKey && (!hit || hit.type === "ghost") ? edgeAt(p) : null;
  if (edge) {
    const d = doc();
    const advance = inkAtDown ? d.advance : (d.advance ?? 0);
    drag = { kind: "side", which: edge, from: p.x, sides: [...d.sides], advance, before: snapshot(), moved: false };
  } else if (guide) {
    guideSel = guide.id;
    if (guide.locked) say("This guide is locked. Unlock it to move or delete it.");
    else drag = { kind: "guide", id: guide.id };
    renderGuides();
  } else if (!hit) {
    guideSel = "";
    renderGuides();
    if (!e.shiftKey) sel = { nodes: [], seg: null, handle: null };
    drag = { kind: "marquee", start: p, end: p, add: e.shiftKey };
  } else if (hit.type === "ghost" && locks[hit.from.key]) {
    say(lockedSay(String.fromCodePoint(Number.parseInt(hit.from.key, 16))));
    const at = [...(locks[hit.from.key] as [number, number])] as [number, number];
    drag = { kind: "ref", key: hit.from.key, start: p, at, moved: false, click: hit };
  } else if (hit.type === "ghost" && twice) {
    reference = lastDown.reference ?? null;
    openGlyph(hit.from.key, true);
  } else if (hit.type === "ghost") {
    lastDown.reference = reference;
    reference = { label: hit.label, angle: hit.angle, from: hit.from };
  } else if (hit.type === "handle") {
    const n = nodeAt(hit.ref);
    const h = n[hit.ref.which] as G.Pt;
    const len = G.dist(n, h) || 1;
    sel = { nodes: [{ s: hit.ref.s, c: hit.ref.c, n: hit.ref.n }], seg: null, handle: hit.ref };
    active = hit.ref.s;
    drag = { kind: "handle", ref: hit.ref, dir: { x: (h.x - n.x) / len, y: (h.y - n.y) / len }, before: snapshot(), moved: false };
  } else {
    let grab: G.Pt;
    if (hit.type === "node") {
      const already = sel.nodes.some((q) => sameRef(q, hit.ref));
      if (e.shiftKey) sel.nodes = already ? sel.nodes.filter((q) => !sameRef(q, hit.ref)) : [...sel.nodes, hit.ref];
      else if (!already) sel.nodes = [hit.ref];
      sel.seg = null;
      sel.handle = null;
      grab = { ...nodeAt(hit.ref) };
      active = hit.ref.s;
    } else {
      const c = contourAt(hit.ref);
      const ends = (r: SegRef): Ref[] => [
        { s: r.s, c: r.c, n: r.i },
        { s: r.s, c: r.c, n: (r.i + 1) % contourAt(r).nodes.length },
      ];
      const before = sel.seg;
      const second = e.shiftKey && before && !(before.s === hit.ref.s && before.c === hit.ref.c && before.i === hit.ref.i);
      sel = { nodes: ends(hit.ref), seg: hit.ref, handle: null };
      if (second && before) {
        const heights = font.guides.map(guideY);
        sel.first = before;
        sel.nodes = [...ends(before), ...sel.nodes.filter((r) => !ends(before).some((q) => sameRef(q, r)))];
        pivotFirst = G.endStaysByDefault(contourAt(before), before.i, heights);
        pivotEnd = G.endStaysByDefault(c, hit.ref.i, heights);
      }
      grab = { ...(c.nodes[hit.ref.i] as G.Node) };
      active = hit.ref.s;
    }
    const base = sel.nodes.map((r): [G.Node, G.Node] => [nodeAt(r), structuredClone(nodeAt(r))]);
    drag = { kind: "nodes", start: p, grab, base, before: snapshot(), moved: false, twice: twice ? hit : null };
  }
  renderCanvas();
  renderInspector();
});

window.addEventListener(
  "pointerdown",
  (e) => {
    if (!svg.contains(e.target as Node)) lastDown.t = -Infinity;
  },
  true,
);

svg.addEventListener("pointermove", (e) => {
  if (!docs[weight]) return;
  const p = toDesign(e);
  pointer = { clientX: e.clientX, clientY: e.clientY };
  placeMarkers();
  if (!drag) {
    const hit = edgeAt(p) && !overRuler(e) ? hitTest(p) : undefined;
    svg.classList.toggle("edge", hit === null || hit?.type === "ghost");
    if (!hoverFrame)
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        if ((findHover()?.id ?? "") !== hoverId) renderCanvas();
      });
    return readout(p);
  }
  if (drag.kind === "pan") {
    const u = unit();
    view.x = drag.vx - (e.clientX - drag.cx) * u;
    view.y = drag.vy - (e.clientY - drag.cy) * u;
    handView = true;
    renderCanvas();
  } else if (drag.kind === "side") {
    if (!drag.moved && Math.abs(p.x - drag.from) < 3 * unit()) return;
    drag.moved = true;
    readout(p, `   ${dragSide(drag, p.x - drag.from, e.altKey)}`);
    touch();
  } else if (drag.kind === "marquee") {
    drag.end = p;
    renderCanvas();
  } else if (drag.kind === "guide") {
    const g = pickedGuide();
    if (!g) return;
    g.at = snap && !e.altKey ? Math.round(p[g.axis]) : Math.round(p[g.axis] * 100) / 100;
    readout(p, `   guide ${guideName(g)}`);
    renderCanvas();
  } else if (drag.kind === "ref") {
    let dx = p.x - drag.start.x;
    let dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3 * unit()) return;
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const round = (v: number) => (e.altKey ? Math.round(v * 100) / 100 : Math.round(v));
    locks[drag.key] = [round(drag.at[0] + dx), round(drag.at[1] + dy)];
    drag.moved = true;
    readout(p, `   reference moved ${fmt(dx, 0)}, ${fmt(dy, 0)}`);
    renderCanvas();
    renderLocks();
  } else if (drag.kind === "nodes") {
    let dx = p.x - drag.start.x;
    let dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3 * unit()) return;
    drag.twice = null;
    drag.exact = e.altKey;
    if (drag.base.every(([n]) => n.locked)) return say(LOCKED);
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const to = snapPt({ x: drag.grab.x + dx, y: drag.grab.y + dy }, e.altKey);
    dx = to.x - drag.grab.x;
    dy = to.y - drag.grab.y;
    for (const [n, was] of drag.base) {
      Object.assign(n, structuredClone(was));
      G.moveNode(n, dx, dy);
    }
    drag.moved = true;
    readout(to, `   moved ${fmt(dx)}, ${fmt(dy)}`);
    touch();
  } else if (drag.kind === "handle") {
    const n = nodeAt(drag.ref);
    let to = p;
    if (e.shiftKey) {
      const along = Math.max(1, (p.x - n.x) * drag.dir.x + (p.y - n.y) * drag.dir.y);
      to = { x: n.x + drag.dir.x * along, y: n.y + drag.dir.y * along };
    } else to = snapPt(p, e.altKey);
    G.moveHandle(n, drag.ref.which, to, e.metaKey || e.ctrlKey);
    drag.moved = true;
    drag.exact = e.altKey || e.shiftKey;
    const far = n[drag.ref.which === "in" ? "out" : "in"];
    readout(to, `   handle ${fmt(G.lineAngle(n, to))}°  length ${fmt(G.dist(n, to))}${far ? `  other side ${fmt(G.dist(n, far))}` : ""}`);
    touch();
  } else if (drag.kind === "pen") {
    if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) < 4) return;
    const n = nodeAt(drag.ref);
    const to = snapPt(p, e.altKey);
    drag.exact = e.altKey;
    n.out = to;
    n.in = drag.ref.n > 0 ? { x: 2 * n.x - to.x, y: 2 * n.y - to.y } : null;
    n.smooth = drag.ref.n > 0;
    touch();
  }
});

svg.addEventListener("pointerup", (e) => {
  const dr = drag;
  drag = null;
  if (!dr) return;
  if (dr.kind === "pan") rememberView();
  if (dr.kind === "guide") {
    const g = pickedGuide();
    const r = svg.getBoundingClientRect();
    const back = g && showRulers && (g.axis === "y" ? e.clientY - r.top < RULER.top : e.clientX - r.left < RULER.left);
    if (back) return removeGuide(g);
    return guidesChanged();
  }
  if (dr.kind === "ref") {
    if (dr.moved) saveSettings();
    else reference = { label: dr.click.label, angle: dr.click.angle, from: dr.click.from };
  } else if (dr.kind === "marquee") {
    const x0 = Math.min(dr.start.x, dr.end.x);
    const x1 = Math.max(dr.start.x, dr.end.x);
    const y0 = Math.min(dr.start.y, dr.end.y);
    const y1 = Math.max(dr.start.y, dr.end.y);
    const found: Ref[] = dr.add ? [...sel.nodes] : [];
    doc().strokes.forEach((s, si) => {
      s.contours.forEach((c, ci) => {
        c.nodes.forEach((n, ni) => {
          const ref = { s: si, c: ci, n: ni };
          if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1 && !found.some((q) => sameRef(q, ref))) found.push(ref);
        });
      });
    });
    if (Math.hypot(x1 - x0, y1 - y0) < 3 * unit())
      for (const ref of shapeAt(dr.start)) if (!found.some((q) => sameRef(q, ref))) found.push(ref);
    sel = { nodes: found, seg: null, handle: null };
  } else if (dr.kind === "pen" || ((dr.kind === "nodes" || dr.kind === "handle" || dr.kind === "side") && dr.moved)) {
    if (dr.kind !== "pen") pushUndo(dr.before);
    wholeNext = dr.kind !== "side" && !dr.exact;
    return touch();
  } else if (dr.kind === "nodes" && dr.twice) {
    doubleClick(dr.twice);
  }
  renderCanvas();
  renderInspector();
  renderChrome();
});

function pointerGone() {
  pointer = null;
  placeMarkers();
  if (hoverId) renderCanvas();
}
svg.addEventListener("pointerleave", pointerGone);
window.addEventListener("blur", pointerGone);

svg.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) return zoom(Math.exp(e.deltaY * 0.01), toDesign(e));
    const u = unit();
    view.x += e.deltaX * u;
    view.y += e.deltaY * u;
    handView = true;
    rememberView();
    renderCanvas();
  },
  { passive: false },
);

let pinchWidth = 0;
svg.addEventListener("gesturestart", (e) => {
  e.preventDefault();
  pinchWidth = view.w;
});
svg.addEventListener("gesturechange", (e) => {
  e.preventDefault();
  const g = e as Event & { scale: number; clientX: number; clientY: number };
  if (pinchWidth && g.scale > 0) zoom(pinchWidth / g.scale / view.w, toDesign(g));
});

const LOCKED = "Locked points stay where they are: select them and press Unlock (L) to move or delete them.";

function deleteSelected() {
  const free = sel.nodes.filter((r) => !nodeAt(r).locked);
  if (free.length < sel.nodes.length) say(LOCKED);
  if (!free.length) return;
  pushUndo();
  const d = doc();
  const order = free.sort((a, b) => b.s - a.s || b.c - a.c || b.n - a.n);
  for (const r of order) G.deleteNode(contourAt(r), r.n);
  for (const s of d.strokes) s.contours = s.contours.filter((c) => c.nodes.length > 1 || c.nodes.some((n) => n.locked));
  sel = { nodes: [], seg: null, handle: null };
  pen = null;
  touch();
}

/** Every contour the selection touches, once each, the last one first. */
const touched = () =>
  [...new Map(sel.nodes.map((r) => [`${r.s}:${r.c}`, { s: r.s, c: r.c }])).values()].sort((a, b) => b.s - a.s || b.c - a.c);

/** Only filled shapes are selected, each with all of its points. */
const wholeDots = () =>
  touched().every((r) => !doc().strokes[r.s]?.width) && sel.nodes.length === touched().reduce((n, r) => n + contourAt(r).nodes.length, 0);

/** The points of the smallest filled shape a point is inside. */
function shapeAt(p: G.Pt): Ref[] {
  let refs: Ref[] = [];
  let least = Number.POSITIVE_INFINITY;
  const probe = document.createElement("canvas").getContext("2d");
  for (const [s, stroke] of doc().strokes.entries()) {
    if (stroke.width) continue;
    for (const [c, contour] of stroke.contours.entries()) {
      if (!contour.closed) continue;
      if (!probe?.isPointInPath(new Path2D(G.serialisePath([contour])), p.x, p.y)) continue;
      const [xs, ys] = [contour.nodes.map((n) => n.x), contour.nodes.map((n) => n.y)];
      const size = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
      if (size >= least) continue;
      least = size;
      refs = contour.nodes.map((_, n) => ({ s, c, n }));
    }
  }
  return refs;
}

function deleteShapes() {
  const gone = touched();
  if (!gone.length) return;
  if (gone.some((r) => contourAt(r).nodes.some((n) => n.locked)))
    return say("This shape has locked points: unlock them before deleting it.");
  pushUndo();
  const d = doc();
  for (const r of gone) d.strokes[r.s]?.contours.splice(r.c, 1);
  if (d.mode === "skeleton") d.strokes = d.strokes.filter((s, i) => s.contours.length || !gone.some((r) => r.s === i));
  active = Math.max(0, Math.min(active, d.strokes.length - 1));
  sel = { nodes: [], seg: null, handle: null };
  pen = null;
  touch();
}

function nudge(dx: number, dy: number) {
  if (!sel.nodes.length) return;
  if (!sel.handle && sel.nodes.every((r) => nodeAt(r).locked)) return say(LOCKED);
  pushUndo();
  if (sel.handle) {
    const n = nodeAt(sel.handle);
    const h = n[sel.handle.which] as G.Pt;
    G.moveHandle(n, sel.handle.which, { x: h.x + dx, y: h.y + dy });
  } else for (const r of sel.nodes) G.moveNode(nodeAt(r), dx, dy);
  wholeNext = Number.isInteger(dx) && Number.isInteger(dy);
  touch();
}

function setTool(t: "select" | "pen") {
  if (t !== "pen") endPen();
  tool = t;
  renderChrome();
}

function undo() {
  const s = undoStack.pop();
  if (!s) return;
  redoStack.push(snapshot());
  restore(s);
}

function redo() {
  const s = redoStack.pop();
  if (!s) return;
  undoStack.push(snapshot());
  restore(s);
}

window.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  const inDialog = Boolean(document.querySelector("dialog[open]"));
  // Every single-key shortcut is below this line: in a box where text is typed, keys type and do nothing else.
  if (t.matches("input:not([type=checkbox], [type=radio]), textarea, select") || t.isContentEditable || inDialog) {
    if (!inDialog && ((e.key === "Enter" && t.matches("input")) || e.key === "Escape")) t.blur();
    return;
  }
  if (t.matches("button, summary, input") && (e.key === "Enter" || e.key === " ")) return;
  if (versus) {
    // Only the view can be changed; every other single key waits until the comparison is left.
    if (e.key === "Escape") {
      leaveVersus();
      renderAll();
    } else if (e.key === "0") {
      fitVersus();
      renderCanvas();
    } else if (e.key === "=" || e.key === "+") zoom(0.8);
    else if (e.key === "-") zoom(1.25);
    return;
  }
  const cmd = e.metaKey || e.ctrlKey;
  const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (cmd && k === "z") e.shiftKey ? redo() : undo();
  else if (cmd && k === "y") redo();
  else if (cmd && k === "a") {
    const all: Ref[] = [];
    doc().strokes.forEach((s, si) => {
      s.contours.forEach((c, ci) => {
        c.nodes.forEach((_, ni) => {
          all.push({ s: si, c: ci, n: ni });
        });
      });
    });
    sel = { nodes: all, seg: null, handle: null };
    renderCanvas();
    renderInspector();
  } else if (cmd) return;
  else if (k === "ArrowLeft") nudge(-step, 0);
  else if (k === "ArrowRight") nudge(step, 0);
  else if (k === "ArrowUp") nudge(0, -step);
  else if (k === "ArrowDown") nudge(0, step);
  else if (k === "Backspace" || k === "Delete") {
    if (!sel.nodes.length) removeGuide(pickedGuide());
    else if (e.shiftKey || wholeDots()) deleteShapes();
    else deleteSelected();
  } else if (k === "v") setTool("select");
  else if (k === "p") setTool("pen");
  else if (k === "Escape" || k === "Enter") {
    if (tool === "pen") setTool("select");
    else {
      sel = { nodes: [], seg: null, handle: null };
      guideSel = "";
      renderGuides();
      renderCanvas();
      renderInspector();
    }
  } else if (k === "f") {
    showFill = !showFill;
    saveSettings();
    renderAll();
  } else if (k === "b") toggleBuilt();
  else if (k === "c") toggleMarks();
  else if (k === "s") {
    snap = !snap;
    renderInspector();
    renderChrome();
  } else if (k === "l") {
    if (sel.nodes.length) action(sel.nodes.every((r) => nodeAt(r).locked) ? "unlock" : "lock");
    else if (pickedGuide()) action("guide-lock");
  } else if (k === "w") {
    const i = font.weights.indexOf(weight);
    setWeight(font.weights[(i + 1) % font.weights.length] as string);
  } else if (k === "[" || k === "]") stepSet(k === "]" ? 1 : -1);
  else if (k === "0") {
    fitView();
    renderCanvas();
  } else if (k === "=" || k === "+") zoom(0.8);
  else if (k === "-") zoom(1.25);
  else if (k === " ") holdSpace(true);
  else return;
  e.preventDefault();
});

window.addEventListener("keyup", (e) => {
  if (e.key === " ") holdSpace(false);
});
// A key let go in another window is never heard of.
window.addEventListener("blur", () => holdSpace(false));

/** Space held: the letters filled with nothing else, and a drag moves the view. */
function holdSpace(down: boolean) {
  if (spaceDown === down) return;
  spaceDown = down;
  renderCanvas();
  renderChrome();
}

function toggleMarks() {
  if (font.mode !== "skeleton") return;
  showMarks = !showMarks;
  saveSettings();
  renderCanvas();
  renderChrome();
}

function toggleBuilt() {
  showBuilt = !showBuilt;
  saveSettings();
  if (showBuilt) ensureOutlines(weight, [key]).then(renderCanvas);
  renderAll();
}

function copyText(text: string, what: string) {
  navigator.clipboard.writeText(text).then(
    () => {
      say(`Copied ${what}`);
    },
    () => {
      say("Could not copy: select the text in the box and copy it by hand");
    },
  );
}

function applyCompare(e: M.Extreme, value: string) {
  const char = [...value.trim()][0];
  if (char) compare[e] = char;
  else delete compare[e];
  saveSettings();
  renderCanvas();
}

function applyField(k: string, input: HTMLInputElement | HTMLTextAreaElement) {
  if (k === "side-l" || k === "side-r" || k === "advance") return applySpace(k, input.value);
  const d = doc();
  const [name, index] = k.split(":");
  const i = Number(index);
  const v = Number(input.value);
  const before = snapshot();
  const one = sel.nodes.length === 1 ? nodeAt(sel.nodes[0] as Ref) : null;
  if (k === "guide-at") {
    const g = pickedGuide();
    if (g && !g.locked && input.value.trim() !== "" && Number.isFinite(v) && Math.abs(v) <= 1e5) g.at = v;
    return guidesChanged();
  }
  if (k === "tag-name") {
    tagName = input.value;
    return;
  }
  if (k === "pick") {
    picked = input.value;
    input.blur();
    return renderInspector();
  }
  if (k === "mirrored") {
    mirrored = (input as HTMLInputElement).checked;
    renderCanvas();
    return renderInspector();
  }
  if (input.type === "number" && (input.value === "" || Number.isNaN(v))) return renderInspector();
  if (k === "gap-x" || k === "gap-y") {
    const [a, b] = looseNodes();
    if (!a || !b || sel.nodes.length !== 2) return renderInspector();
    if (b.locked) {
      say(LOCKED);
      return renderInspector();
    }
    G.moveNode(b, k === "gap-x" ? a.x + v - b.x : 0, k === "gap-y" ? a.y + v - b.y : 0);
    pushUndo(before);
    return touch();
  }
  if ((k === "x" || k === "y") && one?.locked) return renderInspector();
  if (k === "keep-even" && one) {
    if ((input as HTMLInputElement).checked) {
      one.even = true;
      G.evenHandles(one, sel.handle?.which);
    } else delete one.even;
    pushUndo(before);
    return touch();
  }
  if ((k === "x" || k === "y") && one) G.moveNode(one, k === "x" ? v - one.x : 0, k === "y" ? v - one.y : 0);
  else if ((name === "in-a" || name === "out-a" || name === "in-l" || name === "out-l") && one) {
    const which = k.startsWith("in") ? "in" : "out";
    const h = one[which];
    if (h) G.moveHandle(one, which, k.endsWith("-a") ? G.rotateTo(one, h, v) : G.setLength(one, h, Math.max(0.01, v)));
  } else if ((k === "seg-a" || k === "seg-l") && sel.seg) {
    const ends = segmentEnds();
    if (!ends) return renderInspector();
    const [pivot, moving] = ends;
    const to = k === "seg-a" ? G.rotateTo(pivot, moving, v) : G.setLength(pivot, moving, v);
    G.moveNode(moving, to.x - moving.x, to.y - moving.y);
  } else if (name === "w" && d.strokes[i]) {
    const s = d.strokes[i];
    s.width = Math.max(0, v);
    if (isBold(weight) && s.weight) s.gain = Math.round((s.width / s.weight) * 10000) / 10000;
    else s.weight = s.width;
  } else if (name === "trim" && d.strokes[i]) d.strokes[i].trim = (input as HTMLInputElement).checked ? [0, font.baseline] : null;
  else if ((name === "t0" || name === "t1") && d.strokes[i]?.trim) (d.strokes[i].trim as [number, number])[name === "t0" ? 0 : 1] = v;
  else if (name === "d" && d.strokes[i]) {
    try {
      const typed = toWorking(G.parsePath(input.value));
      G.carryLocks(d.strokes[i].contours, typed);
      d.strokes[i].contours = typed;
      sel = { nodes: [], seg: null, handle: null };
    } catch (err) {
      say((err as Error).message);
      return;
    }
  } else return;
  pushUndo(before);
  touch();
}

/** A side space or advance as typed. =n reads the glyph n in the weight on the canvas. */
async function applySpace(k: "side-l" | "side-r" | "advance", text: string): Promise<void> {
  const request = ++spaceRequest;
  const named = /^\s*=\s*\|?\s*(.)/u.exec(text)?.[1];
  const from = named ? keyOfCp.get(named.codePointAt(0) as number) : undefined;
  if (from && !effectiveDoc(weight, from)) {
    const [openFont, openWeight, openDoc] = [font, weight, doc()];
    await ensureOutlines(weight, [from]);
    if (request !== spaceRequest || font !== openFont || weight !== openWeight || doc() !== openDoc || drag || versus) return;
  }
  const d = doc();
  const side = k === "side-l" ? 0 : 1;
  const before = snapshot();
  if (k === "advance" && text.trim() === "") d.advance = d.mode === "outline" ? 0 : null;
  else {
    const now = k === "advance" ? (d.advance ?? M.docMetrics(d).advance) : d.sides[side];
    const v = M.spaceValue(text, now, (_, other) => {
      const g = from ? effectiveDoc(weight, from) : null;
      if (!g) return null;
      return k === "advance" ? M.docMetrics(g).advance : g.sides[other ? 1 - side : side];
    });
    if (v === null) {
      say("Type a number, a sum such as 62+10 or +10, or =n for the same as another character in this font.");
      return renderInspector();
    }
    if (k === "advance") d.advance = v;
    else d.sides[side] = v;
  }
  pushUndo(before);
  touch();
}

/** The left edge or the advance line under a point, to be dragged. An outline's left edge is where its points are. */
function edgeAt(p: G.Pt): "left" | "right" | null {
  if (tool !== "select" || spaceDown || versus) return null;
  const e = edges();
  const reach = 5 * unit();
  if (Math.abs(p.x - e.left - e.advance) <= reach) return "right";
  return doc().mode === "skeleton" && e.box && Math.abs(p.x - e.left) <= reach ? "left" : null;
}

/** Move one of the two edges to follow the pointer; the other stays where it is. */
function dragSide(dr: Extract<Drag, { kind: "side" }>, dx: number, exact: boolean) {
  const near = (v: number) => (snap && !exact ? Math.round(v) : Math.round(v * 100) / 100) + 0;
  const d = doc();
  if (dr.which === "left") {
    const left = near(dr.sides[0] - dx);
    d.sides = [left, dr.sides[1]];
    if (dr.advance !== null) d.advance = Math.max(0, Math.round((dr.advance + left - dr.sides[0]) * 100) / 100);
    return `left space ${fmt(left, 2)}`;
  }
  if (dr.advance !== null) {
    d.advance = Math.max(0, near(dr.advance + dx));
    return `advance ${fmt(d.advance, 2)}`;
  }
  d.sides = [dr.sides[0], near(dr.sides[1] + dx)];
  return `right space ${fmt(d.sides[1], 2)}`;
}

function action(a: string) {
  const d = doc();
  const [name, index] = a.split(":");
  const i = Number(index);
  const one = sel.nodes.length === 1 ? (sel.nodes[0] as Ref) : null;
  if (a.startsWith("cmp-a:") || a.startsWith("cmp-b:")) {
    if (a.startsWith("cmp-a:")) pickA = a.slice(6);
    else pickB = a.slice(6);
    if (versus) fitVersus();
    renderCanvas();
    return renderInspector();
  }
  if (a === "cmp-go") return startVersus();
  if (versus && name !== "ghost-align" && a !== "rulers") return say("Leave the comparison to edit.");
  if (a.startsWith("lock:") || a.startsWith("back:")) {
    const k = a.slice(5);
    const g = ghostPlaced.find((x) => x.key === k);
    if (!g) return;
    if (a.startsWith("lock:") && locks[k]) delete locks[k];
    else locks[k] = [Math.round(g.usual * 100) / 100, 0];
    // The file keeps forty; the oldest lock gives way.
    for (const old of Object.keys(locks).slice(0, -40)) delete locks[old];
    saveSettings();
    renderCanvas();
    renderInspector();
    return renderChrome();
  }
  if (a === "ghost-behind" || a === "ghost-beside") {
    ghostMode = a === "ghost-behind" ? "behind" : "beside";
    saveSettings();
    if (!handView) fitView();
    renderCanvas();
    return renderChrome();
  }
  if (name === "ghost-align") {
    ghostAlign = index as G.InkAlign;
    saveSettings();
    renderCanvas();
    return renderChrome();
  }
  if (a === "extremes") {
    showExtremes = !showExtremes;
    saveSettings();
    renderCanvas();
    return renderChrome();
  }
  if (name === "compare-set") {
    compare = { set: index as M.CompareSet };
    saveSettings();
    return renderCanvas();
  }
  if (a === "fit-glyph") {
    fitGlyph();
    return renderCanvas();
  }
  if (a === "tag-confirm") return void confirmNow(tagName.trim());
  if (a === "tag") {
    addTag(tagName.trim() || freeName(), false);
    return;
  }
  if (a === "copy-other") return void copyToOther();
  if (a === "other-over") return setOther("over");
  if (a === "link-weights") {
    pushUndo();
    linked = true;
    return touch();
  }
  if (a === "ver:start") return startAgain();
  if (a === "ver:rename") return renameTag();
  if (a === "ver:delete") return deleteTag();
  if (a === "ver:confirm" || a === "ver:unconfirm") {
    const tag = pickedTag();
    return tag ? choose(tag.name, a === "ver:confirm") : undefined;
  }
  if (a === "pivot1-start" || a === "pivot1-end") {
    pivotFirst = a === "pivot1-end";
    return renderInspector();
  }
  if (a === "pivot-start" || a === "pivot-end") {
    pivotEnd = a === "pivot-end";
    return renderInspector();
  }
  if (name === "stroke") {
    active = i;
    sel = { nodes: [], seg: null, handle: null };
    renderCanvas();
    return renderInspector();
  }
  if (name === "copy" && d.strokes[i]) return copyText(G.serialisePath(stored().strokes[i]?.contours ?? []), "the path");
  if (a === "copy-all")
    return copyText(
      stored()
        .strokes.map((s) => G.serialisePath(s.contours))
        .join("\n"),
      "all paths, one per line",
    );
  if (name === "guide-add") {
    const box = $<HTMLInputElement>("guide-new");
    const at = Number(box.value);
    if (box.value.trim() === "" || !Number.isFinite(at) || Math.abs(at) > 1e5) return say("Type where the guide goes, as a number.");
    addGuide(index as "x" | "y", at);
    box.value = "";
    return guidesChanged();
  }
  if (a === "guides-show") {
    showGuides = !showGuides;
    saveSettings();
    return guidesChanged();
  }
  if (a === "guide-lock" || a === "guide-scope" || a === "guide-delete") {
    const g = pickedGuide();
    if (!g) return;
    if (a === "guide-delete") return removeGuide(g);
    if (a === "guide-lock") g.locked = !g.locked;
    else g.glyph = g.glyph ? null : key;
    return guidesChanged();
  }
  if (a === "rulers") {
    showRulers = !showRulers;
    saveSettings();
    renderCanvas();
    return renderChrome();
  }
  if (a === "raw-view") {
    rawView = !rawView;
    saveSettings();
    settle();
    remember();
    return renderAll();
  }
  if (a === "paste") {
    $("paste-error").textContent = "";
    $<HTMLTextAreaElement>("paste-text").value = "";
    $("paste-add").hidden = d.mode !== "skeleton";
    return $<HTMLDialogElement>("paste").showModal();
  }
  if (a === "use-ref" && sel.seg) {
    const [p, q] = G.segmentNodes(contourAt(sel.seg), sel.seg.i);
    reference = {
      label: `this glyph (${G.isLine(p, q) ? "straight line" : "curve, end to end"})`,
      angle: G.lineAngle(p, q),
      from: { key, ...sel.seg, t: null },
    };
    renderCanvas();
    return renderInspector();
  }
  const before = snapshot();
  if (a === "centre-ink") {
    if (d.mode === "outline" && d.strokes.some((s) => s.contours.some((c) => c.nodes.some((n) => n.locked))))
      return say("This glyph has locked points: unlock them before moving the ink.");
    if (!M.centreInk(d, snap)) return say("The ink is as near the centre as whole units allow.");
    pushUndo(before);
    return touch();
  }
  if (a === "del") return deleteSelected();
  if (a === "del-shape") return deleteShapes();
  if (name === "del-stroke" && d.strokes[i]?.contours.some((c) => c.nodes.some((n) => n.locked)))
    return say("This line has locked points: unlock them before deleting the line.");
  if ((a === "lock" || a === "unlock") && sel.nodes.length) G.setLocked(sel.nodes.map(nodeAt), a === "lock");
  else if (a === "even" && one) G.evenHandles(nodeAt(one), sel.handle?.which);
  else if (name === "align" && sel.nodes.length > 1) {
    G.alignNodes(sel.nodes.map(nodeAt), index as G.Alignment, snap);
    wholeNext = snap;
  } else if (a === "guide-align" && sel.nodes.length) {
    const nodes = sel.nodes.map(nodeAt);
    const all = snapGuides();
    const middle = { x: nodes.reduce((t, n) => t + n.x, 0) / nodes.length, y: nodes.reduce((t, n) => t + n.y, 0) / nodes.length };
    const to = pickedGuide() ?? all[G.nearestGuide(all, middle)];
    if (!to) return;
    G.alignToGuide(nodes, to);
    wholeNext = snap;
    if (nodes.some((n) => n.locked)) say(LOCKED);
  } else if ((a === "corner" || a === "smooth") && one) G.setSmooth(contourAt(one), one.n, a === "smooth");
  else if (a === "line" && sel.seg) G.segmentToLine(contourAt(sel.seg), sel.seg.i);
  else if (a === "curve" && sel.seg) G.segmentToCurve(contourAt(sel.seg), sel.seg.i);
  else if (a === "add-mid" && sel.seg) {
    const n = G.insertNode(contourAt(sel.seg), sel.seg.i, 0.5);
    sel = { nodes: [{ s: sel.seg.s, c: sel.seg.c, n }], seg: null, handle: null };
  } else if (name === "same") {
    const two = pair();
    if (!two) return;
    const now = two.ends.map((e) => G.lineAngle(...e)) as [number, number];
    const want = G.sameAngles(...now, index as "first" | "second" | "average", mirrored);
    const lines: [G.Node, G.Node][] = [];
    const angles: number[] = [];
    for (const i of [0, 1] as const) {
      if (Math.abs(G.angleBetween(now[i], want[i])) < 1e-9) continue;
      const ends = G.turnEnds(...two.ends[i], i ? pivotEnd : pivotFirst);
      if (!ends) return say(`Both ends of the ${two.names[i]} line are locked: unlock one to turn it.`);
      lines.push(ends);
      angles.push(want[i]);
    }
    if (!lines.length) return say("The two lines already have the same angle.");
    if (!G.turnLines(lines, angles)) return say("Both lines would move the same point: change which end of one of them stays.");
  } else if (a === "apply-ref" && reference && sel.handle) {
    const n = nodeAt(sel.handle);
    G.moveHandle(n, sel.handle.which, G.rotateTo(n, n[sel.handle.which] as G.Pt, reference.angle));
  } else if (a === "apply-ref" && reference && sel.seg) {
    const ends = segmentEnds();
    if (!ends) return;
    const [pivot, moving] = ends;
    const to = G.rotateTo(pivot, moving, reference.angle);
    G.moveNode(moving, to.x - moving.x, to.y - moving.y);
  } else if (name === "del-stroke" && d.strokes[i]) {
    d.strokes.splice(i, 1);
    sel = { nodes: [], seg: null, handle: null };
    pen = null;
  } else if (a === "new-stroke") {
    endPen();
    d.strokes.push(newStroke());
    active = d.strokes.length - 1;
    tool = "pen";
  } else if (a === "round") {
    for (const s of d.strokes) G.roundContours(s.contours);
  } else if ((a === "toggle-closed" || a === "reverse") && sel.nodes[0]) {
    const c = contourAt(sel.nodes[0]);
    if (a === "reverse") {
      G.reverseContour(c);
      sel = { nodes: [], seg: null, handle: null };
    } else c.closed = !c.closed && c.nodes.length > 1;
  } else return;
  pushUndo(before);
  touch();
}

function pasteInto(replace: boolean) {
  const d = doc();
  let contours: G.Contour[];
  try {
    contours = toWorking(G.parsePath($<HTMLTextAreaElement>("paste-text").value.trim()));
    if (!contours.length) throw new Error("There is no path in the box.");
  } catch (e) {
    $("paste-error").textContent = (e as Error).message;
    return;
  }
  pushUndo();
  const s = newStroke();
  s.contours = contours;
  if (d.mode === "outline") {
    for (const c of contours) c.closed = true;
    (d.strokes[0] as M.Stroke).contours = contours;
  } else if (replace) d.strokes = [s];
  else d.strokes.push(s);
  active = d.strokes.length - 1;
  sel = { nodes: [], seg: null, handle: null };
  $<HTMLDialogElement>("paste").close();
  touch();
  if (!handView) fitView();
  renderCanvas();
}

async function revert() {
  const other = font.pairs[key];
  let letters = String.fromCodePoint(Number.parseInt(key, 16));
  if (other) letters += ` and ${String.fromCodePoint(Number.parseInt(other, 16))}`;
  const message = `Delete the saved edit of ${letters} (all weights)${
    Object.values(versions).some((v) => v.tags.length) ? ", WITH ITS TAGGED VERSIONS," : ""
  } and go back to the font's own drawing?`;
  if (other ? (await ask(message, ["Revert both", "Cancel"])) !== "Revert both" : !confirm(message)) return;
  clearTimeout(saveTimer);
  while (saving) await saving;
  document.body.inert = true;
  let reverted = false;
  saving = Promise.allSettled(font.weights.map((w) => send("DELETE", editUrl(key, w)))).then((results) => {
    results.forEach((r, i) => {
      if (r.status !== "fulfilled") return;
      const w = font.weights[i];
      delete edits[`${key}-${w}`];
      marked.delete(`${w}/${key}`);
    });
    differs.delete(key);
    if (["Draft", "Confirmed", "Differ"].includes(filter)) renderGrid();
    const failed = results.find((r) => r.status === "rejected");
    if (failed?.status === "rejected") {
      setStatus(`Could not revert: ${failed.reason.message}`);
      renderChrome();
      return;
    }
    dirty = false;
    pendingPairs.delete(key);
    reverted = true;
  });
  try {
    await saving;
  } finally {
    saving = null;
    document.body.inert = false;
  }
  if (!reverted) return;
  undoStack = [];
  redoStack = [];
  await openGlyph(key, true);
}

$("right").addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement;
  if (t.dataset.compare) applyCompare(t.dataset.compare as M.Extreme, t.value);
  else if (t.dataset.k && !versus) applyField(t.dataset.k, t);
});
// The space boxes are text boxes, so the arrow keys' steps are made here.
$("right").addEventListener("keydown", (e) => {
  const t = e.target as HTMLInputElement;
  if (!t.classList.contains("space") || versus || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
  const now = Number(t.value || Number.parseFloat(t.placeholder));
  if (!Number.isFinite(now)) return;
  e.preventDefault();
  t.value = `${Math.round((now + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1)) * 100) / 100}`;
  applyField(t.dataset.k as string, t);
});
$("right").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  if (b) action(b.dataset.a as string);
});
$("ghost-box").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-a]");
  if (b) action(b.dataset.a as string);
});
$("guide-list").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-guide]");
  if (!b) return;
  guideSel = b.dataset.guide as string;
  renderCanvas();
  renderGuides();
});
$("fonts").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-font]");
  if (b) selectFont(b.dataset.font as string);
  else if ((e.target as HTMLElement).closest("#add-font")) openAdd().catch(failedAdd);
});
$("weights").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-w]");
  if (b) setWeight(b.dataset.w as string);
});
$("filters").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-f]");
  if (!b) return;
  filter = b.dataset.f as string;
  renderGrid();
  renderChrome();
});
$("grid").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>(".cell");
  if (b) openGlyph(b.dataset.key as string);
});
$("search").addEventListener("input", () => {
  const v = $<HTMLInputElement>("search").value.trim();
  if (!v) return;
  const code = /^(?:u\+|0x)?([0-9a-f]{4,6})$/i.exec(v);
  const k = keyOfCp.get(code ? Number.parseInt(code[1] as string, 16) : (v.codePointAt(0) as number));
  if (k && k !== key) openGlyph(k);
});
$("linked").addEventListener("change", () => {
  const want = $<HTMLInputElement>("linked").checked;
  if (
    want &&
    !confirm(
      `Copy the ${weight} lines of this glyph onto the other weight? The other weight's own lines are replaced (Undo brings them back).`,
    )
  ) {
    return renderChrome();
  }
  pushUndo();
  linked = want;
  touch();
});
$("preview").addEventListener("click", async (e) => {
  const box = (e.target as Element).closest<SVGElement>("rect.pick");
  const { k, w } = box?.dataset ?? {};
  if (!k || !w) return;
  if (k === key || (await openGlyph(k))) setWeight(w);
});
$("preview-text").addEventListener("input", () => {
  renderPreview();
  saveSettings();
});
$("ghosts").addEventListener("input", () => {
  ghostText = $<HTMLInputElement>("ghosts").value;
  saveSettings();
  if (!handView) fitView();
  renderCanvas();
  renderChrome();
});
$("set").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-step]");
  const k = b?.dataset.step;
  if (!k || k === key) return;
  if (locks[k]) return say(lockedSay(String.fromCodePoint(Number.parseInt(k, 16))));
  openGlyph(k, true);
});
$("tool-select").addEventListener("click", () => setTool("select"));
$("tool-pen").addEventListener("click", () => setTool("pen"));
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
$("view-fill").addEventListener("click", () => {
  showFill = !showFill;
  saveSettings();
  renderAll();
});
$("view-built").addEventListener("click", toggleBuilt);
$("view-marks").addEventListener("click", toggleMarks);
$("view-centres").addEventListener("click", () => {
  showCentres = !showCentres;
  saveSettings();
  renderAll();
});
$("view-names").addEventListener("click", () => {
  showNames = !showNames;
  saveSettings();
  renderGrid();
  renderChrome();
});
$("view-snap").addEventListener("click", () => {
  snap = !snap;
  renderInspector();
  renderChrome();
});
$("zoom-in").addEventListener("click", () => zoom(0.8));
$("zoom-out").addEventListener("click", () => zoom(1.25));
$("zoom-fit").addEventListener("click", () => {
  if (versus) fitVersus();
  else fitView();
  renderCanvas();
});
$("revert").addEventListener("click", revert);
$("versus").addEventListener("click", (e) => {
  const id = (e.target as HTMLElement).closest("button")?.id;
  if (id === "versus-leave") leaveVersus();
  else if (id === "versus-side" || id === "versus-over") {
    versusMode = id === "versus-side" ? "side" : "over";
    fitVersus();
  } else return;
  renderAll();
});
$("moved-take").addEventListener("click", takeFontDrawing);
$("moved-keep").addEventListener("click", keepDraft);
$("confirm").addEventListener("click", () => confirmNow());
$("other").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-other]");
  if (b) setOther(otherMode === b.dataset.other ? "" : (b.dataset.other as typeof otherMode));
});
$("tabs").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-tab]");
  if (!b) return;
  panel = b.dataset.tab as string;
  localStorage.setItem("moji-panel", panel);
  showPanel();
  renderCanvas();
});
showPanel();
$("paste-replace").addEventListener("click", () => pasteInto(true));
$("paste-add").addEventListener("click", () => pasteInto(false));
window.addEventListener("beforeunload", () => {
  sendSettings();
  if (dirty && !document.body.inert) saveNow(undefined, true);
});
new ResizeObserver(() => {
  if (!docs[weight]) return;
  if (versus) {
    fitVersus();
    return renderCanvas();
  }
  if (!handView) {
    fitView();
    return renderCanvas();
  }
  const aspect = svg.clientWidth / Math.max(1, svg.clientHeight);
  const cy = view.y + view.h / 2;
  view.h = view.w / aspect;
  view.y = cy - view.h / 2;
  renderCanvas();
}).observe(svg);

let listNow: FontsNow = { list: "", found: false, lookIn: "", clones: { where: "", megabytes: 0, seconds: 0 }, fonts: [] };
let way = "look";
let oneFound: FoundFont | null = null;

/** The fonts of this computer's list, read again, with a button for each one that has a font file. */
async function readFonts() {
  listNow = await getJson<FontsNow>("/api/fonts");
  $("fonts").innerHTML =
    listNow.fonts
      .filter((f) => f.weights.length)
      .map(
        (f) =>
          `<button type="button" data-font="${f.id}" class="${font?.id === f.id ? "on" : ""}" title="${esc(f.where)} · ${f.mode === "skeleton" ? "centre lines" : "outlines from the font file"}">${esc(f.name)}</button>`,
      )
      .join("") +
    '<button type="button" id="add-font" title="Add fonts from this computer, see where each one is kept, or take one out of the list">Add font…</button>';
  return listNow;
}

async function call<T>(method: "POST" | "DELETE", url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  const got = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(got.error ?? `${url}: ${r.status}`);
  return got;
}

const saidAdd = (text: string) => {
  $("add-said").textContent = text;
};

const foundLine = (f: FoundFont, tick: boolean) =>
  `<label class="line">${tick ? `<input type="checkbox" value="${esc(f.path)}" ${f.listed ? "disabled" : f.hasFolder ? "checked" : ""} aria-label="Add ${esc(f.name)}" />` : "<span></span>"}<span class="name" title="${esc(f.name)}">${esc(f.name)}</span><span title="${esc(f.weights.join(", "))}">${f.weights.length ? esc(f.weights.join(", ")) : "no font file"}</span><span title="${esc(f.path)}">${esc(f.path)}</span><span class="state">${f.listed ? "in the list" : f.hasFolder ? "has editor work" : "no moji-editor folder yet"}</span></label>`;

function lookButtons() {
  const boxes = [...$("look-found").querySelectorAll<HTMLInputElement>("input:not(:disabled)")];
  $<HTMLButtonElement>("look-add").disabled = !boxes.some((b) => b.checked);
  $<HTMLButtonElement>("look-all").disabled = !boxes.length;
  $("look-go").textContent = listNow.lookIn && $<HTMLInputElement>("look-path").value.trim() === listNow.lookIn ? "Look again" : "Look";
}

async function look(after = "") {
  const path = $<HTMLInputElement>("look-path").value.trim();
  saidAdd("Looking…");
  const got = await call<{ folder: string; found: FoundFont[]; looked: number; said: string }>("POST", "/api/list/look", { path });
  if (got.looked) {
    $<HTMLInputElement>("look-path").value = got.folder;
    listNow.lookIn = got.folder;
  }
  $("look-found").innerHTML = got.found.map((f) => foundLine(f, true)).join("");
  const open = got.found.filter((f) => !f.listed).length;
  saidAdd(
    after ||
      got.said ||
      (got.found.length
        ? `${got.found.length} found in ${got.folder} (${got.looked} folders read), ${open} not yet in the list. The ones with editor work are ticked.`
        : `No font was found in ${got.folder} or in the folders directly inside it (${got.looked} read).`),
  );
  lookButtons();
}

async function checkOne() {
  const path = $<HTMLInputElement>("one-path").value.trim();
  const got = await call<{ found: FoundFont | null; said: string }>("POST", "/api/list/check", { path });
  oneFound = got.found;
  $("one-found").innerHTML = got.found ? foundLine(got.found, false) : "";
  $<HTMLButtonElement>("one-add").disabled = !got.found || Boolean(got.found.listed);
  saidAdd(got.said || (got.found?.listed ? "This font is already in the list." : "Found. Add it to work on it."));
}

async function addFonts(paths: string[]) {
  const got = await call<{ added: string[]; said: string[] }>("POST", "/api/list/add", { paths });
  await readFonts();
  const names = got.added.map((id) => listNow.fonts.find((f) => f.id === id)?.name ?? id);
  const said = [...(names.length ? [`Added: ${names.join(", ")}.`] : []), ...got.said].join(" ") || "Nothing was added.";
  if (way === "look") await look(said);
  else {
    if (oneFound) await checkOne();
    saidAdd(said);
  }
  const first = got.added.find((id) => listNow.fonts.find((f) => f.id === id)?.weights.length);
  if (!font && first) await selectFont(first);
}

function renderListed() {
  $("list-note").textContent = `The list is kept on this computer only, in ${listNow.list}. Taking a font out of the list deletes no file.`;
  $("list-found").innerHTML = listNow.fonts.length
    ? listNow.fonts
        .map(
          (f) =>
            `<div class="line"><span></span><span class="name" title="${esc(f.name)}">${esc(f.name)}</span><span>${f.weights.length ? esc(f.weights.join(", ")) : f.there ? "no font file" : "folder not found"}</span><span title="The font: ${esc(f.where)}&#10;Work on it is kept in: ${esc(f.kept)}${f.git ? `&#10;Copied from: ${esc(f.git)}` : ""}">${esc(f.where)}${f.git ? ` · copied from ${esc(f.git)}` : ""}${f.readOnly ? ` · read-only, work kept in ${esc(f.kept)}` : ""}</span>${f.fixed ? "<span></span>" : `<button type="button" data-remove="${f.id}">Remove from list</button>`}</div>`,
        )
        .join("")
    : '<p class="hint">No font is in the list yet.</p>';
}

function showWay(next: string) {
  way = next;
  for (const b of $("add-ways").querySelectorAll<HTMLElement>("[data-way]")) {
    b.classList.toggle("on", b.dataset.way === way);
    b.setAttribute("aria-selected", String(b.dataset.way === way));
    $(`way-${b.dataset.way}`).hidden = b.dataset.way !== way;
  }
  if (way === "list") renderListed();
  if (way === "git")
    $("git-note").textContent =
      `The https address of a public repository. Its newest state is copied into this editor's own folder (${listNow.clones.where}) and is only ever read there: nothing from the repository is run (no hooks, no submodules, no large-file downloads, no scripts it names), and your work on it is kept in this editor, not in the copy. Copying stops at ${listNow.clones.megabytes} MB or ${listNow.clones.seconds} seconds.`;
}

async function cloneFont() {
  const url = $<HTMLInputElement>("git-url").value.trim();
  $<HTMLButtonElement>("git-go").disabled = true;
  saidAdd(`Copying… this stops by itself at ${listNow.clones.megabytes} MB or ${listNow.clones.seconds} seconds.`);
  try {
    const got = await call<{ added?: string; said?: string }>("POST", "/api/list/clone", { url });
    if (!got.added) return saidAdd(got.said ?? "Nothing was copied.");
    await readFonts();
    const f = listNow.fonts.find((x) => x.id === got.added);
    saidAdd(`Added: ${f?.name ?? got.added}, read-only, in ${f?.where}.`);
    $<HTMLInputElement>("git-url").value = "";
    if (!font && f?.weights.length) await selectFont(f.id);
  } finally {
    $<HTMLButtonElement>("git-go").disabled = false;
  }
}

async function openAdd(first = listNow.ways?.[0] ?? "look") {
  saidAdd("");
  if (listNow.ways)
    for (const b of $("add-ways").querySelectorAll<HTMLElement>("[data-way]")) b.hidden = !listNow.ways.includes(b.dataset.way as string);
  showWay(first);
  $<HTMLButtonElement>("one-add").disabled = !oneFound || Boolean(oneFound.listed);
  if (!$<HTMLInputElement>("look-path").value) $<HTMLInputElement>("look-path").value = listNow.lookIn;
  lookButtons();
  if (!$<HTMLDialogElement>("add").open) $<HTMLDialogElement>("add").showModal();
  if (first === "look") $("look-path").focus();
  if (first === "look" && listNow.lookIn && $<HTMLInputElement>("look-path").value === listNow.lookIn) await look();
}

async function removeFont(id: string) {
  const f = listNow.fonts.find((x) => x.id === id);
  if (!f) return;
  const answer = await ask(
    `Take ${f.name} out of the list? No file is deleted: the font stays in ${f.where} and the work on it in ${f.kept}.`,
    ["Remove from list", "Cancel"],
  );
  if (answer !== "Remove from list") return;
  if (font?.id === id) {
    await saveNow();
    if (dirty) return;
    sendSettings();
  }
  await call("DELETE", `/api/list/${id}`);
  if (font?.id === id) {
    history.replaceState(null, "", location.pathname);
    return location.reload();
  }
  await readFonts();
  renderListed();
  saidAdd(`${f.name} is out of the list. Its files are where they were: ${f.where}`);
}

const failedAdd = (e: Error) => saidAdd(`That did not work: ${e.message}`);
$("add-ways").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-way]");
  if (b) showWay(b.dataset.way as string);
});
$("look-go").addEventListener("click", () => look().catch(failedAdd));
$("look-path").addEventListener("input", lookButtons);
$("look-path").addEventListener("keydown", (e) => {
  if (e.key === "Enter") look().catch(failedAdd);
});
$("look-found").addEventListener("change", lookButtons);
$("look-add").addEventListener("click", () =>
  addFonts([...$("look-found").querySelectorAll<HTMLInputElement>("input:checked:not(:disabled)")].map((b) => b.value)).catch(failedAdd),
);
$("look-all").addEventListener("click", () =>
  addFonts([...$("look-found").querySelectorAll<HTMLInputElement>("input:not(:disabled)")].map((b) => b.value)).catch(failedAdd),
);
$("git-go").addEventListener("click", () => cloneFont().catch(failedAdd));
$("git-url").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !$<HTMLButtonElement>("git-go").disabled) cloneFont().catch(failedAdd);
});
$("one-check").addEventListener("click", () => checkOne().catch(failedAdd));
$("one-path").addEventListener("keydown", (e) => {
  if (e.key === "Enter") checkOne().catch(failedAdd);
});
$("one-add").addEventListener("click", () => {
  if (oneFound) addFonts([oneFound.path]).catch(failedAdd);
});
$("list-found").addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>("[data-remove]");
  if (b) removeFont(b.dataset.remove as string).catch(failedAdd);
});
$("add-close").addEventListener("click", () => $<HTMLDialogElement>("add").close());

async function init() {
  const { fonts } = await readFonts();
  const [id, w, k] = decodeURIComponent(location.hash.slice(1)).split("/");
  const start = fonts.find((f) => f.id === id && f.weights.length) ?? fonts.find((f) => f.weights.length);
  if (start) return selectFont(start.id, w, k);
  setStatus(
    fonts.length
      ? "No font file was found for any font in the list."
      : 'No font is in the list yet: "Add font" finds the ones on this computer.',
  );
  await openAdd(fonts.length ? "list" : undefined);
}

init().catch((e: Error) => {
  setStatus(e.message);
});

/** The most drafts one sheet shows, so the picture stays one a browser can draw and the server will take. */
const SHEET_DRAFTS = 60;

/** One glyph for the sheet: the drawing in the script's own heights, through the build's Bold fit. */
function sheetDrawing(d: M.Doc, fit: Fit | null, label: string): Drawing {
  const m = M.docMetrics(d);
  const inner = fit ? `<g transform="matrix(1 0 0 ${fit.sy} 0 ${fit.ty})">${strokesMarkup(d)}</g>` : strokesMarkup(d);
  return { markup: `<g transform="translate(${m.shift} 0)">${inner}</g>`, advance: m.advance, label };
}

/** The font's own drawing of a glyph as the build shows it, or null. */
function sheetBefore(w: string, k: string, label: string): Drawing | null {
  const d = k === key ? (originals[w] ?? null) : originalDoc(w, k);
  if (!d) return null;
  const regular = isBold(w) && font.mode === "skeleton" ? (k === key ? originals.Regular : originalDoc("Regular", k)) : null;
  return sheetDrawing(d, regular ? M.boldFit(regular, d, font.bold) : null, label);
}

const drawn = (d: M.Doc) =>
  JSON.stringify([d.strokes.map((s) => [G.serialisePath(s.contours), s.width, s.trim]), d.sides, M.docMetrics(d).advance]);

async function sheetInput(chosen: string, line: string): Promise<SheetInput> {
  const keys = (text: string) => [...text].map((c) => keyOfCp.get(c.codePointAt(0) as number));
  const characters = [...new Set(keys(chosen).filter((k): k is string => Boolean(k)))];
  const edited = [...new Set(Object.values(edits).map((e) => e.codepoint))];
  if (dirty && !edited.includes(key)) edited.push(key);
  const needed = [...new Set([...characters, ...edited, ...keys(line).filter((k): k is string => Boolean(k))])];
  for (const w of font.weights) await ensureOutlines(w, needed);
  const nameOf = (k: string) => String.fromCodePoint(Number.parseInt(k, 16));
  const now = (w: string, k: string, label: string) => {
    const d = effectiveDoc(w, k);
    return d ? sheetDrawing(d, fitFor(w, k), label) : null;
  };
  const drafts: Drawing[][] = [];
  const order = font.chars.map((c) => c[1]);
  for (const k of edited.sort((a, b) => order.indexOf(a) - order.indexOf(b)))
    for (const w of font.weights) {
      const is = effectiveDoc(w, k);
      const was = k === key ? originals[w] : originalDoc(w, k);
      if (!is || !was || drawn(is) === drawn(was)) continue;
      const before = sheetBefore(w, k, `${nameOf(k)} ${w} before`);
      const after = now(w, k, "after");
      if (before && after) drafts.push([before, after]);
    }
  return {
    name: font.name,
    upm: font.upm,
    baseline: font.baseline,
    characters: characters.map((k) => font.weights.flatMap((w) => now(w, k, `${nameOf(k)} ${w}`) ?? [])),
    drafts: drafts.slice(0, SHEET_DRAFTS),
    more: Math.max(0, drafts.length - SHEET_DRAFTS),
    words: font.weights.map((weight) => ({
      weight,
      glyphs: line.trim() ? keys(line).map((k) => (k ? now(weight, k, "") : null)) : [],
    })),
  };
}

let sheetTurn = 0;
let sheetTimer = 0;
/** The picture in the dialog, which is the very file that is saved or downloaded. */
let sheetPng = "";

async function drawSheet() {
  const turn = ++sheetTurn;
  sheetPng = "";
  for (const id of ["sheet-save", "sheet-download"]) $<HTMLButtonElement>(id).disabled = true;
  try {
    const input = await sheetInput($<HTMLInputElement>("sheet-chars").value, $<HTMLInputElement>("sheet-words").value);
    const { svg: markup, width, height } = sheetSvg(input);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(img, 0, 0);
    if (turn !== sheetTurn) return;
    sheetPng = canvas.toDataURL("image/png");
    $<HTMLImageElement>("sheet-image").src = sheetPng;
    for (const id of ["sheet-save", "sheet-download"]) $<HTMLButtonElement>(id).disabled = false;
  } catch (e) {
    if (turn === sheetTurn) $("sheet-said").textContent = `Could not draw the sheet: ${(e as Error).message}`;
  }
}

$("sheet-open").addEventListener("click", () => {
  if (!docs[weight]) return;
  endPen();
  const current = String.fromCodePoint(Number.parseInt(key, 16));
  $<HTMLInputElement>("sheet-chars").value = [...new Set([current, ...ghostText.replace(/\s/g, "")])].join("");
  $<HTMLInputElement>("sheet-words").value = $<HTMLInputElement>("preview-text").value;
  $<HTMLInputElement>("sheet-name").value ||= "sheet";
  $("sheet-said").textContent = "";
  $("sheet-save").textContent = {
    folder: "Save to the font's repository",
    legacy: "Save to the font's repository",
    overlay: "Save to the editor's copy",
    browser: "Save in this browser",
  }[font.store.kind];
  $<HTMLImageElement>("sheet-image").removeAttribute("src");
  $<HTMLDialogElement>("sheet").showModal();
  drawSheet();
});
for (const id of ["sheet-chars", "sheet-words"])
  $(id).addEventListener("input", () => {
    clearTimeout(sheetTimer);
    sheetPng = "";
    for (const b of ["sheet-save", "sheet-download"]) $<HTMLButtonElement>(b).disabled = true;
    sheetTimer = window.setTimeout(drawSheet, 300);
  });
$("sheet-save").addEventListener("click", async () => {
  const body = JSON.stringify({ name: $<HTMLInputElement>("sheet-name").value, png: sheetPng.split(",")[1] });
  if (body.length > 3_900_000) {
    $("sheet-said").textContent = "This sheet is too large to save here. Use Download, or choose fewer characters.";
    return;
  }
  try {
    const got = await send("POST", `/api/sheets/${font.id}`, body);
    $("sheet-said").textContent = `Saved ${got.saved}`;
  } catch (e) {
    $("sheet-said").textContent = `Could not save the sheet: ${(e as Error).message}`;
  }
});
$("sheet-download").addEventListener("click", () => {
  const link = document.createElement("a");
  const day = new Date().toLocaleDateString("en-CA");
  link.download = `${day}-${$<HTMLInputElement>("sheet-name").value.trim() || "sheet"}.png`;
  link.href = sheetPng;
  link.click();
});
$("sheet-close").addEventListener("click", () => $<HTMLDialogElement>("sheet").close());
