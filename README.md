<p align="center"><img src="https://raw.githubusercontent.com/johnmorrisdotca/moji-editor/main/docs/images/editor.png" alt="Moji Editor with the R of the Asanova font open: its centre lines and points over the stroked shape on a grid, a P standing beside it, the font's characters on the left and the line ASANOVA R&amp;D SALT &amp; PEPPER below" width="1200"></p>

<h1 align="center">Moji Editor <sub>文字エディター</sub></h1>

<p align="center"><strong>A small open-source editor for fonts drawn from code, which runs on your own machine.</strong><br>
Pick a font, open a character, and drag its lines and curves on a large grid.</p>

<p align="center" lang="ja"><strong>コードで描くフォントのための、小さなオープンソースのエディターです。自分のパソコンで動きます。</strong><br>フォントを選び、文字を開いて、大きなマス目の上で線や曲線をドラッグして直せます。</p>

<p align="center">
  <a href="https://github.com/johnmorrisdotca/moji-editor/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/johnmorrisdotca/moji-editor/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="./LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-2f5d4a"></a>
  <img alt="Node 24 or later" src="https://img.shields.io/badge/node-%E2%89%A524-3178c6">
  <img alt="One runtime dependency" src="https://img.shields.io/badge/dependencies-1-2f5d4a">
</p>

<p align="center"><a href="https://johnmorrisdotca.github.io/moji-editor/"><strong>Try it in your browser →</strong></a> · <a href="#try-it--試してみる">Install</a> · <a href="https://johnmorrisdotca.github.io/moji-editor/docs/">Docs</a> · <a href="./docs/guides/using-the-editor.md">Using the editor</a> · <a href="./docs/guides/fonts-and-files.md">Fonts and files</a> · <a href="./CONTRIBUTING.md">Contributing</a> · <a href="./CHANGELOG.md">Changelog</a></p>

<p align="center" lang="ja"><a href="https://johnmorrisdotca.github.io/moji-editor/?lang=ja"><strong>ブラウザーで試す →</strong></a> · <a href="#try-it--試してみる">インストール</a> · <a href="https://johnmorrisdotca.github.io/moji-editor/docs/ja/">ドキュメント</a> · <a href="./docs/guides/ja/using-the-editor.md">エディターの使い方</a> · <a href="./docs/guides/ja/fonts-and-files.md">フォントとファイル</a> · <a href="./CONTRIBUTING.md">開発への参加（英語）</a> · <a href="./CHANGELOG.md">変更履歴</a></p>

## What it does / できること

It is made for fonts that are drawn from code as stroked centre lines: you edit the centre line and its stroke width, and the stroked shape is shown as you go, in Regular and Bold. Any other TTF or OTF opens as outlines. "Moji" (文字) is Japanese for letters and characters.

このエディターは、中心線に太さをつけて描く、コードで作るフォント向けです。中心線と線の太さを直すと、太さをつけた形が、標準と太字でその場に表示されます。それ以外の TTF や OTF は、輪郭として開きます。「Moji」は日本語の「文字」のことです。

- Edit points, handles, lines, stroke widths, side spaces and advance, with snapping, rulers, guides and undo.
- Compare by eye: ghost characters behind or beside, a locked reference you can move anywhere, the other weight, and the widest and narrowest letters.
- Keep named versions, confirm the one that is final, and lay any two over each other to see what changed.
- Make a comparison sheet as a PNG: your characters in every weight, each draft before and after, and your own words at three sizes.
- Every change is a small text file (JSON) that a person or a build script can read.

- 点、ハンドル、線、線の太さ、左右の余白、送り幅を直せます。スナップ、ルーラー、ガイド、元に戻す機能があります。
- 目で見比べられます。ほかの文字を後ろや横に薄く表示したり、固定した見本を好きな場所に置いたり、もう一方の太さや、いちばん幅の広い文字・狭い文字と比べたりできます。
- 版に名前を付けて残し、決定版を選べます。好きな二つの版を重ねて、何が変わったかを確認できます。
- 見比べ用の画像（PNG）を作れます。選んだ文字をすべての太さで並べ、下書きがある文字の変更前と変更後、好きな言葉を三つの大きさで載せます。
- 変更はすべて小さなテキストファイル（JSON）になります。人が読むことも、ビルドのスクリプトで読むこともできます。

The editor does not build fonts. It writes down what you changed, and you or your font's build apply it to the source.

このエディターはフォントをビルドしません。変更した内容を書き出すので、フォントの元データへの反映は、ご自身で行うか、フォントのビルドに任せます。

## Try it / 試してみる

**In your browser, nothing to install:** [the site](https://johnmorrisdotca.github.io/moji-editor/) opens the editor on the Asanova font. What you change stays in your browser; "Download my changes" gives you the files.

**インストールせずに、ブラウザーで試せます。**[公開サイト](https://johnmorrisdotca.github.io/moji-editor/?lang=ja)では、Asanova フォントを開いたエディターを使えます。変更した内容はブラウザーに残り、「Download my changes」（変更をダウンロード）でファイルを受け取れます。

**On your own computer,** you need [Node](https://nodejs.org/) 24 or later and [pnpm](https://pnpm.io/).

**自分のパソコンで使う場合**は、[Node](https://nodejs.org/) 24 以降と [pnpm](https://pnpm.io/) が必要です。

```sh
git clone https://github.com/johnmorrisdotca/moji-editor.git
cd moji-editor && pnpm install
pnpm start        # http://localhost:9375
```

No font is built into the editor, so the page opens on **Add font**. If you have no font to hand, run `node e2e/fixture.ts`: it makes some made-up sample fonts in `test-results/fixture`. Give that folder's full path to "Look in a folder".

このエディターにはフォントが入っていないので、最初は「Add font」（フォントを追加）の画面が開きます。手元にフォントがない場合は、`node e2e/fixture.ts` を実行すると、`test-results/fixture` に架空のサンプルフォントがいくつかできます。そのフォルダーのフルパスを「Look in a folder」（フォルダーの中を探す）に入れてください。

## Adding a font / フォントの追加

**From a folder.** Type the folder that holds your font repositories, press "Look" and tick the fonts it found, or give one font's own folder. Looking only reads file names and font headers.

フォルダーから追加する場合は、フォントのリポジトリが入っているフォルダーの場所を入力して「Look」（探す）を押し、見つかったフォントにチェックを入れます。フォント一つ分のフォルダーを直接指定することもできます。探すときは、ファイル名とフォントのヘッダーを読むだけです。

**From a git address, read only.** Give the `https://` address of a public repository. Its newest state is copied into the editor's own folder, nothing in the copy is ever run, and the copy is never written to. What you change is kept beside it, in the editor's folder.

git のアドレスから追加する場合は、公開リポジトリの `https://` のアドレスを入力します。こちらは読み取り専用です。最新の内容がエディターのフォルダーにコピーされます。コピーの中のものは一切実行せず、コピーに書き込むこともありません。変更した内容は、エディターのフォルダーに別に保存します。

## Where your work is kept / 作業の保存先

In the font's own repository, in one folder named `moji-editor`, so it can be committed with the font and opened again by anyone who has the repository.

フォント自身のリポジトリの中にある `moji-editor` フォルダーに保存します。フォントと一緒にコミットでき、リポジトリを持っている人なら誰でも開き直せます。

```
<your font's repository>/
  moji-editor/
    font.json                               name, font files, guide heights, preview text, what is shown
    guides.json                             your guides
    glyphs/<code point>-<weight>.json       one character: the draft, its versions, the confirmed one
    sheets/<yyyy-mm-dd>-<name>.png          comparison sheets you saved
    centre-lines.json                       only for a font drawn from centre lines
```

A change is saved about a third of a second after you make it. The editor writes inside `moji-editor/` and nowhere else in your repository. For a read-only font the same files are kept in the editor's `data/overlay/` folder.

変更すると、約 0.3 秒後に保存されます。リポジトリの中でエディターが書き込むのは `moji-editor/` の中だけです。読み取り専用のフォントの場合は、同じファイルをエディターの `data/overlay/` フォルダーに保存します。

`pnpm confirmed <font id>` lists the characters you have confirmed, with the lines each one replaces. Every file's format is in [Fonts and files](./docs/guides/fonts-and-files.md).

`pnpm confirmed <font id>` を実行すると、決定版にした文字と、それぞれが置き換える元の線が一覧で表示されます。各ファイルの形式は[フォントとファイル](./docs/guides/ja/fonts-and-files.md)にあります。

## Keys / キー操作

Single keys work only when no text box has the focus. On systems other than a Mac, use Ctrl for ⌘ and Alt for ⌥.

キー一つのショートカットは、文字の入力欄を使っていないときだけ働きます。Mac 以外では、⌘ の代わりに Ctrl、⌥ の代わりに Alt を使います。

| Keys / キー | What it does / 機能 |
|---|---|
| `V` · `P` | Select tool · Pen tool<br>選択ツール・ペンツール |
| `⌘Z` · `⇧⌘Z` | Undo · Redo<br>元に戻す・やり直す |
| `⌘A` | Select every point<br>すべての点を選択 |
| `←` `↑` `→` `↓` | Move by 1 unit; with `⇧` 10, with `⌥` 0.1<br>1 ユニット移動（`⇧` で 10、`⌥` で 0.1） |
| `⌫` · `Delete` | Delete the selected points or guide<br>選んだ点やガイドを削除 |
| `Esc` · `Enter` | Clear the selection, or leave the pen; `Esc` also leaves a text box or a comparison<br>選択を解除、またはペンを終了。`Esc` は入力欄や比較表示からも抜けます |
| `F` · `B` · `S` | Show the stroked shape · the built outline · snapping<br>太さをつけた形の表示・ビルド済み輪郭の表示・スナップの切り替え |
| `L` | Lock or unlock the selected points or guide<br>選んだ点やガイドの固定と解除 |
| `W` | Switch weight<br>太さを切り替える |
| `[` · `]` | Previous · next character of the ghost box<br>ゴーストの欄の前の文字・次の文字 |
| `0` · `+` · `-` | Fit · zoom in · zoom out<br>全体表示・拡大・縮小 |
| `Space` + drag / ドラッグ | Pan<br>画面の移動 |
| `⇧` + drag / ドラッグ | A point level or upright; a handle at its angle<br>点は水平か垂直に、ハンドルは角度を保って移動 |
| `⌘` + drag / ドラッグ | Both handles the same length<br>両側のハンドルを同じ長さに |
| `⌥` + drag / ドラッグ | No snapping<br>スナップせずに移動 |
| Double-click / ダブルクリック | On a line, add a point; on a point, corner or smooth<br>線の上では点を追加、点の上では角の点と滑らかな点の切り替え |

## A font's exporter / フォントの書き出しプログラム

A font whose characters are drawn by its own script shows its centre lines in one of two ways. Either its folder holds them as a file, `moji-editor/centre-lines.json`, or it brings a small program of its own, named in `font.json`, which the editor runs from the font's folder:

独自のスクリプトで文字を描くフォントでは、中心線を表示する方法が二つあります。一つは、中心線をまとめたファイル `moji-editor/centre-lines.json` をフォルダーに置く方法です。もう一つは、フォント側の小さなプログラムを `font.json` に指定する方法で、エディターはフォントのフォルダーからそのプログラムを実行します。

```json
{ "adapter": { "script": "sources/build.py", "exporter": "moji-editor/export.py", "python": "python3" } }
```

```sh
<interpreter> <exporter> <out.json>
```

The program writes the centre lines file to the path it is given. It is run only when **your own list** of fonts says `"runAdapter": true` for that font, and never for a read-only one. Without that, the editor reads the file in the folder if there is one, and otherwise opens the font as outlines and says so. The editor has no reader of its own for any font's script.

プログラムは、指定された場所に中心線のファイルを書き出します。実行するのは、**自分のフォント一覧**でそのフォントに `"runAdapter": true` を指定した場合だけです。読み取り専用のフォントでは実行しません。指定がなければ、フォルダーに中心線のファイルがあればそれを読み、なければ輪郭として開いて、そのことを画面に表示します。エディター自身には、フォントのスクリプトを読み取る機能はありません。

## What it never does / しないこと

- It never runs anything from a font copied from a git address.
- It never runs a font's program unless your own list allows it. Nothing a font's folder says can switch that on.
- It never writes in a font's repository outside `moji-editor/`, and never writes to a read-only font at all.
- It never runs git in your repository: committing is yours. The one time it runs git is to copy the address you gave it.
- It never listens beyond your own computer (127.0.0.1), and it refuses changes asked for by any other web page.

- git のアドレスからコピーしたフォントの中身は、一切実行しません。
- 自分のフォント一覧で許可しないかぎり、フォントのプログラムは実行しません。フォントのフォルダーに何が書かれていても、実行できるようにはなりません。
- フォントのリポジトリでは `moji-editor/` の外に書き込みません。読み取り専用のフォントには何も書き込みません。
- リポジトリで git を実行することはないので、コミットはご自身で行います。git を使うのは、指定されたアドレスをコピーするときだけです。
- 接続を受け付けるのは自分のパソコン（127.0.0.1）からだけです。ほかのウェブページから変更を求められても断ります。

## Development / 開発

```sh
pnpm lint && pnpm typecheck && pnpm test     # Biome, TypeScript, Vitest
pnpm test:browser                            # Playwright, on made-up fonts built in test-results/
pnpm test:site                               # builds the public site into site/ and tests it
```

There is no framework and no bundler: the server removes the types from the TypeScript and the browser loads the modules as they are. See [Contributing](./CONTRIBUTING.md).

フレームワークもバンドラーも使っていません。サーバーが TypeScript から型の記述を取り除き、ブラウザーがそのモジュールをそのまま読み込みます。詳しくは[開発への参加（英語）](./CONTRIBUTING.md)をご覧ください。

## Licence and credits / ライセンスとクレジット

MIT, see [LICENSE](./LICENSE). The fonts you open keep their own licences.

ライセンスは MIT です（[LICENSE](./LICENSE)）。開いたフォントには、それぞれのライセンスがそのまま適用されます。

The editor uses [opentype.js](https://github.com/opentypejs/opentype.js) (MIT) to read font files. It is developed with [TypeScript](https://www.typescriptlang.org/) (Apache-2.0), [Biome](https://biomejs.dev/) (MIT or Apache-2.0), [Vitest](https://vitest.dev/) (MIT) and [Playwright](https://playwright.dev/) (Apache-2.0). The picture above shows [Asanova](https://github.com/johnmorrisdotca/asanova), a font under the [SIL Open Font License 1.1](https://github.com/johnmorrisdotca/asanova/blob/main/OFL.txt). It is not part of the editor.

フォントファイルの読み込みには [opentype.js](https://github.com/opentypejs/opentype.js)（MIT）を使っています。開発には [TypeScript](https://www.typescriptlang.org/)（Apache-2.0）、[Biome](https://biomejs.dev/)（MIT または Apache-2.0）、[Vitest](https://vitest.dev/)（MIT）、[Playwright](https://playwright.dev/)（Apache-2.0）を使っています。上の画像に写っているのは [Asanova](https://github.com/johnmorrisdotca/asanova) というフォントで、[SIL Open Font License 1.1](https://github.com/johnmorrisdotca/asanova/blob/main/OFL.txt) で公開されています。エディターには含まれていません。
