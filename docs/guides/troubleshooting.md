---
title: Troubleshooting
section: troubleshooting
order: 1
description: A font that will not open, changes that are missing and other common problems.
---

## A font will not open

The editor reads TTF and OTF files. A web font (WOFF or WOFF2), a collection (TTC) or a damaged file is not added, and the page says so.

## The font shows outlines, not centre lines

Centre lines come from a `moji-editor/centre-lines.json` file or from the font's own program, which the installed editor runs only when your list allows it. The note under the character grid says which is in use. See [Fonts and files](fonts-and-files.md).

## My changes on the site are gone

The site keeps them in one browser on one computer. A private window, clearing the site's data or another browser starts empty. Download what you want to keep.

## Port 9375 is in use

The editor is probably already running: open `http://localhost:9375`. To use another port, run `node server/server.ts 9377` (ports 9375 to 9399).

## Something else

[Open an issue](https://github.com/johnmorrisdotca/moji-editor/issues) with what you did, what you expected and what happened.
