import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import opentype from "opentype.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

type FontConfig = {
  id: string;
  name: string;
  weights: Record<string, string>;
  skeleton?: { script: string; python: string; env?: Record<string, string> };
  guides?: { y: number; label: string; line?: boolean }[];
  preview?: string;
  ghosts?: string;
};

type Loaded = { font: opentype.Font; keyOfCp: Map<number, string>; cpOfKey: Map<string, number> };

const expand = (p: string) => (p.startsWith("~/") ? join(homedir(), p.slice(2)) : resolve(ROOT, p));
const hex = (cp: number) => cp.toString(16).toUpperCase().padStart(4, "0");
const num = (v: number) => String(Math.round(v * 100) / 100);

export const config: FontConfig[] = JSON.parse(readFileSync(join(ROOT, "fonts.json"), "utf8")).fonts;
const loaded = new Map<string, Loaded>();

export function fontConfig(id: string): FontConfig | undefined {
  return config.find((f) => f.id === id);
}

export function fontPath(f: FontConfig, weight: string): string | null {
  const p = f.weights[weight];
  return p ? expand(p) : null;
}

function load(f: FontConfig, weight: string): Loaded | null {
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

function skeletonPath(f: FontConfig): string {
  return join(ROOT, "data", `${f.id}.skeleton.json`);
}

/** Read the font script's centre lines again when the script is newer than what we hold. */
export function refreshSkeleton(f: FontConfig, force = false): string {
  const sk = f.skeleton;
  if (!sk) return "no skeleton";
  const out = skeletonPath(f);
  const script = expand(sk.script);
  const exporter = join(ROOT, "scripts", "export_asanova.py");
  if (!existsSync(script)) return `script not found: ${script}`;
  const fresh = existsSync(out) && statSync(out).mtimeMs > Math.max(statSync(script).mtimeMs, statSync(exporter).mtimeMs);
  if (fresh && !force) return "up to date";
  mkdirSync(dirname(out), { recursive: true });
  const run = spawnSync(expand(sk.python), [exporter, script, out], {
    env: { ...process.env, ...sk.env },
    encoding: "utf8",
    timeout: 120000,
  });
  if (run.status !== 0) return `export failed: ${(run.stderr || run.error?.message || "").trim().split("\n").pop()}`;
  return run.stdout.trim().replaceAll("\n", "; ");
}

export function fontList() {
  return config.map((f) => ({
    id: f.id,
    name: f.name,
    weights: Object.keys(f.weights).filter((w) => existsSync(fontPath(f, w) ?? "")),
    mode: f.skeleton && existsSync(skeletonPath(f)) ? "skeleton" : "outline",
  }));
}

export function fontDetail(f: FontConfig) {
  const weights = Object.keys(f.weights).filter((w) => existsSync(fontPath(f, w) ?? ""));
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
    preview: f.preview ?? "",
    ghosts: f.ghosts ?? "",
  };
  if (f.skeleton && existsSync(skeletonPath(f))) {
    const data = JSON.parse(readFileSync(skeletonPath(f), "utf8"));
    const keyOfName = (name: string) => (name === "space" ? "0020" : name.startsWith("uni") ? name.slice(3) : null);
    const glyphs: Record<string, Record<string, unknown>> = {};
    let chars: [number, string][] = [];
    for (const w of weights) {
      const src = data.weights[w];
      if (!src) continue;
      glyphs[w] = {};
      for (const [name, g] of Object.entries(src.glyphs)) {
        const key = keyOfName(name);
        if (key) (glyphs[w] as Record<string, unknown>)[key] = g;
      }
      if (!chars.length)
        chars = Object.entries(src.cmap as Record<string, string>)
          .map(([cp, name]): [number, string | null] => [Number.parseInt(cp, 16), keyOfName(name)])
          .filter((c): c is [number, string] => c[1] !== null)
          .sort((a, b) => a[0] - b[0]);
    }
    return {
      ...base,
      mode: "skeleton",
      baseline: data.capHeight ?? baseline,
      guides: f.guides ?? [],
      chars,
      glyphs,
      source: data.source,
    };
  }
  const guides = [
    { y: baseline - first.font.ascender, label: "ascender" },
    { y: 0, label: "cap height" },
    ...(os2.sxHeight ? [{ y: baseline - os2.sxHeight, label: "x-height" }] : []),
    { y: baseline, label: "baseline" },
    { y: baseline - first.font.descender, label: "descender" },
  ];
  return { ...base, mode: "outline", guides: f.guides ?? guides, chars: [...first.keyOfCp.entries()] };
}

/** Outlines of glyphs in editor space: y grows downwards and the cap height is at 0. */
export function outlines(f: FontConfig, weight: string, keys: string[], baseline: number) {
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
