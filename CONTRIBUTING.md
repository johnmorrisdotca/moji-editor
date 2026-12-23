# Contributing

Use Node 24 or later and the pnpm version in `package.json`.

```sh
pnpm install
pnpm start          # the editor, http://localhost:9375
pnpm lint
pnpm typecheck
pnpm test           # geometry, the file formats and what is read from a font's folder
pnpm exec playwright install chromium
pnpm test:browser   # the page, on made-up fonts built in test-results/
```

## The rules of the code

[AGENTS.md](AGENTS.md) lists them all. The ones that decide most changes:

- No font is built into the editor. What is particular to a font goes in its own `moji-editor/` folder.
- A font's folder is data. Everything read from it is checked for type, size and range, and nothing in it can make a program run.
- The editor writes inside a font's `moji-editor/` folder and nowhere else, and never runs git there.
- A change to geometry, a file format or what is read from a folder has a unit test. A change to the page has a browser test, and nothing overflows at 1440 × 900 or 390 × 844.
- No framework and no bundler. A new dependency is MIT, Apache-2.0, BSD or ISC.

Tests make their own fonts. Never add a real font, or its glyphs, to this repository.

## Pull requests

Keep a change small and say how you checked it. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md). Commit under your own name, with no co-author trailer and no tool name.
