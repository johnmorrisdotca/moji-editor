import opentype from "opentype.js";

/** A made-up font file: one square, with the names and heights given. */
export function fontBytes(
  family: string,
  style: string,
  heights = { ascender: 800, descender: -200 },
  alphabet: boolean | "distinct" = false,
): Buffer {
  const path = new opentype.Path();
  path.moveTo(50, 0);
  path.lineTo(50, 700);
  path.lineTo(550, 700);
  path.lineTo(550, 0);
  path.close();
  const letters = alphabet ? Array.from("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz") : ["A", "x"];
  const font = new opentype.Font({
    familyName: family,
    styleName: style,
    unitsPerEm: 1000,
    ...heights,
    glyphs: [
      new opentype.Glyph({ name: ".notdef", advanceWidth: 500, path: new opentype.Path() }),
      ...letters.map((name) => {
        const advanceWidth = alphabet === "distinct" && name === "s" ? 610 : 600;
        return new opentype.Glyph({ name, unicode: name.charCodeAt(0), advanceWidth, path });
      }),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}
