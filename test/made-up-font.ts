import opentype from "opentype.js";

/** A made-up font file: one square, with the names and heights given. */
export function fontBytes(family: string, style: string, heights = { ascender: 800, descender: -200 }): Buffer {
  const path = new opentype.Path();
  path.moveTo(50, 0);
  path.lineTo(50, 700);
  path.lineTo(550, 700);
  path.lineTo(550, 0);
  path.close();
  const font = new opentype.Font({
    familyName: family,
    styleName: style,
    unitsPerEm: 1000,
    ...heights,
    glyphs: [
      new opentype.Glyph({ name: ".notdef", advanceWidth: 500, path: new opentype.Path() }),
      new opentype.Glyph({ name: "A", unicode: 65, advanceWidth: 600, path }),
      new opentype.Glyph({ name: "x", unicode: 120, advanceWidth: 600, path }),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}
