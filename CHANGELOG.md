# Changelog / 変更履歴

## [0.3.0] - 2027-01-01

- Click a letter in the preview text to edit it, in the weight of that row. The letter being edited is marked there.
- プレビューの文章の文字をクリックすると、その行の太さでその文字を編集できます。編集中の文字には印が付きます。
- Drag the left edge line or the advance line on the canvas to space a glyph. The side space and advance boxes take sums such as 62+10 or +10, and =n for the same as another character.
- キャンバスの左端の線か送り幅の線をドラッグして、文字の左右の余白を調整できます。余白と送り幅の欄には、62+10 や +10 のような計算と、ほかの文字と同じ値にする =n を入れられます。
- "Check" (C) rings what is hard to see by eye: an end that sticks out of the line it joins, strokes that nearly touch, lines nearly level or upright, and points nearly in one place. "To check" lists the glyphs that have such a mark.
- 「Check」（C）は、目で見つけにくい所に丸を付けます。つながる線からはみ出した端、触れそうな線、ほぼ水平や垂直の線、ほとんど同じ位置の点です。「To check」で、印がある文字だけを一覧にできます。
- Hold Space to see the letters filled, with no points, lines, guides or rulers.
- Space を押している間、点、線、ガイド、ルーラーを消して、塗りつぶした文字を見られます。

## [0.2.0] - 2026-12-29

- When a capital and its small letter match in every weight, the grid shows them once under the capital. Search for either one. Saving, confirming and reverting work on both.
- 大文字と小文字の字形と幅がどの太さでも同じなら、文字の一覧には大文字だけが並びます。どちらでも検索でき、保存、決定、変更の破棄は両方に反映されます。

## [0.1.0] - 2026-12-28

- The first version on npm: `npx @johnmorrisdotca/moji-editor` gets the editor and starts it.
- npm で最初の版を公開しました。`npx @johnmorrisdotca/moji-editor` で、エディターのダウンロードと起動ができます。
- The site has the family's new header, tabs and footer, and a tab with every letter of the font: a click opens the letter in the editor.
- 公開サイトを、ファミリー共通の新しいヘッダー、タブ、フッターにしました。フォントのすべての文字が並ぶタブもでき、文字をクリックするとエディターで開きます。
- The editor can run on a home server and be opened from the other devices in the house: set `MOJI_HOSTS` to the server's names or addresses. There is no password, so keep it off the internet.
- エディターを家のサーバーで動かし、家の中のほかの機器から開けるようになりました。`MOJI_HOSTS` にサーバーの名前かアドレスを書きます。パスワードはないため、インターネットには公開しないでください。
- First version of the editor. Open your own fonts from a folder or a git address, edit each character's centre lines or outlines with rulers, guides and snapping, keep named versions and confirm one, compare them, lock a reference glyph, and save comparison sheets. Work is kept in each font's own repository.
- エディターの最初の版です。フォルダーや git のアドレスから自分のフォントを開き、ルーラー、ガイド、スナップを使って、文字ごとに中心線や輪郭を直せます。版に名前を付けて残し、決定版を選び、版どうしを比べられます。見本の文字を固定して参考にしたり、見比べ用の画像を保存したりもできます。作業内容は、それぞれのフォントのリポジトリに保存します。
- A public site: a home page, the editor itself running in the browser on the Asanova font with nothing to install, a download of the changes made there, and these guides as a documentation site.
- 公開サイトができました。ホームページ、インストールせずにブラウザーで使える、Asanova フォントを開いたエディター、そこで変更した内容のダウンロード、ガイドをまとめたドキュメントサイトがあります。
- Each symbol in the grid has under it the character it stands for; "Letter labels" hides them. A click inside a dot or filled shape selects all of it, and a whole shape or line can be deleted at once.
- 一覧の記号の下に、対応する文字が表示されるようになりました。「Letter labels」（文字の表示）で隠せます。丸などの塗りつぶした形は、内側をクリックすると全体が選ばれます。形や線を丸ごと削除することもできます。
