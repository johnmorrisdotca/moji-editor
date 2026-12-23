// A font file a visitor chose. It may be anything at all, so it is read whole here before it is kept or drawn.
import opentype from "opentype.js";
import { type Loaded, readFont } from "../src/font-data.ts";

export const MOST_BYTES = 30_000_000;

export type ReadFont = { family: string; weight: string; loaded: Loaded };

const fine = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e6;

/** A name from the name table: plain characters only, and not long. */
function said(font: opentype.Font, ...names: string[]): string {
  const tables = font.names as unknown as Record<string, Record<string, Record<string, string>>>;
  for (const name of names)
    for (const table of [tables.windows, tables.unicode, tables.macintosh, tables]) {
      const found = table?.[name];
      const text = found && typeof found === "object" ? (found.en ?? Object.values(found)[0]) : undefined;
      if (typeof text !== "string") continue;
      const clean = [...text]
        .filter((c) => c >= " " && c !== "\u007f")
        .join("")
        .trim();
      if (clean) return clean.slice(0, 100);
    }
  return "";
}

export function parseFont(bytes: ArrayBuffer): Loaded {
  const loaded = readFont(opentype.parse(bytes));
  const { font } = loaded;
  if (!loaded.keyOfCp.size || loaded.keyOfCp.size > 70_000) throw new Error("no characters");
  if (!(font.unitsPerEm >= 16 && font.unitsPerEm <= 16384) || !fine(font.ascender) || !fine(font.descender)) throw new Error("bad sizes");
  for (const cp of loaded.keyOfCp.keys()) {
    const glyph = font.glyphs.get((font.tables.cmap.glyphIndexMap as Record<string, number>)[cp] as number);
    const whole = glyph.path.commands.every((c) => Object.entries(c).every(([k, v]) => k === "type" || fine(v)));
    if (!whole || !fine(glyph.advanceWidth ?? 0)) throw new Error("bad outlines");
  }
  return loaded;
}

/** Throws when the bytes are not a font that can be worked on. */
export function readChosen(bytes: ArrayBuffer, fileName: string): ReadFont {
  if (bytes.byteLength < 12 || bytes.byteLength > MOST_BYTES) throw new Error("not a font file");
  if (![0x00010000, 0x4f54544f, 0x74727565].includes(new DataView(bytes).getUint32(0))) throw new Error("not a font file");
  const loaded = parseFont(bytes);
  const family = said(loaded.font, "preferredFamily", "fontFamily") || fileName.replace(/\.(ttf|otf)$/i, "").slice(0, 100);
  const style = said(loaded.font, "preferredSubfamily", "fontSubfamily");
  return { family, weight: style.replace(/[^A-Za-z0-9]/g, "").slice(0, 40) || "Regular", loaded };
}
