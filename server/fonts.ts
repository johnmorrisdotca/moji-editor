import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
import { casePairs, detailOf, type Loaded, outlinesOf, pairedEdit, readFont } from "../src/font-data.ts";
import { type Font, type Places, readCentreLines, readList, resolveFont, storeOf, tilde } from "./store.ts";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Where this run keeps the list of fonts, its own data and the edits of before. Each can be set from outside. With
 * nothing set, the list is the fonts.local.json beside the editor when there is one, and otherwise a file in the
 * person's own settings folder, so a first run needs no setting up: the list is made when the first font is added.
 */
export function placesFromEnv(env: Record<string, string | undefined> = process.env, editor = ROOT): Places {
  const place = (set: string | undefined, own: string) => resolve(set ? set.replace(/^~(?=\/)/, homedir()) : join(editor, own));
  const beside = join(editor, "fonts.local.json");
  const config = join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "moji-editor", "fonts.json");
  return {
    list: env.MOJI_FONTS_LIST ? place(env.MOJI_FONTS_LIST, "") : existsSync(beside) ? beside : config,
    data: place(env.MOJI_DATA_DIR, "data"),
    edits: place(env.MOJI_EDITS_DIR, "edits"),
  };
}

/** The fonts of the local list, read again each time, so a change to the list or to a font's folder shows at once. */
export const fonts = (places: Places): Font[] => readList(places).map((e) => resolveFont(e, places));

export { tilde };

const loaded = new Map<string, Loaded>();

export function fontPath(f: Font, weight: string): string | null {
  return f.weights[weight] ?? null;
}

function load(f: Font, weight: string): Loaded | null {
  const path = fontPath(f, weight);
  if (!path || !existsSync(path)) return null;
  const cacheKey = `${path}:${statSync(path).mtimeMs}`;
  const hit = loaded.get(cacheKey);
  if (hit) return hit;
  const bytes = readFileSync(path);
  const entry = readFont(opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
  loaded.set(cacheKey, entry);
  return entry;
}

/** Where a font's adapter writes its centre lines: in the editor's own data folder, never in the font's. */
const adapterOut = (f: Font, places: Places) => join(places.data, `${f.id}.skeleton.json`);

/**
 * Read a font's centre lines again when its script is newer than the ones we hold. Only for a font whose entry in the
 * local list allows it; a program named by a font's folder is never run on the folder's say-so.
 *
 * The font's own program does it: `adapter.exporter`, run from the font's folder as `<interpreter> <exporter> <out.json>`,
 * writes the centre lines file this editor reads (and checks, as it checks every file).
 */
export function refreshSkeleton(f: Font, places: Places, force = false): string {
  const a = f.adapter;
  if (!a) return "";
  if (!a.exporter) return "not run: the font needs an exporter";
  if (!a.allowed) return "not run: the font list does not allow this font's script";
  const out = adapterOut(f, places);
  const missing = [a.script, a.exporter].find((p) => !existsSync(p));
  if (missing) return `script not found: ${tilde(missing)}`;
  const fresh = existsSync(out) && statSync(out).mtimeMs > Math.max(statSync(a.script).mtimeMs, statSync(a.exporter).mtimeMs);
  if (fresh && !force) return "up to date";
  mkdirSync(dirname(out), { recursive: true });
  const run = spawnSync(a.python, [a.exporter, out], {
    cwd: f.root,
    env: { ...process.env, ...a.env },
    encoding: "utf8",
    timeout: 120000,
  });
  if (run.status !== 0) return `export failed: ${(run.stderr || run.error?.message || "").trim().split("\n").pop()}`;
  return run.stdout.trim().replaceAll("\n", "; ") || "read again";
}

const held = new Map<string, { stamp: string; lines: ReturnType<typeof readCentreLines> }>();

/** A centre lines file, read again only when it has changed. */
function linesAt(path: string) {
  const stat = statSync(path);
  const stamp = `${stat.mtimeMs}:${stat.size}`;
  const hit = held.get(path);
  if (hit?.stamp === stamp) return hit.lines;
  const lines = readCentreLines(path);
  held.set(path, { stamp, lines });
  return lines;
}

/**
 * A font's centre lines. Where the person's list lets the font's script run, what the script gave is used, so a
 * change to the script shows at once; otherwise the file the font's folder carries is read and nothing is run.
 */
function centreLines(f: Font, places: Places) {
  const out = adapterOut(f, places);
  if (f.adapter?.allowed && f.adapter.exporter && existsSync(out)) {
    const lines = linesAt(out);
    if (lines) return { lines, from: `the script ${relative(f.root, f.adapter.script)}, run by this editor` };
  }
  const lines = f.centreLines ? linesAt(f.centreLines) : null;
  return lines ? { lines, from: `the file ${relative(f.root, f.centreLines as string)} in the font's folder` } : null;
}

/** Where a font's work is kept, as the page says it: which of the three places, its path, and whether it is there yet. */
export function storeNote(f: Font, places: Places) {
  const store = storeOf(f, places);
  return { kind: store.kind, where: tilde(store.dir), made: existsSync(store.dir) };
}

/**
 * Put the centre lines the font's script gave into a folder, so that someone whose editor may not run the script
 * still gets them. The path of the script is written relative to the font's repository.
 */
export function centreLinesInto(f: Font, places: Places, dir: string): string | null {
  const out = adapterOut(f, places);
  if (!f.adapter?.allowed || !f.adapter.exporter || !existsSync(out)) return null;
  const lines = JSON.parse(readFileSync(out, "utf8"));
  lines.source = relative(f.root, f.adapter.script).split(sep).join("/");
  const file = join(dir, "centre-lines.json");
  writeFileSync(file, `${JSON.stringify(lines)}\n`);
  return file;
}

const weightsOf = (f: Font) => Object.keys(f.weights).filter((w) => existsSync(f.weights[w] as string));

export function fontSummary(f: Font, places: Places) {
  return {
    id: f.id,
    name: f.name,
    weights: weightsOf(f),
    mode: centreLines(f, places) ? "skeleton" : "outline",
    where: tilde(f.root),
    there: existsSync(f.root),
    kept: tilde(storeOf(f, places).dir),
    readOnly: f.readOnly,
    git: f.git,
  };
}

export function fontDetail(f: Font, places: Places) {
  const weights = weightsOf(f);
  const first = load(f, weights[0] ?? "");
  if (!first) return null;
  const said = {
    store: storeNote(f, places),
    problems: f.problems,
    script: f.adapter ? { name: relative(f.root, f.adapter.script), allowed: f.adapter.allowed } : null,
  };
  return detailOf(f, weights, first, centreLines(f, places), said, (w) => load(f, w));
}

export function otherFile(f: Font, places: Places, key: string, body?: unknown) {
  const cp = Number.parseInt(key, 16);
  if (!(cp >= 65 && cp <= 90) && !(cp >= 97 && cp <= 122)) return null;
  const weights = weightsOf(f);
  const found = centreLines(f, places);
  const hasLines = weights.some((w) => Object.keys(found?.lines.weights[w]?.cmap ?? {}).length);
  const pairs = casePairs(weights, hasLines ? found : null, (w) => load(f, w), cp >= 97 ? cp - 32 : cp);
  return pairedEdit(key, pairs, body, found);
}

/** Outlines of glyphs in editor space: y grows downwards and the cap height is at 0. */
export function outlines(f: Font, weight: string, keys: string[], baseline: number) {
  const l = load(f, weight);
  return l ? outlinesOf(l, keys, baseline) : {};
}
