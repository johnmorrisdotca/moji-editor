# Moji Editor

A small glyph editor that runs on your own machine. Pick one of your fonts, see all its characters, click one, and drag its lines and curves on a large grid, as in a vector drawing program. Every change is saved as a small file that a person or a build script can read.

It is made for fonts that are **drawn from code as stroked centre lines** (Asanova is the first): you edit the centre line and its stroke width, and the stroked shape is shown live in Regular and Bold. Any other TTF or OTF opens in plain **outline** mode.

"Moji" (文字) is Japanese for letters and characters.

## Start

```sh
pnpm install
pnpm start        # http://localhost:9375
```

Needs Node 24 or later. The fonts it offers are listed in `fonts.json` (paths to font files in the font projects beside this one; nothing is copied here). For a font with a `skeleton` entry, the server reads the font's build script when it starts and again whenever the font is opened in the page and the script is newer than what it holds, so a reload of the page shows a change to the font. The centre lines are kept in `data/` (git-ignored); `pnpm export` reads them again by hand. If the script cannot be read, the last good centre lines stay and the page says why.

## Using it

- **Top bar:** font, weight, tool (Select or Pen), undo and redo, what to show (the stroked shape, the outline from the built font file, snapping), zoom.
- **One view for the whole font:** every character and weight opens at the same size, with the cap height and the baseline at the same height on screen, so two letters can be compared by eye. The view runs from 36% of the cap height above the cap line to 27% below the baseline: room for overshoot, cut lines, tails, commas, ordinary descending parts and the marks of voiced kana. Accents on capitals and a few deep glyphs run out of it: scroll, or zoom out. A glyph too wide for the window keeps its left edge in place and runs off to the right. A zoom or pan made by hand is kept from character to character and, for each font, across reloads; "Fit" (the 0 key) goes back to the font's view. "Fit this glyph", under More options, fills the canvas with the one glyph.
- **Left:** every character of the font. Click one to open it. A red dot marks a draft (a saved edit with nothing confirmed), a green dot a confirmed glyph, and both together a confirmed glyph whose draft has moved on. "Draft" and "Confirmed" above the grid show only those. Type a character or `U+0026` in the box to jump.
- **Canvas:** the glyph with its guides (cap height, baseline, bar and round centre lines, left edge and advance). Drag points and handles; drag a line to move it; double-click a line to add a point, a point to switch corner and smooth. The keys are listed at the bottom of the window.
- **Rulers:** a ruler along the top and one down the left of the canvas, inside the canvas box. They count in the same units as every readout on the page: the font's design units as the glyph is built, with y growing downwards, 0 at the cap height and the baseline at the cap height's value (700 in a font with a 700-unit cap height), so numbers above the cap height are negative; x is the glyph's own drawing x, in which the left edge line is wherever the left space puts it. Numbers fall on 1, 5, 10, 50, 100 … units, whichever keeps them readable at the present zoom, and follow zoom and pan exactly. A red mark on each ruler follows the pointer, a blue band shows the extent of the selected points, and the font's guide heights are marked in green with their values on the left ruler. "Rulers" under "More options" hides them; the choice is kept in this browser.
- **Guides:** drag down out of the top ruler for a level guide, or out of the left ruler for an upright one; double-click a ruler to put a guide at that number (an upright one from the top ruler, a level one from the left); or type a number under "Guides" and press "Add level" or "Add upright". Drag a guide to move it, or pick it (click it, or its row in the list) and type its place in "At". Drag it back onto its ruler, press Delete with no point selected, or use "Delete guide" to remove it. "Lock guide" (or `L` with no point selected) keeps a guide from being dragged or deleted; it still snaps. With Snap on, a dragged point, handle or pen point within 5 px of a guide lands on it, and a guide wins over the whole-unit grid; the font's own guide heights snap the same way; `alt` turns all snapping off for that drag. "Align points to guide" moves the selected points onto the picked guide, or onto the nearest guide (yours or the font's) when none is picked, as one undo step; locked points stay. A guide is for every glyph of the font and both weights unless "This glyph only" is pressed. "Show" hides them all, and hidden guides do not snap. Guides are in the canvas's units, as the rulers show them; they never become part of a glyph's lines or versions. In a Bold view that is fitted to Regular's height the saved line keeps whole numbers, so a point put on a guide there can sit up to half a unit off it. For now guides are kept in this browser, per font; they move into the font's own folder with the rest of the editor's settings. Angled guides are not made yet.
- **Right:** type coordinates, a line's angle and length, a handle's angle and length; turn a line straight or curved; set each line's stroke width and where it is cut flat; copy a path out or paste one in. With two or more points selected, the Align buttons give them the same height (Top, Middle, Bottom) or the same X (Left, Centre, Right); their handles move with them.
- **Pointing at a line:** move the pointer over any line or curve, in the glyph or in a ghost glyph, and it lights up in orange without being selected. Under "Selection", two rows that never change size show the selected line and the one under the pointer: which character, line or curve, angle, length, stroke width, start and end points, and for two straight lines how many degrees the one under the pointer is turned from the selected one.
- **Even handles:** hold ⌘ (Ctrl on other systems) while dragging a handle of a smooth point and the handle on the other side takes the same length; with Shift as well, the angle stays and both lengths change together. With a point selected, "Even handles" does it once (the selected handle's length wins, or the longer one's), and "Keep handles even" makes every later drag or typed length of either handle move both. On a corner point neither does anything.
- **Lock:** select points and press Lock (or the L key) to keep them where they are. A locked point is amber with a small padlock. It does not move when it is dragged, nudged, aligned or typed over, alone or in a group, and it cannot be deleted; its handles can still be dragged and typed, and it can still be switched between corner and smooth. Align lines the other points up with the locked one. Unlock (L again) frees it.
- **Versions:** the draft on the canvas is saved as you work. "Tag" keeps it as a named version (v1, v2, … unless you type a name) that later editing never changes. "Confirm" marks one version as the final one for the font; the Confirm button in the top bar does both in one click for the shape on the canvas. The list shows Original (the font's own drawing), each version and the current draft. Pick Original or a version to start again from it (a draft that is in no version yet is offered a name first, and Undo brings it back), to confirm or unconfirm it, to rename it or to delete it. With "Same lines in both weights" on, a version covers both weights under one name; otherwise it belongs to the weight shown.
- **Two points:** select two points (click one, shift-click the other) and the "Selected" rows show how far apart they are: straight distance, across, up/down and the angle of the line between them, with a dashed measuring line on the canvas that follows the points as they move. Type "Across" or "Down" to move the point selected last to that offset from the first (a locked point refuses). More than two points show the width and height of the box they span. With one point selected, pointing at another point, in the glyph or in a ghost glyph, shows how far it is from the selected one.
- **Two lines, one angle:** click a line, then shift-click a second one. Both angles and lengths and the difference between them are shown, and the lines are named on the canvas by where they sit (left and right, or upper and lower). "Use left's angle", "Use right's angle" and "Average" turn them to match, each line about the end that stays (by default the end that joins another line or sits on a guide; change it per line) keeping its length; a locked point never moves, and a line locked at both ends does not turn. "Mirrored" is for two sides that lean opposite ways, as in A or V: the same then means the same lean about the upright. Curves are measured end to end. One undo step.
- **Reference angle:** click a line of a ghost glyph (or select a line and press "Use selected"), then select a line or handle and press "Apply". Angles are as seen on screen: 0° is level, 90° is upright, always 0 to 180, and applying one never flips a line over. The orange mark sits on the piece the angle was read from, for as long as that piece is on the canvas and still has that angle; the angle itself is kept when you open another glyph.
- **Ghost glyphs:** other glyphs of the same font shown faintly behind or beside the one being edited. Beside, each ghost stands after the glyph at its own advance, as in a line of text. Behind, a ghost is placed by its ink (the built shape's own extent, not the centre line and not the advance): "Left" puts the two left ink edges together, "Centre" the two ink centres, "Right" the two right ink edges. The rule is the same whichever glyph of the set is being edited, the heights are always the shared ones, the choice is remembered for the font, and the ghost holds still while a point is dragged. Pointing at a ghost still reads its own coordinates; a ghost drawn behind adds "shown shifted by N", the distance it was moved across.
- **Stepping through a set:** the glyph opened from the grid and its ghosts are one working set, in the order of the ghost box (Q with ghosts "8PR" is Q, 8, P, R). `]` edits the next one and `[` the previous, going round; the small row of buttons at the top left of the canvas does the same by click, and so does a double-click on a ghost. The one being edited leaves the ghosts and the one left behind joins them, in the same order; the ghost box, the weight, the zoom and the place are kept, the draft is saved before leaving, and each glyph keeps its own undo history until another font is opened. Opening a glyph from the grid starts a new set.
- **The other weight:** the small "Bold" (or "Regular") buttons at the top of the canvas show the same glyph in the other weight: "Over" draws it under the one being edited as a faint teal shape with dashed teal centre lines, placed by the same Left, Centre or Right ink rule as a ghost drawn behind; "Beside" draws it after the glyph with its own advance marked. Click the lit button to hide it. It is only shown: `W` still switches the weight being edited. Pointing at it reads its own lines, named with the weight. The choice is remembered for the font.
- **Weights out of step:** two lines at the top of "Versions" say how the two weights stand: in step, this one changed and the other did not (or has no draft), or both changed differently, with the first place they differ. The canvas title says "weights differ", such a glyph has an amber bar under it in the grid, and the "Differ" filter lists them. "Copy these lines to Bold" gives the other weight the centre lines on the canvas, keeping its own stroke widths, gain, cuts and side spaces, as one undo step; "Link the weights" does that and keeps them the same from then on. Where Bold has its own drawing in the font (B, D, M, N, P, S and Z in Asanova) the line says so and the copy asks first.
- **Confirming two weights:** when the other weight would be left without a confirmed version of the same name, "Confirm" and "Tag and confirm" ask each time: "Both" (the other weight gets these lines first, unless it has its own drawing, and both are confirmed under one name), this weight only, or cancel. A glyph confirmed in one weight only has a hollow green dot in the grid.
- **Keys and text boxes:** single-key shortcuts act only when no text box has focus. In a box (the character search, the ghost box, the preview text, a path, a version name, a number) keys type and do nothing else; `Esc` leaves the box.
- **Bottom:** a line of preview text in every weight, drawn with the edits.

"Same lines in both weights" is on when Regular and Bold draw the same centre line in the font script: a change in one weight is then copied to the other, and only the stroke widths differ.

## Where edits are saved

One file per glyph and weight, written by the local server as you work (about a third of a second after each change):

```
edits/<font id>/<codepoint, hex>-<weight>.json     e.g. edits/asanova/0026-Regular.json
```

`edits/` is git-ignored. "Revert glyph" deletes the glyph's files, versions included. The tool never writes into a font's own repository.

To list what is ready for the font, with the lines each one replaces:

```sh
pnpm confirmed asanova            # or: node scripts/confirmed.ts asanova --json
```

A glyph confirmed in one weight and not in another gets a line such as `Bold: not confirmed (draft: none)` under it (`none`, `same as font` or `differs`), and `otherWeights` in the JSON, so a half-confirmed glyph is not applied to one weight by mistake.

```json
{
  "format": "moji-editor/1",
  "font": "asanova",
  "weight": "Regular",
  "codepoint": "0026",
  "char": "&",
  "mode": "skeleton",
  "strokes": [
    { "d": "M720 640 L202 278 C60 170 155 49 307 49 Q450 49 450 219", "width": 105, "weight": 105, "gain": null, "trim": [-50, 700] }
  ],
  "sides": [62, 62],
  "advance": null,
  "linked": true,
  "original": [{ "d": "M707 653 L202 278 C76 182 155 49 307 49 Q450 49 450 219", "width": 105 }],
  "space": { "unitsPerEm": 1000, "baseline": 700, "yDown": true },
  "savedAt": "2026-12-23T02:00:00.000Z"
}
```

- `format` is `moji-editor/1`. Files written under the tool's first name say `fude-glyphs/1`; they are the same format and are read for good.
- `strokes`: one entry per stroked line, in the font script's order. `d` is an SVG path in the font script's own coordinates (y grows downwards; for Asanova the cap height is 0 and the baseline 700). A path keeps the script's style: `H` and `V` for level and upright lines, `Q` where a curve is still quadratic, at most two decimals.
- `width` is the stroke width drawn in this weight; `0` means a filled shape. `weight` and `gain` are what the font script passes to `stroke()`: in Bold, `width = round(weight × gain)`, and changing the width in Bold changes `gain`.
- `trim` is `[top, bottom]` where the stroke is cut flat, or `null`.
- `locked` is only there when the line has locked points: a list of `[contour, point]` pairs, both counted from 0 in the order of `d` (each `M` starts a contour). It is a note for the editor and never changes `d`; a file without it has no locked points.
- `even` is only there when the line has points whose handles are kept even: `[contour, point]` pairs like `locked`. It never changes `d` either.
- `sides` are the left and right side bearings; `advance` is a fixed advance, or `null` when it comes from the shape.
- `original` is what the font had when the glyph was first edited, to find the string to replace. Later saves and tags never change it.
- `tags` is only there when the glyph has saved versions: each has a `name`, the time `at`, and its own `strokes`, `sides` and `advance` in the same form as the draft's. `chosen` is the name of the confirmed one. `strokes`, `sides` and `advance` at the top of the file are always the current draft, which may have moved on from the confirmed version. A file without `tags` is a draft with no versions.
- A line that the font script scales, flips or builds from another glyph also carries `matrix` and `sourceD`: the same line mapped back to the script's coordinates.
- In **outline** mode there is one entry in `strokes` with `width: 0`: the closed contours of the glyph, with y growing downwards and the baseline at `space.baseline` (`y_font = baseline − y`). TrueType's quadratic curves are kept as `Q` until a point on them is moved; then they become cubic `C`.

## What it does not do yet

- It does not build fonts. Edits are files for a person or a script to apply to the font's source.
- The stroked shape is drawn by the browser (butt ends, round joins, a clip for the cut). It matches the built outline closely but is not the build: press "Built" to lay the outline from the font file behind it.
- **Bold is shown as built.** Asanova's build fits a tall Bold glyph to Regular's height (about × 0.94), so the script's Bold line runs past the cap height and the baseline. The canvas shows such a glyph after that fit: the shape, its centre lines, points, handles and cuts sit where the font will have them, on the same guides as Regular, and everything read or typed on screen (positions, angles, lengths, cut heights) is in that built space. The saved file, the path boxes and "Copy path" keep the script's own heights; the fit is applied going in and undone coming out. The fit follows the shape's own height, so it is held still during a drag and worked out again on release: after moving the highest or lowest point the glyph settles back onto Regular's height. With Snap on, a point moved in this view is then put on a whole number in the script's own heights and drawn again from there, so it lands within one unit of the pointer and the saved line has no decimals, in Bold or in a linked Regular; points that were not moved keep their digits. With Snap off, with `alt` held or with the 0.1 nudge, decimals are your choice and stay. The font's centre-line guides (bar centre 75 and 625, round centre 68 and 632) are heights of the script's line, so in such a view they are drawn where the build puts them and labelled "as built N"; cap height, middle and baseline do not move. Ghost glyphs are drawn the same way. "Before the height fit" under "More options" shows the script's own drawing instead. Fonts without such a fit are not affected.
- The preview text has no kerning.
- Arcs (`A`) in a pasted path are refused.
- Pinch-zoom works in Chrome and Safari; other gestures are the ones listed in the window.

## Checks

```sh
pnpm lint && pnpm typecheck && pnpm test     # Biome, TypeScript, Vitest (geometry and file format)
pnpm test:browser                            # Playwright on port 9376, edits go to test-results/
```

## Built with

[opentype.js](https://github.com/opentypejs/opentype.js) (MIT) reads the font files. Everything else is this repository's own code: no framework and no bundler.

## Licence

MIT. See `LICENSE`. The fonts it opens keep their own licences.
