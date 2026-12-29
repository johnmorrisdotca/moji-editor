// Answers the editor's /api/ requests inside the page, so it runs with no server. Loaded before app.ts.
// What is written is what server/store.ts would write into a font's moji-editor/ folder.

import { cleanCentreLines, cleanFontJson, cleanGuides, type FontJson, freeId, type OwnGuide, pretty, SHEET_NAME } from "../src/clean.ts";
import { type Described, detailOf, type Found, type Loaded, outlinesOf, pairedEdit } from "../src/font-data.ts";
import * as kept from "./kept.ts";
import { parseFont, readChosen } from "./read-font.ts";

const network = window.fetch.bind(window);
const KEY = /^[0-9A-F]{4,6}-[A-Za-z0-9]+$/;

/** A font the site comes with, as site.mjs writes it into fonts.json. */
type SiteFont = {
  id: string;
  name: string;
  font: FontJson;
  weights: Record<string, { url: string; path: string }>;
  centreLines?: string;
};
/** A font the visitor chose, as it is kept in their browser. */
type OwnFont = { id: string; name: string; weights: Record<string, { file: string; bytes: ArrayBuffer }> };
type Here = { id: string; name: string; fixed: boolean; skeleton: boolean; base: FontJson; weights: Record<string, string> };

let keeps = true;
let own: OwnFont[] = [];
let site: SiteFont[] = [];
const ready = (async () => {
  keeps = await kept.open();
  const got = await network("fonts.json");
  if (!got.ok) throw new Error("the site's list of fonts could not be read");
  site = ((await got.json()) as { fonts: SiteFont[] }).fonts;
  for (const key of await kept.keys("font:")) own.push((await kept.get<OwnFont>(key)) as OwnFont);
})();

const paths = (weights: Record<string, string>) => ({ format: "moji-editor/font/1", weights });

function all(): Here[] {
  return [
    ...site.map((f) => ({
      id: f.id,
      name: f.name,
      fixed: true,
      skeleton: Boolean(f.centreLines),
      weights: Object.fromEntries(Object.entries(f.weights).map(([w, x]) => [w, x.url])),
      base: { ...paths(Object.fromEntries(Object.entries(f.weights).map(([w, x]) => [w, x.path]))), name: f.name, ...f.font },
    })),
    ...own.map((f) => ({
      id: f.id,
      name: f.name,
      fixed: false,
      skeleton: false,
      weights: Object.fromEntries(Object.entries(f.weights).map(([w, x]) => [w, URL.createObjectURL(new Blob([x.bytes]))])),
      base: { ...paths(Object.fromEntries(Object.entries(f.weights).map(([w, x]) => [w, x.file]))), name: f.name },
    })),
  ];
}

let held: Here[] | null = null;
const fonts = () => {
  held ??= all();
  return held;
};

const loaded = new Map<string, Promise<Loaded>>();
const pairs = new Map<string, { pairs: Record<string, string>; found: Found | null }>();

function load(f: Here, weight: string): Promise<Loaded> {
  const id = `${f.id}/${weight}`;
  let hit = loaded.get(id);
  if (!hit) {
    hit = network(f.weights[weight] as string)
      .then((r) => {
        if (!r.ok) throw new Error("font file not found");
        return r.arrayBuffer();
      })
      .then(parseFont);
    hit.catch(() => {
      if (loaded.get(id) === hit) loaded.delete(id);
    });
    loaded.set(id, hit);
  }
  return hit;
}

let lines: Promise<Found | null> | null = null;
let linesOf = "";

function centreLines(f: Here): Promise<Found | null> {
  const url = site.find((x) => x.id === f.id)?.centreLines;
  if (!url) return Promise.resolve(null);
  if (!lines || linesOf !== url) {
    linesOf = url;
    lines = network(url)
      .then((r) => r.json())
      .then((raw) => {
        const clean = cleanCentreLines(raw);
        return clean ? { lines: clean, from: `the file published with ${f.name}` } : null;
      });
    lines.catch(() => {
      lines = null;
    });
  }
  return lines;
}

/** The font's font.json as it stands: what was saved, else what the font came with. */
async function fontJson(f: Here): Promise<FontJson> {
  const saved = await kept.get<string>(`${f.id}/font.json`);
  return saved ? cleanFontJson(JSON.parse(saved)).font : f.base;
}

function described(f: Here, j: FontJson): Described {
  return {
    id: f.id,
    name: f.name,
    preview: j.preview ?? "",
    references: j.references ?? "",
    ghostInk: j.ghostInk ?? "left",
    view: j.view ?? {},
    compare: j.compare ?? {},
    bold: j.bold ?? {},
    licence: j.licence ?? "",
    git: "",
    guides: j.guides,
  };
}

const made = async (id: string) => (await kept.keys(`${id}/`)).length > 0;
const storeNote = async (f: Here) => ({ kind: "browser", where: "moji-editor", made: await made(f.id) });

async function detail(f: Here) {
  const weights = Object.keys(f.weights);
  const pending = weights.map((w) => load(f, w));
  const files = await Promise.all(pending);
  const problems = keeps ? [] : ["this browser will not keep anything, so your changes are lost when the page closes"];
  const said = { store: await storeNote(f), problems, script: null };
  const source = described(f, await fontJson(f));
  const found = await centreLines(f);
  const d = detailOf(source, weights, files[0] as Loaded, found, said, (w) => files[weights.indexOf(w)] ?? null);
  if (loaded.get(`${f.id}/${weights[0]}`) === pending[0]) pairs.set(f.id, { pairs: d.pairs, found });
  return { ...d, files: f.weights };
}

/** A folder the editor has just written in says what the font is, as on a disk. */
async function describeFolder(f: Here) {
  if (await kept.get(`${f.id}/font.json`)) return;
  const d = await detail(f);
  await kept.set(
    `${f.id}/font.json`,
    `${pretty({ ...f.base, guides: f.base.guides ?? d.guides, preview: f.base.preview ?? "", references: f.base.references ?? "" })}\n`,
  );
}

async function writeSheet(f: Here, body: unknown) {
  const { name, png } = body as { name?: unknown; png?: unknown };
  const called = typeof name === "string" ? name.trim() : "";
  if (!SHEET_NAME.test(called)) throw new Error("a sheet's name is letters, numbers, spaces, - and _");
  const bytes = Uint8Array.from(atob(typeof png === "string" ? png : ""), (c) => c.charCodeAt(0));
  if (![0x89, 0x50, 0x4e, 0x47].every((b, i) => bytes[i] === b)) throw new Error("not a PNG picture");
  await describeFolder(f);
  const day = new Date().toLocaleDateString("en-CA");
  for (let i = 1; ; i++) {
    const file = `sheets/${day}-${called}${i > 1 ? `-${i}` : ""}.png`;
    if (await kept.get(`${f.id}/${file}`)) continue;
    await kept.set(`${f.id}/${file}`, bytes);
    return `moji-editor/${file}`;
  }
}

/** Keep the fonts the visitor chose. Files of one family make one font, each a weight of it. */
export async function addFiles(files: File[]): Promise<{ added: string; said: Record<string, string>[] }> {
  await ready;
  const families = new Map<string, OwnFont["weights"]>();
  const said: Record<string, string>[] = [];
  for (const file of files.slice(0, 20)) {
    try {
      const bytes = await file.arrayBuffer();
      const { family, weight } = readChosen(bytes, file.name);
      const weights = families.get(family) ?? {};
      if (weights[weight]) said.push({ key: "taken", file: file.name, family, weight });
      else weights[weight] = { file: file.name, bytes };
      families.set(family, weights);
    } catch {
      said.push({ key: "cantRead", file: file.name });
    }
  }
  let added = "";
  for (const [name, weights] of families) {
    const id = freeId(
      name,
      fonts().map((f) => f.id),
    );
    const sorted = Object.entries(weights).sort(([a], [b]) => Number(b === "Regular") - Number(a === "Regular") || a.localeCompare(b));
    const font: OwnFont = { id, name, weights: Object.fromEntries(sorted) };
    await kept.set(`font:${id}`, font);
    own.push(font);
    held = null;
    added ||= id;
  }
  return { added, said };
}

/** Every file the editor would have written, by font: what the download holds. */
export async function changes(): Promise<{ name: string; bytes: Uint8Array }[]> {
  await ready;
  const changed: string[] = [];
  for (const f of fonts()) if (await made(f.id)) changed.push(f.id);
  const out: { name: string; bytes: Uint8Array }[] = [];
  for (const id of changed)
    for (const key of await kept.keys(`${id}/`)) {
      const value = (await kept.get<string | Uint8Array>(key)) as string | Uint8Array;
      const folder = `${changed.length > 1 ? `${id}/` : ""}moji-editor/`;
      out.push({ name: folder + key.slice(id.length + 1), bytes: typeof value === "string" ? new TextEncoder().encode(value) : value });
    }
  return out;
}

class Missing extends Error {}

async function api(method: string, parts: string[], query: URLSearchParams, body: unknown): Promise<unknown> {
  await ready;
  if (parts[0] === "fonts" && parts.length === 1)
    return {
      list: "this browser",
      found: true,
      lookIn: "",
      clones: { where: "", megabytes: 0, seconds: 0 },
      // The ways of adding a font that work with no server.
      ways: ["files", "list"],
      fonts: fonts().map((f) => ({
        id: f.id,
        name: f.name,
        weights: Object.keys(f.weights),
        mode: f.skeleton ? "skeleton" : "outline",
        where: f.fixed ? "this site" : "your computer",
        there: true,
        kept: "this browser",
        readOnly: false,
        git: "",
        fixed: f.fixed,
      })),
    };
  const f = fonts().find((x) => x.id === parts[1]);
  if (!f) throw new Missing("unknown font");
  if (parts[0] === "list" && parts.length === 2 && method === "DELETE" && !f.fixed) {
    await kept.remove(`font:${f.id}`);
    own = own.filter((x) => x.id !== f.id);
    for (const w of Object.keys(f.weights)) loaded.delete(`${f.id}/${w}`);
    pairs.delete(f.id);
    held = null;
    return { removed: f.id, left: "your computer" };
  }
  if (parts[0] === "fonts" && parts.length === 2) return detail(f);
  if (parts[0] === "fonts" && parts.length === 4 && parts[3] === "outlines" && f.weights[parts[2] as string]) {
    const keys = (query.get("keys") ?? "").split(",").filter((k) => /^[0-9A-F]{4,6}$/.test(k));
    return outlinesOf(await load(f, parts[2] as string), keys, Number(query.get("baseline")) || 0);
  }
  if (parts[0] === "edits" && parts.length === 2 && method === "GET") {
    const out: Record<string, unknown> = {};
    for (const key of await kept.keys(`${f.id}/glyphs/`))
      out[key.slice(`${f.id}/glyphs/`.length, -".json".length)] = JSON.parse((await kept.get<string>(key)) as string);
    return out;
  }
  if (parts[0] === "edits" && parts.length === 3 && KEY.test(parts[2] as string)) {
    const file = `glyphs/${parts[2]}.json`;
    const source = pairs.get(f.id);
    const other = pairedEdit(parts[2] as string, source?.pairs ?? {}, body, source?.found);
    if ((query.get("pair") ?? "") !== (other?.body.codepoint ?? "")) throw new Error("the pair changed");
    const paths = [`${f.id}/${file}`];
    if (other) paths.push(`${f.id}/glyphs/${other.key}.json`);
    if (method === "PUT") {
      if (typeof (body as { format?: unknown } | null)?.format !== "string") throw new Error("not a glyph file");
      // The glyph first: a save made as the page closes must not wait on the font being read.
      const values = [body, other?.body];
      await kept.glyphs(paths, values);
      await describeFolder(f);
    } else if (method === "DELETE") await kept.glyphs(paths);
    return { [method === "PUT" ? "saved" : "removed"]: `moji-editor/${file}`, store: await storeNote(f) };
  }
  if (parts[0] === "guides" && parts.length === 2) {
    if (method === "GET") {
      const saved = await kept.get<string>(`${f.id}/guides.json`);
      return { guides: saved ? cleanGuides(JSON.parse(saved)) : [] };
    }
    const guides: OwnGuide[] = cleanGuides(body);
    await describeFolder(f);
    await kept.set(`${f.id}/guides.json`, `${pretty({ format: "moji-editor/guides/1", guides })}\n`);
    return { guides, store: await storeNote(f) };
  }
  if (parts[0] === "settings" && parts.length === 2 && method === "PUT") {
    const { preview, references, ghostInk, view, compare } = (body ?? {}) as Record<string, unknown>;
    const next = cleanFontJson({ preview, references, ghostInk, view, compare }).font;
    await describeFolder(f);
    await kept.set(`${f.id}/font.json`, `${pretty({ ...(await fontJson(f)), ...next })}\n`);
    return { store: await storeNote(f) };
  }
  if (parts[0] === "sheets" && parts.length === 2 && method === "POST")
    return { saved: await writeSheet(f, body), store: await storeNote(f) };
  throw new Missing("not on this site");
}

window.fetch = async (input, init) => {
  if (typeof input !== "string" || !input.startsWith("/api/")) return network(input, init);
  const url = new URL(input, location.href);
  const reply = (value: unknown, status = 200) => Response.json(value, { status });
  try {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const parts = url.pathname.split("/").filter(Boolean).slice(1).map(decodeURIComponent);
    return reply(await api(init?.method ?? "GET", parts, url.searchParams, body));
  } catch (e) {
    return reply({ error: (e as Error).message }, e instanceof Missing ? 404 : 500);
  }
};
