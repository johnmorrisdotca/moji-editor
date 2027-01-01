---
title: アップグレード
section: upgrading
order: 1
description: エディターを新しい版にする方法です。
---

## 新しい版を取り込む

エディターを止めてから、次のコマンドで最新の版を起動します。

```sh
npx @johnmorrisdotca/moji-editor@latest
```

インストールしてある場合は、`npm install -g @johnmorrisdotca/moji-editor@latest` を実行します。ソースコードから動かしている場合は、そのフォルダーで `git pull` と `pnpm install` を実行します。

フォント一覧と、各フォントの `moji-editor/` フォルダーに保存した作業は、そのまま残ります。変わった点は[変更履歴](../../../CHANGELOG.md)にあります。

## 公開サイト

公開サイトでは、いつも最新のリリース版が使えます。変更した内容はブラウザーの中にしかないので、長く残したいものはダウンロードしておいてください。
