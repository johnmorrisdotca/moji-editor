# Agents: Moji Editor

A small local glyph editor for the family's fonts. Read `README.md` first.

- **Ports.** Only 9375 to 9399 (this project's block, inside the font projects' 9300 to 9399): 9375 the tool (`pnpm start`), 9376 browser tests (`pnpm test:browser`), 9377 and up for anything else and for worktrees. Every server and every Playwright run names its port explicitly: `node server/server.ts <port>` accepts no other, and `playwright.config.ts` stops without `MOJI_TEST_PORT`. Check `lsof -iTCP:<port> -sTCP:LISTEN` before taking one.
- **Font projects are read-only.** The tool reads font files and Asanova's `sources/build.py` from the font projects at run time and never writes into them. `scripts/export_asanova.py` loads `build.py` as a module (never as a program) with its `ROOT` pointed at a scratch folder.
- **No font binaries and no font data in git.** `data/` (centre lines read from the font script) and `edits/` (what the person drew) are git-ignored. Browser tests write their edits to `test-results/edits`, never to `edits/`.
- **Checks.** `pnpm lint && pnpm typecheck && pnpm test` for anything you touch; `pnpm test:browser` when the page or the server changed (it needs the font projects beside this one).
- **Low-tech.** No framework and no bundler: the server strips the types from `src/*.ts` and the browser loads the modules as they are, so the source uses erasable TypeScript only. One runtime dependency (opentype.js, MIT). New dependencies must be MIT, Apache-2.0, BSD or ISC; no code from GPL font editors.
- **Nothing drawn over the canvas is kept between drawings.** Highlights, marks and labels (the line under the pointer, the reference mark, a measuring line) are worked out again in `renderCanvas` every time, from the pointer's place or from what the mark belongs to; keep the identity, never the coordinates, or the mark stays behind when the glyph, the zoom or the lines change.
- **Geometry is tested.** Path reading and writing, point edits, angle maths and stroke bounds live in `src/geometry.ts` and `src/model.ts` and are covered by `test/`. A change there needs a test.
- **No cloud, nothing that bills, no GitHub Actions.** Nothing is published or pushed from this repository without the owner's word.
- **Commits carry a person's name, never a tool's.** No co-author trailer, no line saying a tool made the change, and no tool or model name in a commit, code, comment or doc.
