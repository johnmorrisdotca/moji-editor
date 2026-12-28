---
title: はじめに
section: tutorial
order: 1
description: まずブラウザーで試し、そのあと自分のパソコンで動かします。
---

## ブラウザーで試す

[公開サイト](https://johnmorrisdotca.github.io/moji-editor/?lang=ja)では、[Asanova](https://github.com/johnmorrisdotca/asanova) フォントを開いたエディターを、インストールせずに使えます。左の一覧から文字を選び、マス目の上の点をドラッグします。

変更した内容は自分のブラウザーに保存され、再読み込みしても残ります。何もアップロードしません。エディター本体の表示は英語なので、そのボタンの名前は英語のまま「」で示します。公開サイトで追加したボタンは、日本語で表示されます。

- 「変更をダウンロード」を押すと、インストールしたエディターがフォントの `moji-editor/` フォルダーに書くのと同じファイルを、ZIP で受け取れます。
- 「最初からやり直す」は、確認のあと、変更した内容と追加したフォントを消します。
- 「Add font…」（フォントを追加）では、選んだ `.ttf` や `.otf` のファイルをページの中で読み込み、輪郭として開きます。

エディターには広い画面が必要です。

## 自分のパソコンで動かす

[Node](https://nodejs.org/) 24 以降が必要です。次のコマンド一つで、エディターのダウンロードと起動ができます。

```sh
npx @johnmorrisdotca/moji-editor
```

`http://localhost:9375` を開いて「Add font」を選び、フォントのリポジトリがあるフォルダーを指定します。インストールしたエディターは、作業をそのリポジトリに保存します。

インストールしておく場合は、`npm install -g @johnmorrisdotca/moji-editor` を実行し、`moji-editor` で起動します。ほかにできることは `moji-editor --help` で表示されます（英語）。

## 次に読むもの

画面の部分ごとの説明は[エディターの使い方](using-the-editor.md)、作業の保存先は[フォントとファイル](fonts-and-files.md)にあります。
