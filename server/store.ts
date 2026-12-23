import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/** The folder a font's repository keeps for the editor: font.json, guides.json, glyphs/. */
export const FOLDER = "moji-editor";
export const KEY = /^[0-9A-F]{4,6}-[A-Za-z0-9]+$/;
const CAPS = { fontJson: 256_000, guides: 256_000, glyph: 4_000_000, centreLines: 32_000_000 };

/** A height the font itself names. `line` marks a height of the centre line, which a fitted view draws where the build puts it. */
export type InkAlign = "left" | "centre" | "right";
export type FontGuide = { y: number; label: string; line?: boolean };
/** What is shown while working on a font: kept with the font, so the next person finds it as it was left. */
export type FontView = {
  ghosts?: "behind" | "beside";
  other?: "" | "over" | "beside";
  /** Reference glyphs locked on the canvas: the key of each, and where its origin is pinned. */
  locks?: Record<string, [number, number]>;
  rulers?: boolean;
  shape?: boolean;
  built?: boolean;
  guides?: boolean;
  raw?: boolean;
  extremes?: boolean;
  centres?: boolean;
};
/** What a glyph is measured against for width and height: a set of characters, and any the person named instead. */
export type FontCompare = {
  set?: "capitals" | "small" | "figures" | "kana";
  widest?: string;
  narrowest?: string;
  tallest?: string;
  shortest?: string;
};
export type OwnGuide = { id: string; axis: "x" | "y"; at: number; label: string; locked: boolean; glyph: string | null };
export type FontJson = {
  format?: string;
  name?: string;
  weights?: Record<string, string>;
  guides?: FontGuide[];
  preview?: string;
  references?: string;
  ghostInk?: InkAlign;
  view?: FontView;
  compare?: FontCompare;
  bold?: BoldRule;
  licence?: string;
  centreLines?: string;
  adapter?: { script: string; exporter?: string; python?: string; env?: Record<string, string> };
  theme?: Record<string, string>;
};
/** How the font's build makes its Bold, so the editor shows and copies it the same way. */
export type BoldRule = { fitTallerThan?: number; gains?: [number, number][] };
/**
 * One line of the local list of fonts. `font` stands in for a font.json the font's repository does not have yet.
 * `git` is the address a font was cloned from: such a font is only ever read, whatever else its line says.
 */
export type Entry = { id: string; path: string; readOnly?: boolean; runAdapter?: boolean; git?: string; font?: FontJson };
/** The local list as its file holds it: the fonts, and the folder the person last had the editor look in. */
export type ListFile = { lookIn?: string; fonts: Entry[] };
/** Where the editor keeps its own things: the local list, its data folder, and the edits folder of before. */
export type Places = { list: string; data: string; edits: string };
export type Font = {
  id: string;
  name: string;
  root: string;
  folder: string;
  readOnly: boolean;
  git: string;
  weights: Record<string, string>;
  guides?: FontGuide[];
  preview: string;
  references: string;
  ghostInk: InkAlign;
  view: FontView;
  compare: FontCompare;
  bold: BoldRule;
  licence: string;
  theme: Record<string, string>;
  centreLines: string | null;
  adapter: { script: string; exporter: string | null; python: string; env: Record<string, string>; allowed: boolean } | null;
  problems: string[];
};
export type Store = { kind: "folder" | "legacy" | "overlay"; dir: string; glyphs: string };

export const expandHome = (p: string) => (p === "~" ? homedir() : p.startsWith("~/") ? join(homedir(), p.slice(2)) : p);
/** A path as a person would write it: with ~ for the home folder. */
export const tilde = (p: string) => (p === homedir() || p.startsWith(homedir() + sep) ? `~${p.slice(homedir().length)}` : p);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(num);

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
  if (raw.view !== undefined) {
    const v = isRecord(raw.view) ? raw.view : {};
    const view: FontView = {};
    if (v.ghosts === "behind" || v.ghosts === "beside") view.ghosts = v.ghosts;
    if (v.other === "" || v.other === "over" || v.other === "beside") view.other = v.other;
    for (const k of ["rulers", "shape", "built", "guides", "raw", "extremes", "centres"] as const)
      if (Object.hasOwn(v, k) && typeof v[k] === "boolean") view[k] = v[k] as boolean;
    const locks = isRecord(v.locks) ? Object.entries(v.locks) : [];
    const pinned = (at: unknown) => Array.isArray(at) && at.length === 2 && at.every((x) => typeof x === "number" && Math.abs(x) <= 1e5);
    if (locks.length && locks.length <= 40 && locks.every(([k, at]) => /^[0-9A-F]{4,6}$/.test(k) && pinned(at)))
      view.locks = Object.fromEntries(locks) as Record<string, [number, number]>;
    if (!isRecord(raw.view) || Object.keys(view).length !== Object.keys(v).length) bad("some of view");
    font.view = view;
  }
  if (raw.bold !== undefined) {
    const b = isRecord(raw.bold) ? raw.bold : {};
    const bold: BoldRule = {};
    if (typeof b.fitTallerThan === "number" && b.fitTallerThan > 0 && b.fitTallerThan < 1e5) bold.fitTallerThan = b.fitTallerThan;
    const list = Array.isArray(b.gains) ? b.gains.slice(0, 10) : [];
    const gains = list.filter((g): g is [number, number] => pair(g) && g[0] >= 0 && g[1] >= 0.5 && g[1] <= 3);
    if (gains.length) bold.gains = gains.sort((x, y) => y[0] - x[0]);
    const dropped = !isRecord(raw.bold) || Object.keys(bold).length !== Object.keys(b).length;
    if (dropped || (bold.gains && bold.gains.length !== (b.gains as unknown[]).length)) bad("some of bold");
    font.bold = bold;
  }
  if (raw.compare !== undefined) {
    const c = isRecord(raw.compare) ? raw.compare : {};
    const compare: FontCompare = {};
    if (c.set === "capitals" || c.set === "small" || c.set === "figures" || c.set === "kana") compare.set = c.set;
    for (const k of ["widest", "narrowest", "tallest", "shortest"] as const) {
      const v = c[k];
      if (text(v, 2) && [...v].length === 1) compare[k] = v;
    }
    if (!isRecord(raw.compare) || Object.keys(compare).length !== Object.keys(c).length) bad("some of compare");
    font.compare = compare;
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
    if (
      isRecord(a) &&
      text(a.script, 1024) &&
      (a.python === undefined || text(a.python, 1024)) &&
      (a.exporter === undefined || text(a.exporter, 1024))
    )
      font.adapter = {
        script: a.script,
        ...(a.exporter ? { exporter: a.exporter as string } : {}),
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

/** The local list file. A missing or unreadable list is an empty one. */
export function readListFile(places: Places): ListFile {
  let raw: unknown;
  try {
    raw = readJson(places.list, CAPS.fontJson);
  } catch {
    raw = undefined;
  }
  const list = isRecord(raw) && Array.isArray(raw.fonts) ? raw.fonts : [];
  const fonts = list.filter(
    (e): e is Entry => isRecord(e) && typeof e.id === "string" && /^[a-z0-9][a-z0-9-]{0,40}$/.test(e.id) && text(e.path, 2048),
  );
  return { ...(isRecord(raw) && text(raw.lookIn, 2048) && raw.lookIn ? { lookIn: raw.lookIn } : {}), fonts };
}

export const readList = (places: Places): Entry[] => readListFile(places).fonts;

/** Write a file in one step, so a reader never finds half of it. A link in its place is replaced, not written through. */
function write(file: string, text: string) {
  const making = `${file}.writing`;
  rmSync(making, { force: true });
  writeFileSync(making, text, { flag: "wx" });
  renameSync(making, file);
}

export function writeListFile(places: Places, list: ListFile): void {
  mkdirSync(dirname(places.list), { recursive: true });
  write(places.list, `${pretty({ ...(list.lookIn ? { lookIn: list.lookIn } : {}), fonts: list.fonts })}\n`);
}

/** A name for the list from a folder's or an address's last part: small letters, digits and hyphens, not yet taken. */
export function freeId(name: string, taken: string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/\.git$/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "font";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** Add folders to the local list. A folder already there, or with nothing of a font in it, is left out and said. */
export function addFolders(places: Places, paths: unknown): { added: string[]; said: string[] } {
  const list = readListFile(places);
  const added: string[] = [];
  const said: string[] = [];
  for (const p of Array.isArray(paths) ? paths.slice(0, 200) : []) {
    if (!text(p, 2048) || !p.trim()) continue;
    const root = resolve(expandHome(p.trim()));
    const seen = fontFolder(root, places);
    if (!seen) said.push(`${tilde(root)}: no font files and no moji-editor/font.json were found there`);
    else if (list.fonts.some((e) => resolve(expandHome(e.path)) === root)) said.push(`${tilde(root)} is already in the list`);
    else {
      const id = freeId(
        basename(root),
        list.fonts.map((e) => e.id),
      );
      list.fonts.push({ id, path: tilde(root) });
      added.push(id);
    }
  }
  if (added.length) writeListFile(places, list);
  return { added, said };
}

/** Keep the folder a person had the editor look in, so "Look again" needs no typing. */
export function rememberLookIn(places: Places, folder: string): void {
  const list = readListFile(places);
  if (list.lookIn !== folder) writeListFile(places, { ...list, lookIn: folder });
}

/** Take a font out of the local list. Nothing on disk but the list changes. */
export function removeEntry(places: Places, id: string): boolean {
  const list = readListFile(places);
  const fonts = list.fonts.filter((e) => e.id !== id);
  if (fonts.length === list.fonts.length) return false;
  writeListFile(places, { ...list, fonts });
  return true;
}

/**
 * What a font file says of itself, read from its header alone: the family and style of its name table, and its
 * heights as guides (the cap height at 0 and y growing downwards, as the editor draws). Null when the file is not a font.
 */
export function fontHeader(file: string): { family: string; style: string; guides: FontGuide[] } | null {
  let fd: number | undefined;
  try {
    fd = openSync(file, "r");
    const read = (at: number, size: number) => {
      const b = Buffer.alloc(size);
      return b.subarray(0, readSync(fd as number, b, 0, size, at));
    };
    const start = read(0, 12);
    if (start.length < 12 || ![0x00010000, 0x4f54544f, 0x74727565].includes(start.readUInt32BE(0))) return null;
    const tables = read(12, Math.min(start.readUInt16BE(4), 200) * 16);
    const table = (tag: string, most: number) => {
      for (let i = 0; i + 16 <= tables.length; i += 16)
        if (tables.toString("latin1", i, i + 4) === tag)
          return read(tables.readUInt32BE(i + 8), Math.min(tables.readUInt32BE(i + 12), most));
      return Buffer.alloc(0);
    };
    const name = table("name", 262_144);
    if (name.length < 6) return null;
    const strings = name.readUInt16BE(4);
    const got: Record<number, { text: string; rank: number }> = {};
    for (let i = 0; i < name.readUInt16BE(2) && 18 + i * 12 <= name.length; i++) {
      const r = 6 + i * 12;
      const [platform, language, id, length, offset] = [0, 4, 6, 8, 10].map((o) => name.readUInt16BE(r + o)) as [
        number,
        number,
        number,
        number,
        number,
      ];
      if (![1, 2, 16, 17].includes(id) || strings + offset + length > name.length || length > 400) continue;
      if (platform !== 1 && length % 2) continue;
      const bytes = Buffer.from(name.subarray(strings + offset, strings + offset + length));
      const rank = platform === 3 && language === 0x409 ? 3 : platform === 3 || platform === 0 ? 2 : 1;
      const said = [...(platform === 1 ? bytes.toString("latin1") : bytes.swap16().toString("utf16le"))]
        .filter((c) => c >= " " && c !== "\u007f")
        .join("")
        .trim();
      if (said && rank > (got[id]?.rank ?? 0)) got[id] = { text: said.slice(0, 100), rank };
    }
    const family = got[16]?.text ?? got[1]?.text;
    if (!family) return null;
    const [head, hhea, os2] = [table("head", 54), table("hhea", 36), table("OS/2", 100)];
    const guides: FontGuide[] = [];
    if (head.length >= 20 && hhea.length >= 8) {
      const xHeight = os2.length >= 90 && os2.readUInt16BE(0) >= 2 ? os2.readInt16BE(86) : 0;
      const baseline = (os2.length >= 90 && os2.readUInt16BE(0) >= 2 && os2.readInt16BE(88)) || Math.round(head.readUInt16BE(18) * 0.7);
      guides.push({ y: baseline - hhea.readInt16BE(4), label: "ascender" }, { y: 0, label: "cap height" });
      if (xHeight) guides.push({ y: baseline - xHeight, label: "x-height" });
      guides.push({ y: baseline, label: "baseline" }, { y: baseline - hhea.readInt16BE(6), label: "descender" });
    }
    return { family, style: got[17]?.text ?? got[2]?.text ?? "Regular", guides };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Where font files are looked for in a repository, and no deeper. */
const FONT_DIRS = ["", "fonts", "fonts/ttf", "fonts/otf", "dist", "build"];

/**
 * The font files of a repository that has no font.json to name them: each weight is what the file calls its style,
 * and the family is the first file's. A file that does not read as a font, and a link out of the repository, are left.
 */
export function findFontFiles(root: string): { family: string; weights: Record<string, string>; guides: FontGuide[] } {
  const weights: Record<string, string> = {};
  let family = "";
  let guides: FontGuide[] = [];
  for (const dir of FONT_DIRS) {
    const full = join(root, dir);
    if (!existsSync(full) || !statSync(full).isDirectory()) continue;
    for (const name of readdirSync(full).sort()) {
      if (!/\.(ttf|otf)$/i.test(name) || Object.keys(weights).length >= 20 || !inside(root, join(dir, name))) continue;
      const said = fontHeader(join(full, name));
      if (!said) continue;
      const weight = said.style.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) || "Regular";
      if (!family) [family, guides] = [said.family, said.guides];
      if (!weights[weight]) weights[weight] = join(dir, name);
    }
  }
  return { family, weights, guides };
}

/** What a folder holds of a font, for a person to see before adding it. Null when it holds nothing of one. */
export function fontFolder(root: string, places: Places) {
  if (!existsSync(root) || !statSync(root).isDirectory()) return null;
  const font = resolveFont({ id: "seen", path: root }, places);
  const weights = Object.keys(font.weights).filter((w) => existsSync(font.weights[w] as string));
  const described = existsSync(join(font.folder, "font.json"));
  if (!weights.length && !described) return null;
  const listed = readList(places).find((e) => resolve(expandHome(e.path)) === root);
  return {
    path: tilde(root),
    name: font.name === "seen" ? basename(root) : font.name,
    weights,
    hasFolder: existsSync(font.folder),
    listed: listed?.id ?? null,
  };
}

const SKIPPED = ["node_modules", "venv", "worktrees", "worktree", "backups", "backup"];

/**
 * Look for font repositories in a folder: the folder itself and the folders directly inside it, no deeper (and when
 * the folder is itself a font's repository, not the folders its own font files are in). Names and
 * font headers are read and nothing else; nothing is run or written. Folders whose name starts with a dot, the
 * folders of tools, worktrees and backups, and links that lead out of the folder are passed over.
 */
export function lookIn(path: unknown, places: Places, limits = { folders: 2000, found: 200, ms: 3000 }) {
  const none = { folder: "", found: [] as NonNullable<ReturnType<typeof fontFolder>>[], looked: 0 };
  if (!text(path, 2048) || !path.trim()) return { ...none, said: "Type the folder to look in." };
  const folder = resolve(expandHome(path.trim()));
  if (!existsSync(folder) || !statSync(folder).isDirectory())
    return { ...none, folder: tilde(folder), said: `${tilde(folder)} is not a folder.` };
  const real = realpathSync(folder);
  const started = Date.now();
  const dirs = [folder];
  const reached = new Set([real]);
  const own = fontFolder(folder, places) ? ["fonts", "dist", "build", FOLDER] : [];
  const entries = readdirSync(folder, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name));
  for (const e of [...entries.filter((x) => !x.isSymbolicLink()), ...entries.filter((x) => x.isSymbolicLink())]) {
    const full = join(folder, e.name);
    if (e.name.startsWith(".") || SKIPPED.includes(e.name.toLowerCase()) || own.includes(e.name)) continue;
    if (!existsSync(full) || !statSync(full).isDirectory()) continue;
    const led = realpathSync(full);
    if (reached.has(led) || (e.isSymbolicLink() && !led.startsWith(real + sep))) continue;
    if (existsSync(join(full, ".git")) && statSync(join(full, ".git")).isFile()) continue;
    reached.add(led);
    dirs.push(full);
  }
  const found: typeof none.found = [];
  let looked = 0;
  let said = "";
  for (const dir of dirs) {
    if (looked >= limits.folders || found.length >= limits.found || Date.now() - started > limits.ms) {
      said = `Stopped after ${looked} of ${dirs.length} folders (the limits are ${limits.folders} folders, ${limits.found} fonts and ${limits.ms / 1000} seconds). Look in a smaller folder, or add the font's own folder.`;
      break;
    }
    looked += 1;
    const seen = fontFolder(dir, places);
    if (seen) found.push(seen);
  }
  return { folder: tilde(folder), found, looked, said };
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
  const readOnly = entry.readOnly === true || entry.git !== undefined || root.startsWith(join(places.data, "clones") + sep);
  const store = storeOf({ id: entry.id, folder, readOnly }, places);
  if (store.kind !== "folder") {
    try {
      const over = cleanFontJson(readJson(join(store.dir, "font.json"), CAPS.fontJson) ?? {}).font;
      if (over.preview !== undefined) source.preview = over.preview;
      if (over.references !== undefined) source.references = over.references;
      if (over.ghostInk !== undefined) source.ghostInk = over.ghostInk;
      if (over.view !== undefined) source.view = over.view;
      if (over.compare !== undefined) source.compare = over.compare;
    } catch {
      problems.push("the editor's own copy of this font's settings could not be read");
    }
  }
  const files = source.weights ? null : findFontFiles(root);
  const weights: Record<string, string> = {};
  for (const [w, rel] of Object.entries(source.weights ?? files?.weights ?? {})) {
    const full = inside(root, rel);
    if (full) weights[w] = full;
    else problems.push(`weight ${w}: the path must be inside the font's folder`);
  }
  const first = Object.values(weights)[0];
  const proposed = source.guides ? undefined : files ? files.guides : first ? fontHeader(first)?.guides : undefined;
  const lines = inside(root, source.centreLines ?? join(FOLDER, "centre-lines.json"));
  let adapter: Font["adapter"] = null;
  if (source.adapter) {
    const script = inside(root, source.adapter.script);
    const named = source.adapter.python ?? "python3";
    const python = named.includes("/") ? inside(root, named, false) : /^[A-Za-z0-9._-]+$/.test(named) ? named : null;
    const exporter = source.adapter.exporter === undefined ? null : inside(root, source.adapter.exporter);
    if (source.adapter.exporter === undefined)
      problems.push("adapter: this font needs an exporter (adapter.exporter), a program of its own that writes its centre lines");
    if (script && python && (exporter || source.adapter.exporter === undefined))
      adapter = { script, exporter, python, env: source.adapter.env ?? {}, allowed: !readOnly && entry.runAdapter === true };
    else problems.push("adapter: the script, the exporter and the interpreter must be inside the font's folder");
  }
  return {
    id: entry.id,
    name: source.name ?? (files?.family || entry.id),
    root,
    folder,
    readOnly,
    git: text(entry.git, 500) ? entry.git : "",
    weights,
    guides: source.guides ?? (proposed?.length ? proposed : undefined),
    preview: source.preview ?? "",
    references: source.references ?? "",
    ghostInk: source.ghostInk ?? "left",
    view: source.view ?? {},
    compare: source.compare ?? {},
    bold: source.bold ?? {},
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
  write(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}

export function removeGlyph(font: Font, places: Places, key: string): string {
  if (!KEY.test(key)) throw new Error("not a glyph file");
  const store = storeOf(font, places);
  const file = join(store.glyphs, `${key}.json`);
  if (store.kind === "overlay" && existsSync(join(font.folder, "glyphs", `${key}.json`))) {
    mkdirSync(store.glyphs, { recursive: true });
    write(file, "null\n");
  } else rmSync(file, { force: true });
  return file;
}

/** A folder the editor has just made in a font's repository says what the font is, so the next person needs no list entry. */
function describeFolder(font: Font, store: Store) {
  const file = join(store.dir, "font.json");
  if (store.kind === "folder" && !existsSync(file)) write(file, `${pretty(fontJsonOf(font))}\n`);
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
  write(join(store.dir, "guides.json"), `${pretty({ format: "moji-editor/guides/1", guides })}\n`);
  return guides;
}

/**
 * Keep a comparison sheet, a PNG the page drew, in the font's sheets/ folder, or in the editor's own copy for a
 * read-only font. A sheet already there is never written over: the new one takes the next number.
 */
export function writeSheet(font: Font, places: Places, body: unknown, today = new Date()): string {
  const name = isRecord(body) && typeof body.name === "string" ? body.name.trim() : "";
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,59}$/u.test(name)) throw new Error("a sheet's name is letters, numbers, spaces, - and _");
  const png = isRecord(body) && typeof body.png === "string" ? Buffer.from(body.png, "base64") : Buffer.alloc(0);
  if (png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("not a PNG picture");
  const store = storeOf(font, places);
  const dir = join(store.dir, "sheets");
  if (existsSync(dir) && lstatSync(dir).isSymbolicLink()) throw new Error("sheets is a link to another place");
  mkdirSync(dir, { recursive: true });
  describeFolder(font, store);
  const day = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((v) => String(v).padStart(2, "0")).join("-");
  for (let i = 1; ; i++) {
    const file = join(dir, `${day}-${name}${i > 1 ? `-${i}` : ""}.png`);
    try {
      writeFileSync(file, png, { flag: "wx" });
      return file;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST" || i >= 1000) throw e;
    }
  }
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
    ...(Object.keys(font.view).length ? { view: font.view } : {}),
    ...(Object.keys(font.compare).length ? { compare: font.compare } : {}),
    ...(Object.keys(font.bold).length ? { bold: font.bold } : {}),
    ...(font.licence ? { licence: font.licence } : {}),
    ...(font.adapter
      ? {
          adapter: {
            script: rel(font.adapter.script),
            ...(font.adapter.exporter ? { exporter: rel(font.adapter.exporter) } : {}),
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
  const next = cleanFontJson(
    isRecord(body)
      ? { preview: body.preview, references: body.references, ghostInk: body.ghostInk, view: body.view, compare: body.compare }
      : {},
  ).font;
  const store = storeOf(font, places);
  mkdirSync(store.dir, { recursive: true });
  const file = join(store.dir, "font.json");
  const now =
    store.kind === "folder"
      ? ((readJson(file, CAPS.fontJson) as FontJson | undefined) ?? fontJsonOf(font))
      : cleanFontJson(readJson(file, CAPS.fontJson) ?? {}).font;
  write(file, `${pretty({ ...now, ...next })}\n`);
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
