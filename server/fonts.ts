import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";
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

type Loaded = { font: opentype.Font; keyOfCp: Map<number, string>; cpOfKey: Map<string, number> };

const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
const num = (v: number) => String(Math.round(v * 100) / 100);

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
  const font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const map = font.tables.cmap.glyphIndexMap as Record<string, number>;
  const keyOfIndex = new Map<number, string>();
  const cps = Object.keys(map)
    .map(Number)
    .sort((a, b) => a - b);
  for (const cp of cps) {
    const gi = map[cp] as number;
    if (keyOfIndex.has(gi)) continue;
    const named = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(font.glyphs.get(gi).name ?? "");
    const own = named ? Number.parseInt(named[1] ?? named[2] ?? "", 16) : cp;
    keyOfIndex.set(gi, hex(map[own] === gi ? own : cp));
  }
  const keyOfCp = new Map<number, string>();
  const cpOfKey = new Map<string, number>();
  for (const cp of cps) {
    const key = keyOfIndex.get(map[cp] as number) as string;
    keyOfCp.set(cp, key);
    cpOfKey.set(key, Number.parseInt(key, 16));
  }
  const entry = { font, keyOfCp, cpOfKey };
  loaded.set(cacheKey, entry);
  return entry;
}

/** Where a font's adapter writes its centre lines: in the editor's own data folder, never in the font's. */
const adapterOut = (f: Font, places: Places) => join(places.data, `${f.id}.skeleton.json`);

/**
 * Read a font's centre lines again when its script is newer than the ones we hold. Only for a font whose entry in the
 * local list allows it; a script named by a font's folder is never run on the folder's say-so.
 *
 * The font's own program does it: `adapter.exporter`, run from the font's folder as `<interpreter> <exporter> <out.json>`,
 * writes the centre lines file this editor reads (and checks, as it checks every file). A font that names only
 * `adapter.script` is read by the one reader this editor still carries, scripts/export_asanova.py, kept until that
 * font's repository has its own exporter.
 */
export function refreshSkeleton(f: Font, places: Places, force = false): string {
  const a = f.adapter;
  if (!a) return "";
  if (!a.allowed) return "not run: the font list does not allow this font's script";
  const out = adapterOut(f, places);
  const program = a.exporter ?? join(ROOT, "scripts", "export_asanova.py");
  const missing = [a.script, program].find((p) => !existsSync(p));
  if (missing) return `script not found: ${tilde(missing)}`;
  const fresh = existsSync(out) && statSync(out).mtimeMs > Math.max(statSync(a.script).mtimeMs, statSync(program).mtimeMs);
  if (fresh && !force) return "up to date";
  mkdirSync(dirname(out), { recursive: true });
  const run = spawnSync(a.python, a.exporter ? [a.exporter, out] : [program, a.script, out], {
    ...(a.exporter ? { cwd: f.root } : {}),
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
  if (f.adapter?.allowed && existsSync(out)) {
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
  if (!f.adapter?.allowed || !existsSync(out)) return null;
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
  const os2 = first.font.tables.os2 ?? {};
  const upm = first.font.unitsPerEm;
  const baseline: number = os2.sCapHeight || Math.round(upm * 0.7);
  const base = {
    id: f.id,
    name: f.name,
    weights,
    upm,
    baseline,
    preview: f.preview,
    ghosts: f.references,
    ghostInk: f.ghostInk,
    view: f.view,
    compare: f.compare,
    licence: f.licence,
    git: f.git,
    store: storeNote(f, places),
    problems: f.problems,
    script: f.adapter ? { name: relative(f.root, f.adapter.script), allowed: f.adapter.allowed } : null,
  };
  const found = centreLines(f, places);
  if (found) {
    const keyOfName = (name: string) => (name === "space" ? "0020" : name.startsWith("uni") ? name.slice(3) : null);
    const glyphs: Record<string, Record<string, unknown>> = {};
    let chars: [number, string][] = [];
    for (const w of weights) {
      const src = found.lines.weights[w];
      if (!src) continue;
      glyphs[w] = {};
      for (const [name, g] of Object.entries(src.glyphs)) {
        const key = keyOfName(name);
        if (key) (glyphs[w] as Record<string, unknown>)[key] = g;
      }
      if (!chars.length)
        chars = Object.entries(src.cmap)
          .map(([cp, name]): [number, string | null] => [Number.parseInt(cp, 16), keyOfName(name)])
          .filter((c): c is [number, string] => c[1] !== null)
          .sort((a, b) => a[0] - b[0]);
    }
    if (chars.length)
      return {
        ...base,
        mode: "skeleton",
        baseline: found.lines.capHeight ?? baseline,
        guides: f.guides ?? [],
        chars,
        glyphs,
        lines: found.from,
      };
  }
  const guides = [
    { y: baseline - first.font.ascender, label: "ascender" },
    { y: 0, label: "cap height" },
    ...(os2.sxHeight ? [{ y: baseline - os2.sxHeight, label: "x-height" }] : []),
    { y: baseline, label: "baseline" },
    { y: baseline - first.font.descender, label: "descender" },
  ];
  return { ...base, mode: "outline", guides: f.guides ?? guides, chars: [...first.keyOfCp.entries()], lines: "" };
}

/** Outlines of glyphs in editor space: y grows downwards and the cap height is at 0. */
export function outlines(f: Font, weight: string, keys: string[], baseline: number) {
  const l = load(f, weight);
  const out: Record<string, { d: string; advance: number }> = {};
  if (!l) return out;
  for (const key of keys) {
    const cp = Number.parseInt(key, 16);
    const gi = (l.font.tables.cmap.glyphIndexMap as Record<string, number>)[cp];
    if (gi === undefined) continue;
    const g = l.font.glyphs.get(gi);
    const parts: string[] = [];
    for (const c of g.path.commands) {
      if (c.type === "M" || c.type === "L") parts.push(`${c.type}${num(c.x)} ${num(baseline - c.y)}`);
      else if (c.type === "Q") parts.push(`Q${num(c.x1)} ${num(baseline - c.y1)} ${num(c.x)} ${num(baseline - c.y)}`);
      else if (c.type === "C")
        parts.push(`C${num(c.x1)} ${num(baseline - c.y1)} ${num(c.x2)} ${num(baseline - c.y2)} ${num(c.x)} ${num(baseline - c.y)}`);
      else parts.push("Z");
    }
    out[key] = { d: parts.join(" "), advance: g.advanceWidth ?? 0 };
  }
  return out;
}
