---
title: Fonts and files
section: explanation
order: 1
description: Where the work is kept, how fonts are added, what each file holds and what the editor will run.
---

Where a font's work is kept, how fonts are added, what each file holds, and what the editor will and will not run.

## Where a font's work is kept

In the font's own repository, in one folder named `moji-editor`, as plain JSON that can be committed and read in a diff. Whoever opens the repository in this editor sees the same guides, versions and confirmed glyphs. This is so for every font, and the editor does not ask.

```text
<your font's repository>/
  moji-editor/
    font.json                       what the font is: name, font files, guide heights, preview text, what is shown
    guides.json                     the guides people added, with their lock state
    glyphs/<codepoint, hex>-<weight>.json     one saved glyph, e.g. glyphs/0026-Regular.json
    centre-lines.json               only for a font drawn from centre lines (see below)
```

The local server writes a glyph's file about a third of a second after each change. "Revert glyph" deletes the glyph's files, versions included. The editor writes inside `moji-editor/` and nowhere else in a font's repository, and it never runs git there: committing is yours.

For a pair such as S and s, each weight has two files, such as `0053-Regular.json` and `0073-Regular.json`. Each has its own character and code point. The draft and versions are the same. A save or revert changes both files together.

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
- `theme`: colours by name (`#rrggbb`). They are kept, and not used yet.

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

The list is a file on your computer, outside every repository, that the page writes for you: `fonts.local.json` in the editor's own folder when there is one, and otherwise `~/.config/moji-editor/fonts.json` (or under `$XDG_CONFIG_HOME`), made when the first font is added. It can also be written by hand ([`fonts.example.json`](../../fonts.example.json) is the pattern):

```json
{
  "fonts": [
    { "id": "my-font", "path": "~/fonts/my-font" },
    { "id": "a-friends-font", "path": "~/fonts/theirs", "readOnly": true }
  ]
}
```

`id` is the name in the page's address and in `edits/`; `path` is the font's repository. `font` may hold the same fields as `font.json`, used until the repository has one of its own. `lookIn`, beside `fonts`, is the folder last looked in. Three places can be set from outside: `MOJI_FONTS_LIST` (the list), `MOJI_EDITS_DIR` (the edits folder of before, default `edits/`) and `MOJI_DATA_DIR` (the editor's own data, default `data/`). The installed editor keeps `edits/` and `data/` in `~/.config/moji-editor/`, and an editor run from the source keeps them in its own folder. If the editor is not installed, write `npx @johnmorrisdotca/moji-editor` for the command `moji-editor` on this page.

### Scripts are not run, and only this page can write

- **A font's folder is data.** Every field read from it is checked for type, size and range, and what does not fit is ignored and named in the page. Nothing in a repository is run because its JSON says so.
- **A font's script runs only when your own list says so.** `adapter` names the font's script and, in `exporter`, the font's own program that reads it. The program is run from the font's folder as `<interpreter> <exporter> <out.json>` and writes a centre lines file (the format above); `python` names the interpreter (`python3` if left out) and `env` sets variables for it. The script, the exporter and an interpreter given as a path must be inside the font's folder. It is run only for an entry of your list that has `"runAdapter": true` and is not read-only; the page then says "run by this editor". Without that nothing is run: the editor reads `centre-lines.json` if the folder has one, and otherwise opens the font as outlines and says that the script was not run. With it, the program is run when the server starts and again whenever the font is opened and the script or the exporter is newer than what the editor holds (kept in `data/`, never in the font); `moji-editor export` runs it again by hand. A font that names a `script` and no `exporter` is not run at all, and the page says that it needs one.
- **A font copied from a git address is only read.** Only `https://` addresses are taken: ssh, `git@`, http, `file://`, a folder's path, an address with a name or password in it, and anything git could take for an option are refused before git is started. Git is run once, to copy the newest state (`--depth 1`, one branch, no tags), with this computer's git settings left out and hooks, templates, submodules, the large-file filter, links, password prompts and every protocol but https turned off. The copy is stopped and removed when it passes 300 MB or 120 seconds, when git fails (the page gives git's reason), or when no font is found in it. Nothing in the copy is ever run: a script its `font.json` names is not run, whatever your list says, and the editor never writes to the copy.
- **The server listens on 127.0.0.1 only**, answers only requests addressed to `localhost` or `127.0.0.1` on its own port, and refuses any request that changes something unless it comes from its own page (the `Origin` and `Sec-Fetch-Site` headers), so another site open in the browser cannot save, delete, change settings, add a font or start a copy.
- **A home server can open it to your own network.** Set `MOJI_HOSTS` to the server's names or addresses, with commas between them and no port, such as `MOJI_HOSTS=10.0.0.5,nas`. The server then listens on every network address and also answers requests addressed to those names; the checks above stay. There is no password: everyone on that network can open and change the fonts, so never do this on a server the internet can reach.
- **Names from the page never become paths unchecked.** A glyph file's name must be `<hex>-<weight>`, and a font is found by its id in your list. A folder typed into "Add font" is only read (names and font headers) until you add it, and adding it writes one line in your list and nothing in the folder.

To list what is ready for the font, with the lines each one replaces:

```sh
moji-editor confirmed my-font            # or with --json at the end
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
- `keptOver` is only there when the font's drawing changed after the draft began and the person pressed "Keep my draft": the lines the font had then, in the form of `original`. `moji-editor confirmed` then gives these, not `original`, as the lines a confirmed version replaces, since they are the ones in the font.
- `tags` is only there when the glyph has saved versions: each has a `name`, the time `at`, and its own `strokes`, `sides` and `advance` in the same form as the draft's. `chosen` is the name of the confirmed one. `strokes`, `sides` and `advance` at the top of the file are always the current draft, which may have moved on from the confirmed version. A file without `tags` is a draft with no versions.
- A line that the font script scales, flips or builds from another glyph also carries `matrix` and `sourceD`: the same line mapped back to the script's coordinates.
- In **outline** mode there is one entry in `strokes` with `width: 0`: the closed contours of the glyph, with y growing downwards and the baseline at `space.baseline` (`y_font = baseline − y`). TrueType's quadratic curves are kept as `Q` until a point on them is moved; then they become cubic `C`.
