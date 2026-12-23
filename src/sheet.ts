/** One glyph as the sheet places it: its drawing in font units from its left edge, with y 0 at cap height. */
export type Drawing = { markup: string; advance: number; label: string };
export type SheetInput = {
  name: string;
  upm: number;
  baseline: number;
  /** Each chosen character in every weight. */
  characters: Drawing[][];
  /** For each draft, the font's drawing and then the draft. */
  drafts: Drawing[][];
  /** Drafts that did not fit on the sheet. */
  more: number;
  /** The words in each weight. A null is a gap: a space, or a character the font lacks. */
  words: { weight: string; glyphs: (Drawing | null)[] }[];
};

export const SHEET_WIDTH = 1600;
const MARGIN = 48;
const INNER = SHEET_WIDTH - 2 * MARGIN;
const EM = 130;
const WORD_EMS = [112, 56, 28];

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const n = (v: number) => Math.round(v * 100) / 100;

export function sheetSvg(input: SheetInput): { svg: string; width: number; height: number } {
  const { upm, baseline } = input;
  let out = "";
  let y = MARGIN;
  const words = (x: number, at: number, size: number, text: string, more = "") =>
    `<text x="${n(x)}" y="${n(at)}" font-size="${size}"${more}>${esc(text)}</text>`;
  const place = (d: Drawing, x: number, base: number, s: number) =>
    `<g transform="translate(${n(x)} ${n(base - baseline * s)}) scale(${n(s * 10000) / 10000})">${d.markup}</g>`;
  const heading = (text: string) => {
    y += 36;
    out += words(MARGIN, y, 22, text, ' font-weight="600"');
    y += 12;
    out += `<line class="rule" x1="${MARGIN}" x2="${MARGIN + INNER}" y1="${y}" y2="${y}"/>`;
    y += 8;
  };
  /** Groups side by side, each group kept together, wrapping to a new baseline when the line is full. */
  const flow = (groups: Drawing[][]) => {
    const s = EM / upm;
    const wide = (g: Drawing[]) => g.reduce((sum, d) => sum + Math.max(d.advance * s, 56) + 12, 0);
    const lines: Drawing[][][] = [];
    let used = INNER;
    for (const g of groups) {
      if (used + wide(g) > INNER) {
        lines.push([]);
        used = 0;
      }
      lines.at(-1)?.push(g);
      used += wide(g) + 36;
    }
    for (const line of lines) {
      const base = y + (0.2 * upm + baseline) * s;
      out += `<line class="base" x1="${MARGIN}" x2="${MARGIN + INNER}" y1="${n(base)}" y2="${n(base)}"/>`;
      let x = MARGIN;
      for (const g of line) {
        for (const d of g) {
          const room = Math.max(d.advance * s, 56);
          out += place(d, x + (room - d.advance * s) / 2, base, s);
          out += words(x + room / 2, base + 0.3 * upm * s + 12, 13, d.label, ' class="label" text-anchor="middle"');
          x += room + 12;
        }
        x += 36;
      }
      y = base + 0.3 * upm * s + 28;
    }
  };

  y += 40;
  out += words(MARGIN, y, 44, input.name, ' font-weight="700"');
  if (input.characters.length) {
    heading("Characters");
    flow(input.characters);
  }
  if (input.drafts.length) {
    heading("Drafts: before and after");
    flow(input.drafts);
    if (input.more) {
      y += 20;
      out += words(MARGIN, y, 14, `${input.more} more drafts are not on this sheet.`, ' class="label"');
    }
  }
  if (input.words.some((w) => w.glyphs.length)) {
    heading("Words");
    const units = (glyphs: (Drawing | null)[]) => glyphs.reduce((sum, d) => sum + (d ? d.advance : upm * 0.3), 0);
    // One size for every weight, so they can be compared: the largest that lets the widest line fit.
    const widest = Math.max(1, ...input.words.map((w) => units(w.glyphs)));
    const top = Math.min(1, (INNER * upm) / widest / (WORD_EMS[0] as number));
    for (const { weight, glyphs } of input.words)
      for (const em of WORD_EMS) {
        const size = Math.max(1, Math.floor(em * top));
        const s = size / upm;
        y += 20;
        out += words(MARGIN, y, 13, `${weight} · ${size} px`, ' class="label"');
        const base = y + 8 + (0.2 * upm + baseline) * s;
        let x = MARGIN;
        for (const d of glyphs) {
          if (d) out += place(d, x, base, s);
          x += (d ? d.advance : upm * 0.3) * s;
        }
        y = base + 0.3 * upm * s;
      }
  }
  const height = Math.ceil(y + MARGIN);
  const style =
    "text{font-family:system-ui,sans-serif;fill:#101b26}.label{fill:#55636e}.ink{fill:none;stroke:#101b26}.ink.filled{fill:#101b26;stroke:none}.rule{stroke:#101b26}.base{stroke:#c9d1d8}";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET_WIDTH}" height="${height}" viewBox="0 0 ${SHEET_WIDTH} ${height}"><style>${style}</style><rect width="100%" height="100%" fill="#ffffff"/>${out}</svg>`,
    width: SHEET_WIDTH,
    height,
  };
}
