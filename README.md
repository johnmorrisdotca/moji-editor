<p align="center"><img src="https://raw.githubusercontent.com/johnmorrisdotca/moji-editor/main/docs/images/editor.png" alt="Moji Editor with the R of the Asanova font open: its centre lines and points over the stroked shape on a grid, a P standing beside it, the font's characters on the left and the line ASANOVA R&amp;D SALT &amp; PEPPER below" width="1200"></p>

<h1 align="center">Moji Editor <sub>文字エディター</sub></h1>

<p align="center"><strong>A small open-source editor for fonts drawn from code, which runs on your own machine.</strong><br>
Pick a font, open a character, and drag its lines and curves on a large grid.</p>

<p align="center" lang="ja"><strong>コードで描くフォントのための、小さなオープンソースのエディターです。自分のパソコンで動きます。</strong><br>フォントを選び、文字を開いて、大きなマス目の上で線や曲線をドラッグして直せます。</p>

<p align="center">
  <a href="https://github.com/johnmorrisdotca/moji-editor/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/johnmorrisdotca/moji-editor/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://www.npmjs.com/package/@johnmorrisdotca/moji-editor"><img alt="npm" src="https://img.shields.io/npm/v/@johnmorrisdotca/moji-editor?color=2f5d4a"></a>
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

**インストールせずに、ブラウザーで試せます。**[公開サイト](https://johnmorrisdotca.github.io/moji-editor/?lang=ja)では、Asanova フォントを開いたエディターを使えます。変更した内容はブラウザーに残り、「変更をダウンロード」でファイルを受け取れます。

**On your own computer,** you need [Node](https://nodejs.org/) 24 or later. This one command gets the editor and starts it; then open `http://localhost:9375`.

**自分のパソコンで使う場合**は、[Node](https://nodejs.org/) 24 以降が必要です。次のコマンド一つで、エディターのダウンロードと起動ができます。そのあと `http://localhost:9375` を開きます。

```sh
npx @johnmorrisdotca/moji-editor
```

To keep it installed, run `npm install -g @johnmorrisdotca/moji-editor` and start it with `moji-editor`. Another port from 9375 to 9399 goes after the command: `moji-editor 9380`.

インストールしておく場合は、`npm install -g @johnmorrisdotca/moji-editor` を実行し、`moji-editor` で起動します。ほかのポート（9375〜9399）を使うときは、`moji-editor 9380` のように番号を付けます。

No font is built into the editor, so the page opens on **Add font**. Give the folder that holds your fonts to "Look in a folder".

このエディターにはフォントが入っていないので、最初は「Add font」（フォントを追加）の画面が開きます。フォントの入っているフォルダーの場所を「Look in a folder」（フォルダーの中を探す）に入力してください。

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

A change is saved about a third of a second after you make it. The editor writes inside `moji-editor/` and nowhere else in your repository. For a read-only font the same files are kept in the editor's own folder, `~/.config/moji-editor/data/overlay/`.

変更すると、約 0.3 秒後に保存されます。リポジトリの中でエディターが書き込むのは `moji-editor/` の中だけです。読み取り専用のフォントの場合は、同じファイルを、エディター自身のフォルダー `~/.config/moji-editor/data/overlay/` に保存します。

`moji-editor confirmed <font id>` lists the characters you have confirmed, with the lines each one replaces. Every file's format is in [Fonts and files](./docs/guides/fonts-and-files.md).

`moji-editor confirmed <font id>` を実行すると、決定版にした文字と、それぞれが置き換える元の線が一覧で表示されます。各ファイルの形式は[フォントとファイル](./docs/guides/ja/fonts-and-files.md)にあります。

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
| `C` | Show or hide the marks of small slips<br>小さなミスの印の表示・非表示 |
| hold `Space` / `Space` を押し続ける | See the letters filled, with no points or lines<br>点や線を消して、塗りつぶした文字を見る |
| `Space` + drag / ドラッグ | Pan<br>画面の移動 |
| `⇧` + drag / ドラッグ | A point level or upright; a handle at its angle<br>点は水平か垂直に、ハンドルは角度を保って移動 |
| `⌘` + drag / ドラッグ | Both handles the same length<br>両側のハンドルを同じ長さに |
| Click a letter in the preview / プレビューの文字をクリック | Edit that letter<br>その文字を編集する |
| Drag an edge line / 端の線をドラッグ | Change that side space<br>その側の余白を変える |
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
git clone https://github.com/johnmorrisdotca/moji-editor.git
cd moji-editor && pnpm install
pnpm start                                   # the editor from the source, http://localhost:9375
node e2e/fixture.ts                          # makes made-up sample fonts in test-results/fixture
pnpm lint && pnpm typecheck && pnpm test     # Biome, TypeScript, Vitest
pnpm test:browser                            # Playwright, on made-up fonts built in test-results/
pnpm test:package                            # packs the package, installs it in an empty folder and starts it
pnpm test:site                               # builds the public site into site/ and tests it
```

There is no framework and no bundler: the types are removed from the TypeScript and the browser loads the modules as they are. See [Contributing](./CONTRIBUTING.md).

フレームワークもバンドラーも使っていません。TypeScript から型の記述を取り除くだけで、ブラウザーがそのモジュールをそのまま読み込みます。詳しくは[開発への参加（英語）](./CONTRIBUTING.md)をご覧ください。

## Licence and credits / ライセンスとクレジット

MIT, see [LICENSE](./LICENSE). The fonts you open keep their own licences.

ライセンスは MIT です（[LICENSE](./LICENSE)）。開いたフォントには、それぞれのライセンスがそのまま適用されます。

The editor uses [opentype.js](https://github.com/opentypejs/opentype.js) (MIT) to read font files. It is developed with [TypeScript](https://www.typescriptlang.org/) (Apache-2.0), [Biome](https://biomejs.dev/) (MIT or Apache-2.0), [Vitest](https://vitest.dev/) (MIT) and [Playwright](https://playwright.dev/) (Apache-2.0). The picture above shows [Asanova](https://github.com/johnmorrisdotca/asanova), a font under the [SIL Open Font License 1.1](https://github.com/johnmorrisdotca/asanova/blob/main/OFL.txt). It is not part of the editor.

フォントファイルの読み込みには [opentype.js](https://github.com/opentypejs/opentype.js)（MIT）を使っています。開発には [TypeScript](https://www.typescriptlang.org/)（Apache-2.0）、[Biome](https://biomejs.dev/)（MIT または Apache-2.0）、[Vitest](https://vitest.dev/)（MIT）、[Playwright](https://playwright.dev/)（Apache-2.0）を使っています。上の画像に写っているのは [Asanova](https://github.com/johnmorrisdotca/asanova) というフォントで、[SIL Open Font License 1.1](https://github.com/johnmorrisdotca/asanova/blob/main/OFL.txt) で公開されています。エディターには含まれていません。

## The family / ファミリー

<!-- family:start (made by kazoku-family-readme from @johnmorrisdotca/kazoku-ui/family-template; change that, not this) -->
Moji Editor is one of a family of small packages, all made for the same site. [See them all](https://johnmorrisdotca.github.io/).
Each is at [github.com/johnmorrisdotca](https://github.com/johnmorrisdotca) or [github.com/spxis](https://github.com/spxis). Each is MIT unless it says otherwise.

Moji Editor は、同じサイトのために作られた小さなパッケージのファミリーの一つです。すべてのパッケージは[一覧ページ](https://johnmorrisdotca.github.io/)で見られます。どのパッケージも上の2つのアカウントのどちらかにあります。特に書かれていなければ、ライセンスは MIT です。

**Fonts / フォント**

- [Asanova](https://github.com/johnmorrisdotca/asanova) (アサノヴァ), [demo](https://johnmorrisdotca.github.io/asanova/): a single-case Latin and kana display font.
  欧文大文字とかなの見出し用書体。
- [Dotastra](https://github.com/johnmorrisdotca/dotastra) (ドタストラ), [demo](https://johnmorrisdotca.github.io/dotastra/): an alphabet of bars and dots.
  棒と点だけのアルファベットのフォント。
- [Kamon Font](https://github.com/johnmorrisdotca/kamon-font) (家紋フォント), [demo](https://johnmorrisdotca.github.io/kamon-font/): Japanese family crests as a font. Not on npm yet.
  日本の家紋を収録したフォント。npm ではまだ公開していません。
- [Microma JP](https://github.com/johnmorrisdotca/michroma-jp) (ミクロマ), [demo](https://johnmorrisdotca.github.io/michroma-jp/): a wide Latin and kana display font.
  横長の欧文・かなの見出し用書体。
- [Moji Editor](https://github.com/johnmorrisdotca/moji-editor) (文字エディター), [demo](https://johnmorrisdotca.github.io/moji-editor/): an open-source glyph editor.
  フォントの字形を描くオープンソースのエディター。

**Games / ゲーム**

- [Domino](https://github.com/johnmorrisdotca/domino) (ドミノ), [demo](https://johnmorrisdotca.github.io/domino/): dominoes and Mexican Train.
  ドミノとメキシカントレイン。
- [Gunjin](https://github.com/johnmorrisdotca/gunjin) (軍人), [demo](https://johnmorrisdotca.github.io/gunjin/): hidden-rank strategy games.
  駒の階級を隠して遊ぶ戦略ゲーム。
- [Hitotsu](https://github.com/johnmorrisdotca/hitotsu) (一つ), [demo](https://johnmorrisdotca.github.io/hitotsu/): a coloured-card shedding game.
  色つきのカードを出し切るゲーム。
- [Houseki](https://github.com/johnmorrisdotca/houseki) (宝石), [demo](https://johnmorrisdotca.github.io/houseki/): gem matching puzzles.
  宝石をそろえるパズル。
- [Jarajara](https://github.com/johnmorrisdotca/jarajara) (ジャラジャラ), [demo](https://johnmorrisdotca.github.io/jarajara/): mahjong tiles as SVG.
  SVG の麻雀牌。
- [Jirai](https://github.com/johnmorrisdotca/jirai) (地雷), [demo](https://johnmorrisdotca.github.io/jirai/): minesweeper with no guessing.
  当てずっぽうに頼らず解けるマインスイーパー。
- [Karakuri](https://github.com/johnmorrisdotca/karakuri) (からくり), [demo](https://johnmorrisdotca.github.io/karakuri/): eight hyper-casual puzzles.
  手軽に遊べる8種類のパズル。
- [Kazu](https://github.com/johnmorrisdotca/kazu) (数), [demo](https://johnmorrisdotca.github.io/kazu/): Sudoku and other number puzzles.
  ナンプレなどの数字パズル。
- [Korokoro](https://github.com/johnmorrisdotca/korokoro) (コロコロ), [demo](https://johnmorrisdotca.github.io/korokoro/): dice and their odds.
  ダイスと出目の確率。
- [Kumimoji](https://github.com/johnmorrisdotca/kumimoji) (組み文字), [demo](https://johnmorrisdotca.github.io/kumimoji/): a fast crossword tile game.
  文字タイルをクロスワードのように並べて速さを競うゲーム。
- [Kyuubu](https://github.com/johnmorrisdotca/kyuubu) (キューブ), [demo](https://johnmorrisdotca.github.io/kyuubu/): a cube puzzle, 2×2 to 7×7.
  回して遊ぶキューブパズル（2×2〜7×7）。
- [Meikyuu](https://github.com/johnmorrisdotca/meikyuu) (迷宮), [demo](https://johnmorrisdotca.github.io/meikyuu/): mazes on grids of many shapes.
  さまざまな形のマスで作る迷路。
- [Narabe](https://github.com/johnmorrisdotca/narabe) (並べ), [demo](https://johnmorrisdotca.github.io/narabe/): abstract board games on one engine.
  一つのエンジンで動くアブストラクトゲーム。
- [Sugoroku](https://github.com/johnmorrisdotca/sugoroku) (双六), [demo](https://johnmorrisdotca.github.io/sugoroku/): backgammon and its variants.
  バックギャモンとその派生ルール。
- [Suido](https://github.com/johnmorrisdotca/suido) (水道), [demo](https://johnmorrisdotca.github.io/suido/): a pipe puzzle.
  パイプをつなぐパズル。
- [Tenka](https://github.com/johnmorrisdotca/tenka) (天下), [demo](https://johnmorrisdotca.github.io/tenka/): a conquest game on a real map.
  実際の地図で遊ぶ征服ゲーム。
- [Tobiishi](https://github.com/johnmorrisdotca/tobiishi) (飛び石), [demo](https://johnmorrisdotca.github.io/tobiishi/): peg solitaire.
  ペグ・ソリティア。
- [Toranpu](https://github.com/johnmorrisdotca/toranpu) (トランプ), [demo](https://johnmorrisdotca.github.io/toranpu/): playing cards and solitaire.
  トランプとソリティア。
- [Tsunagi](https://github.com/johnmorrisdotca/tsunagi) (繋ぎ), [demo](https://johnmorrisdotca.github.io/tsunagi/): a connect-the-pairs puzzle.
  線をつなぐ論理パズル。

**Drawings / 図とイラスト**

- [Chizu](https://github.com/johnmorrisdotca/chizu) (地図), [demo](https://johnmorrisdotca.github.io/chizu/): maps of the world and its regions.
  世界と各地域の地図。
- [Dougu Sports](https://github.com/johnmorrisdotca/dougu-sports) (道具), [demo](https://johnmorrisdotca.github.io/dougu-sports/): sports emblems and gear as SVG.
  SVG のスポーツのエンブレムと用具。
- [Fuda Cards](https://github.com/johnmorrisdotca/fuda-cards) (札), [demo](https://johnmorrisdotca.github.io/fuda-cards/): frames for collectible cards.
  コレクション用のカード枠。
- [Hako Devices](https://github.com/johnmorrisdotca/hako-devices) (箱), [demo](https://johnmorrisdotca.github.io/hako-devices/): computer, phone and console drawings.
  コンピューター、携帯電話、ゲーム機の図。
- [Hata](https://github.com/johnmorrisdotca/hata) (旗), [demo](https://johnmorrisdotca.github.io/hata/): flags as SVG.
  SVG の旗。
- [Kamon Crests](https://github.com/johnmorrisdotca/kamon-crests) (家紋), [demo](https://johnmorrisdotca.github.io/kamon-crests/): Japanese family crests as SVG.
  日本の家紋を SVG で。
- [Koyomi Calendars](https://github.com/johnmorrisdotca/koyomi-calendars) (暦), [demo](https://johnmorrisdotca.github.io/koyomi-calendars/): calendar icons and calendars as SVG.
  SVG のカレンダーアイコンと月間カレンダー。
- [Kyogijo Stadiums](https://github.com/johnmorrisdotca/kyogijo-stadiums) (競技場), [demo](https://johnmorrisdotca.github.io/kyogijo-stadiums/): sports venues drawn to scale.
  縮尺どおりに描いた競技場。
- [Senshu Jerseys](https://github.com/johnmorrisdotca/senshu-jerseys) (選手), [demo](https://johnmorrisdotca.github.io/senshu-jerseys/): sports jerseys and kits as SVG.
  SVG のスポーツ用ジャージとユニフォーム。
- [Taisen Brackets](https://github.com/johnmorrisdotca/taisen-brackets) (対戦), [demo](https://johnmorrisdotca.github.io/taisen-brackets/): tournament brackets as SVG.
  SVG のトーナメント表。

**Look-ups / 辞典・データ**

- [Bushu](https://github.com/johnmorrisdotca/bushu) (部首), [demo](https://johnmorrisdotca.github.io/bushu/): find a kanji by its parts.
  漢字を部品から探す。
- [Darekana](https://github.com/johnmorrisdotca/darekana) (誰かな), [demo](https://johnmorrisdotca.github.io/darekana/): Japanese family names looked up.
  日本の名字を調べる。
- [Jisho](https://github.com/johnmorrisdotca/jisho) (辞書), [demo](https://johnmorrisdotca.github.io/jisho/): Japanese words and kanji.
  日本語の単語と漢字。
- [Kinshu](https://github.com/johnmorrisdotca/kinshu) (金種), [demo](https://johnmorrisdotca.github.io/kinshu/): currencies, cash and exchange rates.
  通貨、現金、為替レート。
- [Kotoba](https://github.com/johnmorrisdotca/kotoba) (言葉), [demo](https://johnmorrisdotca.github.io/kotoba/): word lists and word-game rules.
  単語リストとことば遊びのルール。
- [Kuni](https://github.com/johnmorrisdotca/kuni) (国), [demo](https://johnmorrisdotca.github.io/kuni/): countries and their regions.
  世界の国と行政区画。
- [Meigen Sports](https://github.com/johnmorrisdotca/meigen-sports) (名言), [demo](https://johnmorrisdotca.github.io/meigen-sports/): sports quotations and history.
  スポーツの名言と歴史。
- [Nanori](https://github.com/johnmorrisdotca/nanori) (名乗り), [demo](https://johnmorrisdotca.github.io/nanori/): Japanese names for test data.
  テストデータ用の日本人の名前。

**Text tools / テキストツール**

- [Address Plus](https://github.com/johnmorrisdotca/address-plus) (アドレスプラス), [demo](https://johnmorrisdotca.github.io/address-plus/): address parsing and formatting.
  住所の解析と整形。
- [Dokokana](https://github.com/johnmorrisdotca/dokokana) (どこかな), [demo](https://johnmorrisdotca.github.io/dokokana/): Japanese name search.
  日本人の名前の検索。
- [Hikidashi](https://github.com/johnmorrisdotca/hikidashi) (引き出し), [demo](https://johnmorrisdotca.github.io/hikidashi/): tools for Japanese text.
  日本語の文章に使える小さなツール。
- [Kirimoji](https://github.com/johnmorrisdotca/kirimoji) (切り文字), [demo](https://johnmorrisdotca.github.io/kirimoji/): a Japanese word splitter, with readings.
  日本語の文章の分かち書きと読み。
- [Korasiku](https://github.com/johnmorrisdotca/korasiku) (コラシック), [demo](https://johnmorrisdotca.github.io/korasiku/): many terms found in a text at once.
  文章の中の多くの語をまとめて検索。
- [Ludishtein](https://github.com/johnmorrisdotca/ludishtein) (ルーディシュタイン), [demo](https://johnmorrisdotca.github.io/ludishtein/): the closest word in a list.
  いちばん近い単語の検索。

**Developer tools / 開発ツール**

- [REST in Pieces](https://github.com/spxis/rest-in-pieces) (レスト・イン・ピーシーズ), [demo](https://spxis.github.io/rest-in-pieces/): seeded test data and REST APIs.
  シード値で再現できるテストデータと REST API。
- [SumiLabu Client](https://github.com/johnmorrisdotca/sumilabu-client) (スミラブ・クライアント), [demo](https://johnmorrisdotca.github.io/sumilabu-client/): a ticket and telemetry client.
  チケットとテレメトリーのクライアント。
- [Tane](https://github.com/johnmorrisdotca/tane) (種), [demo](https://johnmorrisdotca.github.io/tane/): seeded random numbers.
  シード値で再現できる乱数。

**Space Program X**

- [Chikyu Earth](https://github.com/johnmorrisdotca/chikyu-earth) (地球), [demo](https://johnmorrisdotca.github.io/chikyu-earth/): a line-drawn globe.
  線画の地球儀。
- [Hoshi Stars](https://github.com/johnmorrisdotca/hoshi-stars) (星), [demo](https://johnmorrisdotca.github.io/hoshi-stars/): stars, constellations and sky maps.
  恒星、星座、星図。
- [Uchusen Rockets](https://github.com/johnmorrisdotca/uchusen-rockets) (宇宙船), [demo](https://johnmorrisdotca.github.io/uchusen-rockets/): rocket drawings and 3D views.
  ロケットの図と3D表示。
- [Wakusei Planets](https://github.com/johnmorrisdotca/wakusei-planets) (惑星), [demo](https://johnmorrisdotca.github.io/wakusei-planets/): the Sun, planets and moons.
  太陽、惑星、衛星。


**This package is Moji Editor.** All the demos share one header and footer and link to each other.

**このパッケージは Moji Editor です。** デモはすべて同じヘッダーとフッターを使っていて、どのデモからもほかのデモに移れます。
<!-- family:end -->
