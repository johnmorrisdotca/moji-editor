// Every word the site says around the editor, in English and Japanese. The editor itself is in English.
export const REPO = "https://github.com/johnmorrisdotca/moji-editor";
export const SITE = "https://johnmorrisdotca.github.io/moji-editor/";
export const PACKAGE = "@johnmorrisdotca/moji-editor";
export const NPM = `https://www.npmjs.com/package/${PACKAGE}`;
export const ASANOVA = "https://johnmorrisdotca.github.io/asanova/";

export const WORDS = {
  en: {
    pitch: "A small open-source editor for fonts drawn from code.",
    name: "Moji (文字) is Japanese for letters and characters.",
    nameLink: "The name",
    foot: "Moji Editor is free and open source.",
    pageDemo: "Editor",
    pageFull: "Full window",
    pageDocs: "Docs",
    pageAsanova: "Asanova",
    tryIt: "Try the editor",
    here: "This is the whole editor, open on Asanova. Nothing to install.",
    full: "Full window",
    phone: "The editor needs a large screen. Open this page on a computer to use it.",
    frame: "Moji Editor, open on the Asanova font",
    picture: "Moji Editor with a letter of Asanova open: its centre lines and points on a grid, the font's characters on the left",
    letters: "All letters",
    lettersLede: "Every character of the Asanova font. Click one to open it in the editor.",
    lettersPhone: "Every character of the Asanova font. On a computer, a click opens it in the editor.",
    what: "What it does",
    whatLede:
      "For fonts drawn from code as centre lines with a stroke width: you edit the line, and the stroked shape is shown as you go, in Regular and Bold. Any other TTF or OTF opens as outlines.",
    whatEdit: "Move points, handles and lines, and change stroke widths and side spaces, with snapping, rulers, guides and undo.",
    whatCompare:
      "Compare by eye: ghost characters behind or beside, a locked reference, the other weight, and the widest and narrowest letters.",
    whatVersions: "Keep named versions, confirm the final one, and lay any two over each other.",
    whatSheet: "Make a comparison sheet as a PNG picture.",
    own: "Use it on your own computer",
    ownLede:
      "The installed editor works on the font folders on your computer and saves your work there. You need Node 24 or later. This one command gets the editor and starts it:",
    ownRun: 'Then open http://localhost:9375 and choose "Add font".',
    fonts: "Your fonts stay yours",
    fontsSite: 'On this page, "Add font" reads the .ttf or .otf files you choose inside your browser. They are not sent anywhere.',
    fontsOwn:
      "The installed editor listens only to your own computer. It writes in a font's folder only inside moji-editor/, and runs a font's program only when your own list allows it.",
    kept: "Where the work is kept",
    keptSite:
      'On this page: in this browser. "Download my changes" gives you a ZIP of the same files the editor writes into a font\'s moji-editor/ folder. "Start again" clears them.',
    keptOwn:
      "Installed: in the font's own repository, in a folder named moji-editor, so it can be committed with the font. The editor does not build fonts; you or your font's build apply the changes to the source.",
    more: "Guides and links",
    guideStart: "Getting started",
    guideUse: "Using the editor",
    guideFiles: "Fonts and files",
    asanova: "Asanova, the font on this page",
    // try.html
    home: "About Moji Editor",
    nothingSent: "Nothing is uploaded. Your changes, and any font you add, stay in this browser.",
    download: "Download my changes",
    again: "Start again",
    nothing: "There is nothing to download yet. Change a character first.",
    againAsk: "Clear every change, and every font you added, from this browser? Download first what you want to keep.",
    againYes: "Clear everything",
    filesTab: "Your files",
    filesHint: "Choose .ttf or .otf files from your computer. They are read inside this page and are not sent anywhere.",
    filesChoose: "Font files",
    cancel: "Cancel",
    cantRead: "{file} could not be read as a font, so it was not added.",
    taken: "{file}: {family} already has a {weight}, so this one was left out.",
  },
  ja: {
    pitch: "コードで描くフォント用の、オープンソースのエディターです。",
    name: "Moji は、日本語の「文字」のことです。",
    nameLink: "名前の由来",
    foot: "Moji Editor は、無料のオープンソースです。",
    pageDemo: "エディター",
    pageFull: "全画面で開く",
    pageDocs: "ドキュメント",
    pageAsanova: "Asanova",
    tryIt: "エディターを試す",
    here: "これはエディターそのもので、Asanova フォントを開いています。インストールはいりません。",
    full: "全画面で開く",
    phone: "エディターには広い画面が必要です。使うときは、パソコンでこのページを開いてください。",
    frame: "Asanova フォントを開いた Moji Editor",
    picture: "Asanova の文字を開いた Moji Editor。マス目の上に中心線と点があり、左にフォントの文字が並んでいます",
    letters: "文字一覧",
    lettersLede: "Asanova フォントのすべての文字です。クリックすると、その文字がエディターで開きます。",
    lettersPhone: "Asanova フォントのすべての文字です。パソコンでは、クリックするとエディターで開きます。",
    what: "できること",
    whatLede:
      "中心線に太さをつけて描く、コードで作るフォント向けです。線を直すと、太さをつけた形が標準と太字でその場に表示されます。それ以外の TTF や OTF は、輪郭として開きます。",
    whatEdit: "点、ハンドル、線を動かし、線の太さや左右の余白を変えられます。スナップ、ルーラー、ガイド、元に戻す機能があります。",
    whatCompare:
      "目で見比べられます。ほかの文字を後ろや横に薄く表示したり、固定した見本、もう一方の太さ、いちばん幅の広い文字や狭い文字と比べたりできます。",
    whatVersions: "版に名前を付けて残し、決定版を選べます。好きな二つの版を重ねて見られます。",
    whatSheet: "見比べ用の画像（PNG）を作れます。",
    own: "自分のパソコンで使う",
    ownLede:
      "インストールしたエディターは、パソコンの中のフォントのフォルダーを開き、作業もそこに保存します。Node 24 以降が必要です。次のコマンド一つで、ダウンロードと起動ができます。",
    ownRun: "そのあと http://localhost:9375 を開いて、「Add font」（フォントを追加）を選びます。",
    fonts: "フォントはあなたのもの",
    fontsSite: "このページの「Add font」は、選んだ .ttf や .otf のファイルをブラウザーの中で読み込みます。どこにも送りません。",
    fontsOwn:
      "インストールしたエディターは、自分のパソコンからの接続だけを受け付けます。フォントのフォルダーでは moji-editor/ の中にだけ書き込みます。フォントのプログラムは、自分のフォント一覧で許可した場合にだけ実行します。",
    kept: "作業の保存先",
    keptSite:
      "このページでは、このブラウザーに保存します。「変更をダウンロード」を押すと、エディターがフォントの moji-editor/ フォルダーに書くのと同じファイルを、ZIP にまとめて受け取れます。保存した内容は「最初からやり直す」で消せます。",
    keptOwn:
      "インストールした場合は、フォントのリポジトリの中の moji-editor フォルダーに保存するので、フォントと一緒にコミットできます。エディターはフォントをビルドしません。変更を元データに反映するのは、ご自身か、フォントのビルドです。",
    more: "ガイドとリンク",
    guideStart: "はじめに",
    guideUse: "エディターの使い方",
    guideFiles: "フォントとファイル",
    asanova: "このページのフォント Asanova",
    home: "Moji Editor について",
    nothingSent: "何もアップロードしません。変更した内容と追加したフォントは、このブラウザーに残ります。",
    download: "変更をダウンロード",
    again: "最初からやり直す",
    nothing: "ダウンロードするものはまだありません。まず文字を変更してください。",
    againAsk: "このブラウザーにある変更と、追加したフォントをすべて消しますか。残したいものは、先にダウンロードしてください。",
    againYes: "すべて消す",
    filesTab: "自分のファイル",
    filesHint: "パソコンの中の .ttf や .otf のファイルを選んでください。このページの中で読み込み、どこにも送りません。",
    filesChoose: "フォントファイル",
    cancel: "やめる",
    cantRead: "{file} はフォントとして読み込めなかったので、追加していません。",
    taken: "{file}：{family} にはすでに {weight} があるので、追加していません。",
  },
};

/** The page's title and description. */
export const PAGES = {
  index: {
    en: {
      name: "Moji Editor",
      what: "A glyph editor for fonts drawn from code",
      description:
        "Moji Editor is a free, open-source glyph editor for fonts drawn from code. Try it in your browser with the Asanova font, or run it on your own computer.",
    },
    ja: {
      name: "Moji Editor",
      what: "コードで描くフォントの文字エディター",
      description:
        "Moji Editor は、コードで描くフォント向けの、無料でオープンソースの文字エディターです。Asanova フォントを使ってブラウザーで試すことも、自分のパソコンで動かすこともできます。",
    },
  },
};

export const CREDITS = {
  en: "Moji Editor © John Morris, MIT. It reads font files with opentype.js (MIT). The font on this page is Asanova © 2026 The Asanova Project Authors, SIL Open Font License 1.1.",
  ja: "Moji Editor © John Morris、MIT ライセンス。フォントファイルの読み込みには opentype.js（MIT）を使っています。このページのフォントは Asanova © 2026 The Asanova Project Authors、SIL Open Font License 1.1 です。",
};
