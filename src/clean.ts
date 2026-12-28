// The cleaners of a font's files, and the shapes they give. Pure: the server and the pages both use them.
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
  names?: boolean;
  marks?: boolean;
};
/** What a glyph is measured against for width and height: a set of characters, and any the person named instead. */
export type FontCompare = {
  set?: "capitals" | "small" | "figures" | "kana";
  widest?: string;
  narrowest?: string;
  tallest?: string;
  shortest?: string;
};
/** What a saved sheet may be called. */
export const SHEET_NAME = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,59}$/u;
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
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(num);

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
    for (const k of ["rulers", "shape", "built", "guides", "raw", "extremes", "centres", "names", "marks"] as const)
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
