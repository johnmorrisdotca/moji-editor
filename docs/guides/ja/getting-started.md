---
title: はじめに
section: tutorial
order: 1
description: まずブラウザーで試し、そのあと自分のパソコンで動かします。
---

## ブラウザーで試す

[公開サイト](https://johnmorrisdotca.github.io/moji-editor/)では、[Asanova](https://github.com/johnmorrisdotca/asanova) フォントを開いたエディターを、インストールせずに使えます。左の一覧から文字を選び、マス目の上の点をドラッグします。

変更した内容は自分のブラウザーに保存され、再読み込みしても残ります。何もアップロードしません。画面の表示は英語なので、ボタンの名前は英語のまま「」で示します。

- 「Download my changes」（変更をダウンロード）を押すと、インストールしたエディターがフォントの `moji-editor/` フォルダーに書くのと同じファイルを、ZIP で受け取れます。
- 「Start again」（最初からやり直す）は、確認のあと、変更した内容と追加したフォントを消します。
- 「Add font…」（フォントを追加）では、選んだ `.ttf` や `.otf` のファイルを読み込みます。ファイルはページの中で読み、輪郭として開きます。

エディターには広い画面が必要です。

## 自分のパソコンで動かす

[Node](https://nodejs.org/) 24 以降と [pnpm](https://pnpm.io/) が必要です。

```sh
git clone https://github.com/johnmorrisdotca/moji-editor.git
cd moji-editor && pnpm install
pnpm start
```

`http://localhost:9375` を開いて「Add font」を選び、フォントのリポジトリがあるフォルダーを指定します。インストールしたエディターは、作業をそのリポジトリに保存します。

## 次に読むもの

画面の部分ごとの説明は[エディターの使い方](using-the-editor.md)、作業の保存先は[フォントとファイル](fonts-and-files.md)にあります。
