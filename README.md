# Moji Editor

A small glyph editor that runs on your own machine. Pick one of your fonts, see all its characters, click one, and drag its lines and curves on a large grid, as in a vector drawing program. Every change is saved as a small file that a person or a build script can read.

It is made for fonts that are **drawn from code as stroked centre lines**: you edit the centre line and its stroke width, and the stroked shape is shown live in Regular and Bold. Any other TTF or OTF opens in plain **outline** mode.

"Moji" (文字) is Japanese for letters and characters.

## Start

```sh
pnpm install
pnpm start        # http://localhost:9375
```

Needs Node 24 or later. No font is built into the editor: on the first run the page opens on **Add font**. Type the folder that holds your repositories (for example `~/Projects`), press "Look", tick the fonts it found and press "Add selected" or "Add all" (see "Adding fonts" below). Nothing of a font is copied into this repository.

## Using it

- **Top bar:** weight, tool (Select or Pen), undo and redo, what to show (the stroked shape, snapping, the outline from the built font file), zoom.
- **One view for the whole font:** every character and weight opens at the same size, with the cap height and the baseline at the same height on screen, so two letters can be compared by eye. The view runs from 36% of the cap height above the cap line to 27% below the baseline: room for overshoot, cut lines, tails, commas, ordinary descending parts and the marks of voiced kana. Accents on capitals and a few deep glyphs run out of it: scroll, or zoom out. A glyph too wide for the window keeps its left edge in place and runs off to the right. A zoom or pan made by hand is kept from character to character and, for each font, across reloads; "Fit" (the 0 key) goes back to the font's view. "Fit this glyph", under More options, fills the canvas with the one glyph.
- **Left:** the fonts of your list and "Add font…", then every character of the open font. Click one to open it. A red dot marks a draft (a saved edit with nothing confirmed), a green dot a confirmed glyph, and both together a confirmed glyph whose draft has moved on. "Draft" and "Confirmed" above the grid show only those. Type a character or `U+0026` in the box to jump. The small note under the grid says where the open font's work is kept, where its centre lines come from, its licence, and anything in its folder that was ignored.
- **Canvas:** the glyph with its guides (cap height, baseline, bar and round centre lines, left edge and advance). Drag points and handles; drag a line to move it; double-click a line to add a point, a point to switch corner and smooth. The keys are listed at the bottom of the window.
- **Rulers:** a ruler along the top and one down the left of the canvas, inside the canvas box. They count in the same units as every readout on the page: the font's design units as the glyph is built, with y growing downwards, 0 at the cap height and the baseline at the cap height's value (700 in a font with a 700-unit cap height), so numbers above the cap height are negative; x is the glyph's own drawing x, in which the left edge line is wherever the left space puts it. Numbers fall on 1, 5, 10, 50, 100 … units, whichever keeps them readable at the present zoom, and follow zoom and pan exactly. A red mark on each ruler follows the pointer, a blue band shows the extent of the selected points, and the font's guide heights are marked in green with their values on the left ruler. "Rulers" under "More options" hides them; the choice is kept in this browser.
- **Guides:** drag down out of the top ruler for a level guide, or out of the left ruler for an upright one; double-click a ruler to put a guide at that number (an upright one from the top ruler, a level one from the left); or type a number under "Guides" and press "Add level" or "Add upright". Drag a guide to move it, or pick it (click it, or its row in the list) and type its place in "At". Drag it back onto its ruler, press Delete with no point selected, or use "Delete guide" to remove it. "Lock guide" (or `L` with no point selected) keeps a guide from being dragged or deleted; it still snaps. With Snap on, a dragged point, handle or pen point within 5 px of a guide lands on it, and a guide wins over the whole-unit grid; the font's own guide heights snap the same way; `alt` turns all snapping off for that drag. "Align points to guide" moves the selected points onto the picked guide, or onto the nearest guide (yours or the font's) when none is picked, as one undo step; locked points stay. A guide is for every glyph of the font and both weights unless "This glyph only" is pressed. "Show" hides them all, and hidden guides do not snap. Guides are in the canvas's units, as the rulers show them; they never become part of a glyph's lines or versions. In a Bold view that is fitted to Regular's height the saved line keeps whole numbers, so a point put on a guide there can sit up to half a unit off it. Guides are kept with the font, in `guides.json` (see "Where a font's work is kept"), so the next person who opens the font sees them. Angled guides are not made yet.
- **Right:** two rows at the top always show the selected piece and the one under the pointer. Under them, five tabs show one part at a time, and the open one is remembered in this browser: "Selection" (the selected point, handle or line, and the reference angle), "Glyph" (side spaces, advance, each line's path, width and cut), "Versions", "Ghosts" and "Guides". The ghost characters box and its Behind / Beside buttons are not in a tab: they stay in the strip at the top left of the canvas, with the row of the working set (which scrolls sideways inside the strip when it is long) and the other weight's Over / Beside. In them you can type coordinates, a line's angle and length, a handle's angle and length; turn a line straight or curved; set each line's stroke width and where it is cut flat; copy a path out or paste one in. With two or more points selected, the Align buttons give them the same height (Top, Middle, Bottom) or the same X (Left, Centre, Right); their handles move with them.
- **Pointing at a line:** move the pointer over any line or curve, in the glyph or in a ghost glyph, and it lights up in orange without being selected. Under "Selection", two rows that never change size show the selected line and the one under the pointer: which character, line or curve, angle, length, stroke width, start and end points, and for two straight lines how many degrees the one under the pointer is turned from the selected one.
- **Even handles:** hold ⌘ (Ctrl on other systems) while dragging a handle of a smooth point and the handle on the other side takes the same length; with Shift as well, the angle stays and both lengths change together. With a point selected, "Even handles" does it once (the selected handle's length wins, or the longer one's), and "Keep handles even" makes every later drag or typed length of either handle move both. On a corner point neither does anything.
- **Lock:** select points and press Lock (or the L key) to keep them where they are. A locked point is amber with a small padlock. It does not move when it is dragged, nudged, aligned or typed over, alone or in a group, and it cannot be deleted; its handles can still be dragged and typed, and it can still be switched between corner and smooth. Align lines the other points up with the locked one. Unlock (L again) frees it.
- **Versions:** the draft on the canvas is saved as you work. "Tag" keeps it as a named version (v1, v2, … unless you type a name) that later editing never changes. "Confirm" marks one version as the final one for the font; the Confirm button in the top bar does both in one click for the shape on the canvas. The list shows Original (the font's own drawing), each version and the current draft. Pick Original or a version to start again from it (a draft that is in no version yet is offered a name first, and Undo brings it back), to confirm or unconfirm it, to rename it or to delete it. With "Same lines in both weights" on, a version covers both weights under one name; otherwise it belongs to the weight shown.
- **When the font's own drawing changes:** if the font draws a glyph differently from what it drew when your draft of it was started, a notice sits over the bottom of the canvas and the glyph has a dashed blue frame in the grid. "Use the font's new drawing" keeps your draft as a version ("draft before font change") and starts the glyph again from the new drawing. "Keep my draft" records which drawing you chose to keep it over (`keptOver` in the glyph's file), so it is only asked again if the font changes that glyph again. Nothing is asked when your draft already draws exactly what the font now draws. A change to the font is seen when the font is opened or the page reloaded.
- **Two points:** select two points (click one, shift-click the other) and the "Selected" rows show how far apart they are: straight distance, across, up/down and the angle of the line between them, with a dashed measuring line on the canvas that follows the points as they move. Type "Across" or "Down" to move the point selected last to that offset from the first (a locked point refuses). More than two points show the width and height of the box they span. With one point selected, pointing at another point, in the glyph or in a ghost glyph, shows how far it is from the selected one.
- **Two lines, one angle:** click a line, then shift-click a second one. Both angles and lengths and the difference between them are shown, and the lines are named on the canvas by where they sit (left and right, or upper and lower). "Use left's angle", "Use right's angle" and "Average" turn them to match, each line about the end that stays (by default the end that joins another line or sits on a guide; change it per line) keeping its length; a locked point never moves, and a line locked at both ends does not turn. "Mirrored" is for two sides that lean opposite ways, as in A or V: the same then means the same lean about the upright. Curves are measured end to end. One undo step.
- **Reference angle:** click a line of a ghost glyph (or select a line and press "Use selected"), then select a line or handle and press "Apply". Angles are as seen on screen: 0° is level, 90° is upright, always 0 to 180, and applying one never flips a line over. The orange mark sits on the piece the angle was read from, for as long as that piece is on the canvas and still has that angle; the angle itself is kept when you open another glyph.
- **Ghost glyphs:** other glyphs of the same font shown faintly behind or beside the one being edited. Beside, each ghost stands after the glyph at its own advance, as in a line of text. Behind, a ghost is placed by its ink (the built shape's own extent, not the centre line and not the advance): "Left" puts the two left ink edges together, "Centre" the two ink centres, "Right" the two right ink edges. The rule is the same whichever glyph of the set is being edited, the heights are always the shared ones, the choice is kept with the font, and the ghost holds still while a point is dragged. The characters in the ghost box and the preview text are kept with the font too. Pointing at a ghost still reads its own coordinates; a ghost drawn behind adds "shown shifted by N", the distance it was moved across.
- **Widest and narrowest:** under "Ghosts", "Show on the canvas" (off to begin with) draws the width of the widest glyph of a set as a pair of green upright lines and of the narrowest as a pair of red ones, and the tallest and shortest the same way as level lines, each named with its size in units. The set is capitals, small letters, figures or kana (only those the font has), never the whole font. The sizes are of the ink, as the glyph is seen (a Bold glyph as built). The width lines are placed against the ink of the glyph being edited by the Left, Centre or Right rule of the ghosts; the height lines stand where that glyph's ink stands. Each of the four boxes is filled with what was found and takes any other character; emptying it goes back. The switch, the set and the characters typed are kept with the font (`view.extremes` and `compare` in `font.json`).
- **Compare:** at the bottom of "Versions", pick an A and a B from the font's own drawing, the draft and the saved versions of the glyph, and press "Compare". The canvas shows the two in the weight being edited, A in blue and B in orange, each named with its advance, "Side by side" or "Over each other" (both from one left edge by the ghosts' Left, Centre or Right rule), and the tab lists what differs from A to B: line widths, side spaces, the advance, how many points moved and by how much at most, handles and cuts. Nothing can be edited while comparing: only zoom and pan work. "Leave compare" (or `Esc`) puts the canvas back as it was.
- **Locked reference:** in the "Ghosts" tab, "Lock" beside a ghost character pins that glyph where it is. A locked one is drawn in violet and marked "locked"; it cannot be opened by a double-click, the buttons above the canvas or `[` and `]`, and nothing selects it. Drag one of its lines to put it anywhere (`Shift` for level or upright, `Alt` for hundredths); the tab shows its offset from the usual place, and "Put it back" returns it. A click on its line still takes the angle for "Reference angle", and with snapping on, dragged points snap to its points and to its level and upright lines. It stays put while you edit or open other glyphs, and is kept with the font's settings.
- **Sheet:** the "Sheet" button draws a comparison picture of the loaded font, 1600 pixels wide, headed with its name: the characters you choose in every weight, side by side on one baseline; each glyph with a draft, before and after (the first 60); and one line of your own words at three sizes in each weight. The preview is the very file. "Save to the font's repository" writes `moji-editor/sheets/<yyyy-mm-dd>-<name>.png`, never over a file that is there (the next one is numbered `-2`); a read-only font's sheets go to the editor's own copy. "Download" gives the same file without saving it. The editor never runs git: commit a sheet yourself if you want it kept.
- **True centres:** "Centres" in the top bar (off to begin with, kept with the font) draws the centre lines of the glyph's ink (solid orange) and of its frame (dashed violet: the advance across, cap height to baseline down), each with its place and how far apart the two are. The same numbers are always under "Glyph", with "Centre the ink across": on an outline it moves the points to the middle of the advance; on centre lines it shares the two side spaces out equally round the ink, since the build places the ink by them, and the lines and the advance stay. One undo step. With Snap on it moves by whole units, so half a unit can be left over.
- **Stepping through a set:** the glyph opened from the grid and its ghosts are one working set, in the order of the ghost box (Q with ghosts "8PR" is Q, 8, P, R). `]` edits the next one and `[` the previous, going round; the small row of buttons at the top left of the canvas does the same by click, and so does a double-click on a ghost. The one being edited leaves the ghosts and the one left behind joins them, in the same order; the ghost box, the weight, the zoom and the place are kept, the draft is saved before leaving, and each glyph keeps its own undo history until another font is opened. Opening a glyph from the grid starts a new set.
- **The other weight:** the small "Bold" (or "Regular") buttons at the top of the canvas show the same glyph in the other weight: "Over" draws it under the one being edited as a faint teal shape with dashed teal centre lines, placed by the same Left, Centre or Right ink rule as a ghost drawn behind; "Beside" draws it after the glyph with its own advance marked. Click the lit button to hide it. It is only shown: `W` still switches the weight being edited. Pointing at it reads its own lines, named with the weight. The choice is remembered in this browser.
- **Weights out of step:** two lines at the top of "Versions" say how the two weights stand: in step, this one changed and the other did not (or has no draft), or both changed differently, with the first place they differ. The canvas title says "weights differ", such a glyph has an amber bar under it in the grid, and the "Differ" filter lists them. "Copy these lines to Bold" gives the other weight the centre lines on the canvas, keeping its own stroke widths, gain, cuts and side spaces, as one undo step; "Link the weights" does that and keeps them the same from then on. Where Bold has its own drawing in the font the line says so and the copy asks first.
- **Confirming two weights:** when the other weight would be left without a confirmed version of the same name, "Confirm" and "Tag and confirm" ask each time: "Both" (the other weight gets these lines first, unless it has its own drawing, and both are confirmed under one name), this weight only, or cancel. A glyph confirmed in one weight only has a hollow green dot in the grid.
- **Keys and text boxes:** single-key shortcuts act only when no text box has focus. In a box (the character search, the ghost box, the preview text, a path, a version name, a number) keys type and do nothing else; `Esc` leaves the box.
- **Bottom:** a line of preview text in every weight, drawn with the edits.

"Same lines in both weights" is on when Regular and Bold draw the same centre line in the font script: a change in one weight is then copied to the other, and only the stroke widths differ.

## Where a font's work is kept

In the font's own repository, in one folder named `moji-editor`, as plain JSON that can be committed and read in a diff. Whoever opens the repository in this editor sees the same guides, versions and confirmed glyphs. This is so for every font, and the editor does not ask.

```
<your font's repository>/
  moji-editor/
    font.json                       what the font is: name, font files, guide heights, preview text, what is shown
    guides.json                     the guides people added, with their lock state
    glyphs/<codepoint, hex>-<weight>.json     one saved glyph, e.g. glyphs/0026-Regular.json
    centre-lines.json               only for a font drawn from centre lines (see below)
```

The local server writes a glyph's file about a third of a second after each change. "Revert glyph" deletes the glyph's files, versions included. The editor writes inside `moji-editor/` and nowhere else in a font's repository, and it never runs git there: committing is yours.

Which place is in use is worked out on every request, and the note under the character grid says which:

- **The font's own folder** when `<repository>/moji-editor` is there, or when nothing has been saved for the font yet (the folder is then made on the first save, with a `font.json` written from what the list says).
- **This editor's `edits/<font id>/`** when that folder has files from an earlier version of the editor and the repository has no `moji-editor` folder yet. Nothing changes for such a font until its folder appears; from the next request after that the editor reads and writes the folder only. `node scripts/move-to-font-folder.ts <font id>` says what it would copy; with `--write` it builds the folder beside its place, renames it into place in one step, and copies anything saved in the old place meanwhile. It never changes `edits/`, and run again it only compares the two places. `--with-centre-lines` adds `centre-lines.json`.
- **This editor's own copy** (`data/overlay/<font id>/`) for a font marked `"readOnly": true` in the list: the repository is only read, and what you change lies over it.

Whatever you set while working on a font goes with the font, in `font.json`: the preview text, the ghost characters and their ink rule, and what is shown (`view`: ghosts behind or beside, the other weight over or beside, the rulers, the stroked shape, the built outline, your guides, Bold before the height fit). Someone who opens the repository finds the font as you left it. Only what belongs to one screen stays in the browser: zoom and pan, and which side-bar tab is open. Snap is a way of working, not a setting: it is on at every start.

### Add this folder to your font's repository

Only `font.json` is needed, and the editor writes one for you on the first save. Every path in it is relative to the repository's root, with no `..` and nothing absolute; a path that leaves the repository is ignored and named in the page.

```json
{
  "format": "moji-editor/font/1",
  "name": "My Font",
  "weights": { "Regular": "fonts/MyFont-Regular.ttf", "Bold": "fonts/MyFont-Bold.ttf" },
  "guides": [
    { "y": 0, "label": "cap height" },
    { "y": 700, "label": "baseline" }
  ],
  "preview": "Hamburgefonts 0123",
  "references": "HOno",
  "ghostInk": "left",
  "licence": "OFL-1.1"
}
```

- `weights`: a name and a TTF or OTF file for each weight. Left out, the editor looks for font files in the repository's root, `fonts/`, `fonts/ttf/` and `fonts/otf/` and names each by what follows the last hyphen in its file name.
- `guides`: the font's own guide heights, in the editor's space (y grows downwards, the cap height is 0). `"line": true` marks a height of the centre line rather than of the ink. Left out, the guides come from the font file: ascender, cap height, x-height, baseline, descender.
- `preview`, `references`, `ghostInk`: the preview text, the characters in the ghost box, and where a ghost drawn behind sits (`left`, `centre` or `right`). The page writes these three as they change.
- `licence`: one line, shown in the page.
- `centreLines`: where the centre lines file is, if not `moji-editor/centre-lines.json`.
- `bold`: how the font's build makes its Bold, `{ "fitTallerThan": 350, "gains": [[138, 1.3], [104, 1.235], [0, 1.17]] }`. A Bold glyph taller than `fitTallerThan` is squeezed to the height of its Regular drawing; a line of at least the first number of a pair in Regular is drawn that many times as heavy in Bold (used when a line is copied to Bold that Bold did not have). Left out, Bold is shown as its lines are and a copied line keeps its width.
- `adapter`: `{ "script", "exporter", "python", "env" }`: the font's script, and the font's own program that writes its centre lines. See "Scripts are not run" below.
- `theme`: colours by name (`#rrggbb`), kept for the sheets the editor will make.

`guides.json`:

```json
{
  "format": "moji-editor/guides/1",
  "guides": [
    {"id":"g1","axis":"y","at":300.5,"label":"","locked":true,"glyph":null},
    {"id":"g2","axis":"x","at":450,"label":"","locked":false,"glyph":"0026"}
  ]
}
```

`axis` `y` is a level guide at that height and `x` an upright one; `glyph` is `null` for every glyph, or the code point of the one glyph it belongs to.

`centre-lines.json` is what lets a font drawn from stroked centre lines open as centre lines on a machine that does not run the font's script: `{ "source", "capHeight", "weights": { "<weight>": { "glyphs": { "uni0026": { "char", "sides", "advance", "builtAdvance", "strokes": [{ "d", "weight", "gain", "width", "trim", "m" }], "derived" } }, "cmap": { "0026": "uni0026" } } } }`, with paths in the editor's space. `node server/export.ts --to-folder <font id>` writes it from what the font's script gave.

Each file names its `format`. Sizes are capped: `font.json` and `guides.json` 256 KB each, a glyph file 4 MB, `centre-lines.json` 32 MB, 500 guides, 20 weights.

### Adding fonts

"Add font…" sits after the font buttons at the top left. It opens one box with four parts:

- **Look in a folder** (the main way). Type or paste the folder that holds your repositories; the page cannot browse the disk, so the local server reads it. It looks at that folder and at the folders directly inside it, no deeper, and in each one at the folder itself and at `fonts/`, `fonts/ttf/`, `fonts/otf/`, `dist/`, `build/` and `moji-editor/`. A font repository is a folder with a `moji-editor/font.json`, or with `.ttf` or `.otf` files in those places. Each one found is a row: its name (from `font.json`, or from the font file's name table), the weights found, where it is, whether it already has a `moji-editor` folder and whether it is already in your list. The ones with editor work are ticked; "Add selected" adds the ticked ones and "Add all" every one not yet in the list. The folder is remembered, and "Look again" reads it again. There is no timer and no watching: it is read when you open the box or press the button.
- **One folder.** The folder of one font's repository. "Check" shows what was found there before "Add this font" adds it.
- **Git address.** The `https://` address of a public repository. Its newest state is copied into this editor's own `data/clones/<name>/` (git-ignored) and the font is listed as read-only: the copy is only ever read, and what you change is kept in `data/overlay/<name>/`. See "A font copied from a git address" below for what is and is not done.
- **In the list.** Every font of your list with where it is and where the work on it is kept, and "Remove from list", which takes the font out of the list and deletes no file (a copied repository stays in `data/clones/` until you delete it yourself).

Looking reads names and the headers of font files and nothing else: nothing is run and nothing is written. Folders whose name starts with a dot, `node_modules`, `venv`, `worktrees`, `backups`, git worktrees and links that lead out of the folder are passed over. It stops after 2000 folders, 200 fonts or 3 seconds and says so.

A font with no `moji-editor/font.json` is described from its files: the name and each weight's name from the font files' name tables, the guide heights (ascender, cap height, x-height, baseline, descender) from their metrics. That description is written to `moji-editor/font.json` with the first thing you save, so the next person needs nothing but the repository.

### The list of fonts

The list is a file on your computer, outside every repository, that the page writes for you: `fonts.local.json` beside this README when there is one, and otherwise `~/.config/moji-editor/fonts.json` (or under `$XDG_CONFIG_HOME`), made when the first font is added. It can also be written by hand (`fonts.example.json` is the pattern):

```json
{
  "fonts": [
    { "id": "my-font", "path": "~/fonts/my-font" },
    { "id": "a-friends-font", "path": "~/fonts/theirs", "readOnly": true }
  ]
}
```

`id` is the name in the page's address and in `edits/`; `path` is the font's repository. `font` may hold the same fields as `font.json`, used until the repository has one of its own. `lookIn`, beside `fonts`, is the folder last looked in. Three places can be set from outside: `MOJI_FONTS_LIST` (the list), `MOJI_EDITS_DIR` (the edits folder of before, default `edits/`) and `MOJI_DATA_DIR` (the editor's own data, default `data/`).

### Scripts are not run, and only this page can write

- **A font's folder is data.** Every field read from it is checked for type, size and range, and what does not fit is ignored and named in the page. Nothing in a repository is run because its JSON says so.
- **A font's script runs only when your own list says so.** `adapter` names the font's script and, in `exporter`, the font's own program that reads it. The program is run from the font's folder as `<interpreter> <exporter> <out.json>` and writes a centre lines file (the format above); `python` names the interpreter (`python3` if left out) and `env` sets variables for it. The script, the exporter and an interpreter given as a path must be inside the font's folder. It is run only for an entry of your list that has `"runAdapter": true` and is not read-only; the page then says "run by this editor". Without that nothing is run: the editor reads `centre-lines.json` if the folder has one, and otherwise opens the font as outlines and says that the script was not run. With it, the program is run when the server starts and again whenever the font is opened and the script or the exporter is newer than what the editor holds (kept in `data/`, never in the font); `pnpm export` runs it again by hand. A font that names a `script` and no `exporter` is not run at all, and the page says that it needs one.
- **A font copied from a git address is only read.** Only `https://` addresses are taken: ssh, `git@`, http, `file://`, a folder's path, an address with a name or password in it, and anything git could take for an option are refused before git is started. Git is run once, to copy the newest state (`--depth 1`, one branch, no tags), with this computer's git settings left out and hooks, templates, submodules, the large-file filter, links, password prompts and every protocol but https turned off. The copy is stopped and removed when it passes 300 MB or 120 seconds, when git fails (the page gives git's reason), or when no font is found in it. Nothing in the copy is ever run: a script its `font.json` names is not run, whatever your list says, and the editor never writes to the copy.
- **The server listens on 127.0.0.1 only**, answers only requests addressed to `localhost` or `127.0.0.1` on its own port, and refuses any request that changes something unless it comes from its own page (the `Origin` and `Sec-Fetch-Site` headers), so another site open in the browser cannot save, delete, change settings, add a font or start a copy.
- **Names from the page never become paths unchecked.** A glyph file's name must be `<hex>-<weight>`, and a font is found by its id in your list. A folder typed into "Add font" is only read (names and font headers) until you add it, and adding it writes one line in your list and nothing in the folder.

To list what is ready for the font, with the lines each one replaces:

```sh
pnpm confirmed my-font            # or: node scripts/confirmed.ts my-font --json
```

A glyph confirmed in one weight and not in another gets a line such as `Bold: not confirmed (draft: none)` under it (`none`, `same as font` or `differs`), and `otherWeights` in the JSON, so a half-confirmed glyph is not applied to one weight by mistake.

```json
{
  "format": "moji-editor/1",
  "font": "my-font",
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
- `strokes`: one entry per stroked line, in the font script's order. `d` is an SVG path in the font script's own coordinates (y grows downwards; in a font with a 700-unit cap height the cap height is 0 and the baseline 700). A path keeps the script's style: `H` and `V` for level and upright lines, `Q` where a curve is still quadratic, at most two decimals.
- `width` is the stroke width drawn in this weight; `0` means a filled shape. `weight` and `gain` are what the font script passes to `stroke()`: in Bold, `width = round(weight × gain)`, and changing the width in Bold changes `gain`.
- `trim` is `[top, bottom]` where the stroke is cut flat, or `null`.
- `locked` is only there when the line has locked points: a list of `[contour, point]` pairs, both counted from 0 in the order of `d` (each `M` starts a contour). It is a note for the editor and never changes `d`; a file without it has no locked points.
- `even` is only there when the line has points whose handles are kept even: `[contour, point]` pairs like `locked`. It never changes `d` either.
- `sides` are the left and right side bearings; `advance` is a fixed advance, or `null` when it comes from the shape.
- `original` is what the font had when the glyph was first edited, to find the string to replace. Later saves and tags never change it; it is set again only by "Use the font's new drawing", which starts a new draft.
- `keptOver` is only there when the font's drawing changed after the draft began and the person pressed "Keep my draft": the lines the font had then, in the form of `original`. `pnpm confirmed` then gives these, not `original`, as the lines a confirmed version replaces, since they are the ones in the font.
- `tags` is only there when the glyph has saved versions: each has a `name`, the time `at`, and its own `strokes`, `sides` and `advance` in the same form as the draft's. `chosen` is the name of the confirmed one. `strokes`, `sides` and `advance` at the top of the file are always the current draft, which may have moved on from the confirmed version. A file without `tags` is a draft with no versions.
- A line that the font script scales, flips or builds from another glyph also carries `matrix` and `sourceD`: the same line mapped back to the script's coordinates.
- In **outline** mode there is one entry in `strokes` with `width: 0`: the closed contours of the glyph, with y growing downwards and the baseline at `space.baseline` (`y_font = baseline − y`). TrueType's quadratic curves are kept as `Q` until a point on them is moved; then they become cubic `C`.

## What it does not do yet

- It does not build fonts. Edits are files for a person or a script to apply to the font's source.
- The stroked shape is drawn by the browser (butt ends, round joins, a clip for the cut). It matches the built outline closely but is not the build: press "Built" to lay the outline from the font file behind it.
- **Bold is shown as built.** Where the font's `font.json` says that its build fits a tall Bold glyph to Regular's height (`bold.fitTallerThan`), so the script's Bold line runs past the cap height and the baseline. The canvas shows such a glyph after that fit: the shape, its centre lines, points, handles and cuts sit where the font will have them, on the same guides as Regular, and everything read or typed on screen (positions, angles, lengths, cut heights) is in that built space. The saved file, the path boxes and "Copy path" keep the script's own heights; the fit is applied going in and undone coming out. The fit follows the shape's own height, so it is held still during a drag and worked out again on release: after moving the highest or lowest point the glyph settles back onto Regular's height. With Snap on, a point moved in this view is then put on a whole number in the script's own heights and drawn again from there, so it lands within one unit of the pointer and the saved line has no decimals, in Bold or in a linked Regular; points that were not moved keep their digits. With Snap off, with `alt` held or with the 0.1 nudge, decimals are your choice and stay. The font's centre-line guides (bar centre 75 and 625, round centre 68 and 632) are heights of the script's line, so in such a view they are drawn where the build puts them and labelled "as built N"; cap height, middle and baseline do not move. Ghost glyphs are drawn the same way. "Before the height fit" under "More options" shows the script's own drawing instead. Fonts without such a fit are not affected.
- The preview text has no kerning.
- Arcs (`A`) in a pasted path are refused.
- Pinch-zoom works in Chrome and Safari; other gestures are the ones listed in the window.

## Checks

```sh
pnpm lint && pnpm typecheck && pnpm test     # Biome, TypeScript, Vitest (geometry and file format)
pnpm test:browser                            # Playwright on port 9376, on made-up fonts built in test-results/
```

## Built with

[opentype.js](https://github.com/opentypejs/opentype.js) (MIT) reads the font files, and writes the made-up ones the browser tests run on. Everything else is this repository's own code: no framework and no bundler.

## Licence

MIT. See `LICENSE`. The fonts it opens keep their own licences.
