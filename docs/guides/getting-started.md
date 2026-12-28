---
title: Getting started
section: tutorial
order: 1
description: Try the editor in your browser, then run it on your own computer.
---

## Try it in your browser

[The site](https://johnmorrisdotca.github.io/moji-editor/) opens the editor on the [Asanova](https://github.com/johnmorrisdotca/asanova) font, with nothing to install. Pick a character on the left and drag a point on the grid.

What you change is kept in your own browser and is there again after a reload. Nothing is uploaded.

- "Download my changes" gives you a ZIP of the same files the installed editor writes into a font's `moji-editor/` folder.
- "Start again" clears your changes and the fonts you added, after asking.
- "Add font…" reads `.ttf` or `.otf` files you choose. They are read inside the page and open as outlines.

The editor needs a large screen.

## Run it on your own computer

You need [Node](https://nodejs.org/) 24 or later. This one command gets the editor and starts it:

```sh
npx @johnmorrisdotca/moji-editor
```

Open `http://localhost:9375`, choose "Add font" and give the folder that holds your font's repository. The installed editor saves your work in that repository.

To keep it installed, run `npm install -g @johnmorrisdotca/moji-editor` and start it with `moji-editor`. `moji-editor --help` lists what else it does.

## Next

[Using the editor](using-the-editor.md) goes through the page part by part. [Fonts and files](fonts-and-files.md) says where the work is kept.
