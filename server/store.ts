import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

/** The folder a font's repository keeps for the editor: font.json, guides.json, glyphs/. */
export const FOLDER = "moji-editor";
export const KEY = /^[0-9A-F]{4,6}-[A-Za-z0-9]+$/;
const CAPS = { fontJson: 256_000, guides: 256_000, glyph: 4_000_000, centreLines: 32_000_000 };

/** A height the font itself names. `line` marks a height of the centre line, which a fitted view draws where the build puts it. */
export type InkAlign = "left" | "centre" | "right";
export type FontGuide = { y: number; label: string; line?: boolean };
export type OwnGuide = { id: string; axis: "x" | "y"; at: number; label: string; locked: boolean; glyph: string | null };
export type FontJson = {
  format?: string;
  name?: string;
  weights?: Record<string, string>;
  guides?: FontGuide[];
  preview?: string;
  references?: string;
  ghostInk?: InkAlign;
  licence?: string;
  centreLines?: string;
  adapter?: { script: string; python?: string; env?: Record<string, string> };
  theme?: Record<string, string>;
};
/** One line of the local list of fonts. `font` stands in for a font.json the font's repository does not have yet. */
export type Entry = { id: string; path: string; readOnly?: boolean; runAdapter?: boolean; font?: FontJson };
/** Where the editor keeps its own things: the local list, its data folder, and the edits folder of before. */
export type Places = { list: string; data: string; edits: string };
export type Font = {
  id: string;
  name: string;
  root: string;
  folder: string;
  readOnly: boolean;
  weights: Record<string, string>;
  guides?: FontGuide[];
  preview: string;
  references: string;
  ghostInk: InkAlign;
  licence: string;
  theme: Record<string, string>;
  centreLines: string | null;
  adapter: { script: string; python: string; env: Record<string, string>; allowed: boolean } | null;
  problems: string[];
};
export type Store = { kind: "folder" | "legacy" | "overlay"; dir: string; glyphs: string };

const expandHome = (p: string) => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;

/**
 * A path named inside a font's repository, made absolute. Null unless it is relative, has no ".." and no odd characters,
 * and stays inside the repository even after links are followed. (An interpreter in a virtual environment is a link
 * to one outside, so for that one path the links are not followed; it is only ever run with the list's say-so.)
 */
export function inside(root: string, rel: unknown, followLinks = true): string | null {
  if (!text(rel, 1024) || !rel || rel.includes("\0") || isAbsolute(rel) || /^[a-zA-Z]:/.test(rel) || rel.startsWith("~")) return null;
  if (rel.split(/[\\/]/).includes("..")) return null;
  const full = resolve(root, rel);
  if (!full.startsWith(root + sep)) return null;
  if (followLinks && existsSync(full) && existsSync(root)) {
    const real = realpathSync(full);
    if (real !== realpathSync(root) && !real.startsWith(realpathSync(root) + sep)) return null;
  }
  return full;
}

function readJson(path: string, cap: number): unknown {
  if (!existsSync(path)) return undefined;
  if (statSync(path).size > cap) throw new Error(`${path} is larger than ${cap} bytes`);
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Keep only the fields of a font.json that have the right type and size; say what was dropped. */
export function cleanFontJson(raw: unknown): { font: FontJson; problems: string[] } {
  const font: FontJson = {};
  const problems: string[] = [];
  if (!isRecord(raw)) return { font, problems: ["font.json is not an object"] };
  const bad = (what: string) => {
    problems.push(`font.json: ${what} was ignored`);
  };
  if (raw.name !== undefined) {
    if (text(raw.name, 100) && raw.name) font.name = raw.name;
    else bad("name");
  }
  for (const k of ["preview", "references", "licence", "centreLines"] as const) {
    const max = k === "preview" ? 500 : k === "references" ? 40 : 300;
    if (raw[k] === undefined) continue;
    if (text(raw[k], max)) font[k] = raw[k] as string;
    else bad(k);
  }
  if (raw.ghostInk !== undefined) {
    if (raw.ghostInk === "left" || raw.ghostInk === "centre" || raw.ghostInk === "right") font.ghostInk = raw.ghostInk;
    else bad("ghostInk");
  }
  if (raw.weights !== undefined) {
    const entries = isRecord(raw.weights) ? Object.entries(raw.weights) : [];
    const good = entries.filter(([w, p]) => /^[A-Za-z0-9][A-Za-z0-9 ]{0,39}$/.test(w) && text(p, 1024));
    if (!good.length || good.length !== entries.length || good.length > 20) bad("some of weights");
    if (good.length) font.weights = Object.fromEntries(good.slice(0, 20)) as Record<string, string>;
  }
  if (raw.guides !== undefined) {
    const list = Array.isArray(raw.guides) ? raw.guides : [];
    const good = list.filter(
      (g): g is FontGuide => isRecord(g) && typeof g.y === "number" && Number.isFinite(g.y) && Math.abs(g.y) < 1e5 && text(g.label, 60),
    );
    if (!Array.isArray(raw.guides) || good.length !== list.length || good.length > 100) bad("some of guides");
    font.guides = good.slice(0, 100).map((g) => ({ y: g.y, label: g.label, ...(g.line === true ? { line: true } : {}) }));
  }
  if (raw.adapter !== undefined) {
    const a = raw.adapter;
    const env =
      isRecord(a) && isRecord(a.env) ? Object.entries(a.env).filter(([k, v]) => /^[A-Z_][A-Z0-9_]{0,60}$/.test(k) && text(v, 1024)) : [];
    if (isRecord(a) && text(a.script, 1024) && (a.python === undefined || text(a.python, 1024)))
      font.adapter = {
        script: a.script,
        ...(a.python ? { python: a.python as string } : {}),
        ...(env.length ? { env: Object.fromEntries(env.slice(0, 20)) as Record<string, string> } : {}),
      };
    else bad("adapter");
  }
  if (raw.theme !== undefined) {
    const good = isRecord(raw.theme)
      ? Object.entries(raw.theme).filter(([k, v]) => /^[a-z]{1,20}$/.test(k) && typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v))
      : [];
    if (!isRecord(raw.theme) || good.length !== Object.keys(raw.theme).length) bad("some of theme");
    font.theme = Object.fromEntries(good.slice(0, 20)) as Record<string, string>;
  }
  return { font, problems };
}

/** The local list of fonts. A missing list is an empty one. */
export function readList(places: Places): Entry[] {
  const raw = readJson(places.list, CAPS.fontJson);
  const list = isRecord(raw) && Array.isArray(raw.fonts) ? raw.fonts : [];
  return list.filter(
    (e): e is Entry => isRecord(e) && typeof e.id === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(e.id) && text(e.path, 2048),
  );
}

function findFontFiles(root: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const dir of ["", "fonts", "fonts/ttf", "fonts/otf"]) {
    const full = join(root, dir);
    if (!existsSync(full) || !statSync(full).isDirectory()) continue;
    for (const name of readdirSync(full).sort()) {
      if (!/\.(ttf|otf)$/i.test(name) || Object.keys(found).length >= 12) continue;
      const stem = name.replace(/\.[^.]+$/, "");
      const weight = (stem.includes("-") ? stem.slice(stem.lastIndexOf("-") + 1) : "Regular").replace(/[^A-Za-z0-9]/g, "") || "Regular";
      if (!found[weight]) found[weight] = join(dir, name);
    }
  }
  return found;
}

/** Where a font's work is read and written. Looked up on every request, so a folder that appears is used at once. */
export function storeOf(font: Pick<Font, "id" | "folder" | "readOnly">, places: Places): Store {
  if (font.readOnly) {
    const dir = join(places.data, "overlay", font.id);
    return { kind: "overlay", dir, glyphs: join(dir, "glyphs") };
  }
  const legacy = join(places.edits, font.id);
  if (!existsSync(font.folder) && existsSync(legacy) && readdirSync(legacy).some((n) => n.endsWith(".json")))
    return { kind: "legacy", dir: legacy, glyphs: legacy };
  return { kind: "folder", dir: font.folder, glyphs: join(font.folder, "glyphs") };
}

/** Everything the editor knows about one font of the list: the folder in its repository first, the list's stand-in after. */
export function resolveFont(entry: Entry, places: Places): Font {
  const root = resolve(expandHome(entry.path));
  const folder = join(root, FOLDER);
  const problems: string[] = [];
  let source: FontJson = {};
  try {
    const own = readJson(join(folder, "font.json"), CAPS.fontJson);
    const cleaned = cleanFontJson(own === undefined ? (entry.font ?? {}) : own);
    source = cleaned.font;
    problems.push(...cleaned.problems);
  } catch (e) {
    problems.push(`font.json could not be read: ${(e as Error).message}`);
  }
  const readOnly = entry.readOnly === true;
  const store = storeOf({ id: entry.id, folder, readOnly }, places);
  if (store.kind !== "folder") {
    try {
      const over = cleanFontJson(readJson(join(store.dir, "font.json"), CAPS.fontJson) ?? {}).font;
      if (over.preview !== undefined) source.preview = over.preview;
      if (over.references !== undefined) source.references = over.references;
      if (over.ghostInk !== undefined) source.ghostInk = over.ghostInk;
    } catch {
      problems.push("the editor's own copy of this font's settings could not be read");
    }
  }
  const weights: Record<string, string> = {};
  for (const [w, rel] of Object.entries(source.weights ?? findFontFiles(root))) {
    const full = inside(root, rel);
    if (full) weights[w] = full;
    else problems.push(`weight ${w}: the path must be inside the font's folder`);
  }
  const lines = inside(root, source.centreLines ?? join(FOLDER, "centre-lines.json"));
  let adapter: Font["adapter"] = null;
  if (source.adapter) {
    const script = inside(root, source.adapter.script);
    const named = source.adapter.python ?? "python3";
    const python = named.includes("/") ? inside(root, named, false) : /^[A-Za-z0-9._-]+$/.test(named) ? named : null;
    if (script && python) adapter = { script, python, env: source.adapter.env ?? {}, allowed: !readOnly && entry.runAdapter === true };
    else problems.push("adapter: the script and the interpreter must be inside the font's folder");
  }
  return {
    id: entry.id,
    name: source.name ?? entry.id,
    root,
    folder,
    readOnly,
    weights,
    guides: source.guides,
    preview: source.preview ?? "",
    references: source.references ?? "",
    ghostInk: source.ghostInk ?? "left",
    licence: source.licence ?? "",
    theme: source.theme ?? {},
    centreLines: lines && existsSync(lines) && statSync(lines).size <= CAPS.centreLines ? lines : null,
    adapter,
    problems,
  };
}

/** JSON with one flat item per line inside lists, so a change to one guide is one line of a diff. */
export function pretty(value: unknown, indent = ""): string {
  const flat = (v: unknown) => !isRecord(v) || Object.values(v).every((x) => !isRecord(x) && !(Array.isArray(x) && x.some(isRecord)));
  if (Array.isArray(value)) {
    if (!value.length || value.every((v) => !isRecord(v) && !Array.isArray(v))) return JSON.stringify(value);
    return `[\n${value.map((v) => `${indent}  ${flat(v) ? JSON.stringify(v) : pretty(v, `${indent}  `)}`).join(",\n")}\n${indent}]`;
  }
  if (!isRecord(value)) return JSON.stringify(value);
  const rows = Object.entries(value).filter(([, v]) => v !== undefined);
  if (!rows.length) return "{}";
  return `{\n${rows.map(([k, v]) => `${indent}  ${JSON.stringify(k)}: ${pretty(v, `${indent}  `)}`).join(",\n")}\n${indent}}`;
}

function glyphsIn(dir: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const key = name.replace(/\.json$/, "");
    if (!name.endsWith(".json") || !KEY.test(key)) continue;
    try {
      out[key] = readJson(join(dir, name), CAPS.glyph);
    } catch {
      console.error(`skipped unreadable glyph file ${join(dir, name)}`);
    }
  }
  return out;
}

/** Every saved glyph of a font. For a read-only font the editor's own copies lie over the repository's; null there means removed. */
export function readGlyphs(font: Font, places: Places): Record<string, unknown> {
  const store = storeOf(font, places);
  const all = store.kind === "overlay" ? { ...glyphsIn(join(font.folder, "glyphs")), ...glyphsIn(store.glyphs) } : glyphsIn(store.glyphs);
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null));
}

export function writeGlyph(font: Font, places: Places, key: string, body: unknown): string {
  if (!KEY.test(key) || !isRecord(body) || !text(body.format, 40)) throw new Error("not a glyph file");
  const store = storeOf(font, places);
  mkdirSync(store.glyphs, { recursive: true });
  describeFolder(font, store);
  const file = join(store.glyphs, `${key}.json`);
  writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}

export function removeGlyph(font: Font, places: Places, key: string): string {
  if (!KEY.test(key)) throw new Error("not a glyph file");
  const store = storeOf(font, places);
  const file = join(store.glyphs, `${key}.json`);
  if (store.kind === "overlay" && existsSync(join(font.folder, "glyphs", `${key}.json`))) {
    mkdirSync(store.glyphs, { recursive: true });
    writeFileSync(file, "null\n");
  } else rmSync(file, { force: true });
  return file;
}

/** A folder the editor has just made in a font's repository says what the font is, so the next person needs no list entry. */
function describeFolder(font: Font, store: Store) {
  const file = join(store.dir, "font.json");
  if (store.kind === "folder" && !existsSync(file)) writeFileSync(file, `${pretty(fontJsonOf(font))}\n`);
}

export function cleanGuides(raw: unknown): OwnGuide[] {
  const list = isRecord(raw) && Array.isArray(raw.guides) ? raw.guides : [];
  return list
    .filter(
      (g): g is OwnGuide =>
        isRecord(g) &&
        text(g.id, 40) &&
        /^[A-Za-z0-9_-]+$/.test(g.id) &&
        (g.axis === "x" || g.axis === "y") &&
        typeof g.at === "number" &&
        Number.isFinite(g.at) &&
        Math.abs(g.at) < 1e5 &&
        (g.label === undefined || text(g.label, 60)) &&
        (g.glyph === undefined || g.glyph === null || (typeof g.glyph === "string" && /^[0-9A-F]{4,6}$/.test(g.glyph))),
    )
    .slice(0, 500)
    .map((g) => ({ id: g.id, axis: g.axis, at: g.at, label: g.label ?? "", locked: g.locked === true, glyph: g.glyph ?? null }));
}

/** The guides people added. A read-only font's are the editor's own copy once there is one, else the repository's. */
export function readGuides(font: Font, places: Places): OwnGuide[] {
  const store = storeOf(font, places);
  for (const dir of store.kind === "overlay" ? [store.dir, font.folder] : [store.dir]) {
    try {
      const raw = readJson(join(dir, "guides.json"), CAPS.guides);
      if (raw !== undefined) return cleanGuides(raw);
    } catch {
      console.error(`skipped unreadable guides file in ${dir}`);
    }
  }
  return [];
}

export function writeGuides(font: Font, places: Places, body: unknown): OwnGuide[] {
  const guides = cleanGuides(body);
  const store = storeOf(font, places);
  mkdirSync(store.dir, { recursive: true });
  describeFolder(font, store);
  writeFileSync(join(store.dir, "guides.json"), `${pretty({ format: "moji-editor/guides/1", guides })}\n`);
  return guides;
}

/** The font.json a font's folder gets: paths relative to the repository, keys in one fixed order. */
export function fontJsonOf(font: Font): FontJson {
  const rel = (p: string) => relative(font.root, p).split(sep).join("/");
  return {
    format: "moji-editor/font/1",
    name: font.name,
    weights: Object.fromEntries(Object.entries(font.weights).map(([w, p]) => [w, rel(p)])),
    ...(font.guides ? { guides: font.guides } : {}),
    preview: font.preview,
    references: font.references,
    ...(font.ghostInk !== "left" ? { ghostInk: font.ghostInk } : {}),
    ...(font.licence ? { licence: font.licence } : {}),
    ...(font.adapter
      ? {
          adapter: {
            script: rel(font.adapter.script),
            python: font.adapter.python.includes(sep) ? rel(font.adapter.python) : font.adapter.python,
            ...(Object.keys(font.adapter.env).length ? { env: font.adapter.env } : {}),
          },
        }
      : {}),
    ...(Object.keys(font.theme).length ? { theme: font.theme } : {}),
  };
}

/** Keep the preview text, the reference characters and the ghost rule with the font: in its folder, or in the editor's own copy. */
export function writeSettings(font: Font, places: Places, body: unknown): void {
  const next = cleanFontJson(isRecord(body) ? { preview: body.preview, references: body.references, ghostInk: body.ghostInk } : {}).font;
  const store = storeOf(font, places);
  mkdirSync(store.dir, { recursive: true });
  const file = join(store.dir, "font.json");
  const now =
    store.kind === "folder"
      ? ((readJson(file, CAPS.fontJson) as FontJson | undefined) ?? fontJsonOf(font))
      : cleanFontJson(readJson(file, CAPS.fontJson) ?? {}).font;
  writeFileSync(file, `${pretty({ ...now, ...next })}\n`);
}

/**
 * True when a request is one the editor's own page can have made. Every request must name this server as its host, so
 * a page elsewhere cannot reach it under another name. A request that changes something must also not come from
 * another site: its Origin, when there is one, is this server, and the browser does not mark it as cross-site.
 */
export function ownRequest(
  headers: { host?: string; origin?: string; "sec-fetch-site"?: string | string[] },
  port: number,
  changes: boolean,
): boolean {
  const hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  if (!hosts.includes(headers.host ?? "")) return false;
  if (!changes) return true;
  if (headers.origin !== undefined && !hosts.some((h) => headers.origin === `http://${h}`)) return false;
  const site = headers["sec-fetch-site"];
  return site === undefined || site === "same-origin" || site === "none";
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(num);

/**
 * Centre lines as the editor reads them, from a file that may come from anywhere: only the fields the editor uses,
 * each with the right type, and a glyph that does not fit is left out. Null when the file is not centre lines at all.
 */
export function cleanCentreLines(raw: unknown) {
  if (!isRecord(raw) || !isRecord(raw.weights)) return null;
  const weights: Record<string, { glyphs: Record<string, unknown>; cmap: Record<string, string> }> = {};
  for (const [w, src] of Object.entries(raw.weights).slice(0, 20)) {
    if (!/^[A-Za-z0-9][A-Za-z0-9 ]{0,39}$/.test(w) || !isRecord(src) || !isRecord(src.glyphs)) continue;
    const glyphs: Record<string, unknown> = {};
    for (const [name, g] of Object.entries(src.glyphs).slice(0, 70000)) {
      if (!/^(space|uni[0-9A-F]{4,6})$/.test(name) || !isRecord(g) || !Array.isArray(g.strokes) || g.strokes.length > 64) continue;
      const strokes = g.strokes.filter(
        (s): s is Record<string, unknown> =>
          isRecord(s) &&
          text(s.d, 20000) &&
          num(s.width) &&
          num(s.weight) &&
          (s.gain === null || s.gain === undefined || num(s.gain)) &&
          (s.trim === null || s.trim === undefined || pair(s.trim)) &&
          (s.m === null || s.m === undefined || (Array.isArray(s.m) && s.m.length === 6 && s.m.every(num))),
      );
      if (strokes.length !== g.strokes.length || !text(g.char, 8) || !pair(g.sides) || !num(g.builtAdvance)) continue;
      glyphs[name] = {
        char: g.char,
        sides: g.sides,
        advance: num(g.advance) ? g.advance : null,
        builtAdvance: g.builtAdvance,
        strokes: strokes.map((s) => ({
          d: s.d,
          weight: s.weight,
          gain: s.gain ?? null,
          width: s.width,
          trim: s.trim ?? null,
          m: s.m ?? null,
        })),
        derived: g.derived === true,
        ...(num(g.shift) ? { shift: g.shift } : {}),
        ...(pair(g.fitY) ? { fitY: g.fitY } : {}),
      };
    }
    const cmap: Record<string, string> = {};
    if (isRecord(src.cmap))
      for (const [cp, name] of Object.entries(src.cmap).slice(0, 200000))
        if (/^[0-9A-F]{4,6}$/.test(cp) && typeof name === "string" && glyphs[name]) cmap[cp] = name;
    weights[w] = { glyphs, cmap };
  }
  return {
    capHeight: num(raw.capHeight) && raw.capHeight > 0 ? raw.capHeight : null,
    source: text(raw.source, 300) ? raw.source : "",
    weights,
  };
}

/** The centre lines a font's folder carries, cleaned, or null when there is no such file or it cannot be read. */
export function readCentreLines(path: string): ReturnType<typeof cleanCentreLines> {
  try {
    return cleanCentreLines(readJson(path, CAPS.centreLines));
  } catch {
    return null;
  }
}
