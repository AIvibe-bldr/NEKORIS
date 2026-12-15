# NEKORIS スマホ版

[今すぐ遊ぶ](https://aivibe-bldr.github.io/NEKORIS/play/)

![横画面で左に移動スティック、右にジャンプ・ダッシュを配置したゲーム画面](../docs/mobile-play.png)

スマホを横に持って、左親指で移動し、右親指でダッシュやジャンプを操作します。ダッシュの外周がスタミナです。左上の一時停止ボタンから画質を変更できます。

## アプリ用プロジェクトを作る

Node.js 22 以降で、開発ブランチのルートから以下を実行します。Capacitor 8 がゲーム本体と素材をアプリに同梱します。Tripo の認証情報や生成ツールは含めません。

```sh
cd mobile
npm ci
npm run sync
```

- iPhone は Mac の Xcode で `npx cap open ios` を実行し、Signing & Capabilities で署名チームを設定します。横向きは左右どちらも使えます。
- Android は Android Studio と Android SDK を準備し、`npx cap open android` で開きます。横持ちの左右に合わせて回転します。
- ゲームを更新したら再度 `npm run sync` を実行します。片方だけを準備するときは `npm run sync -- ios` または `npm run sync -- android` も使えます。同期処理は生成先のアイコン、起動画面、iPhone の向き設定を書き直します。
- アプリ識別子 `io.github.aivibebldr.nekoris` は開発用です。ストア配信前に登録、署名、実機での操作・発熱・メモリの確認が必要です。

ブラウザ経由での動作確認と、端末用のプロジェクト生成は別々に行います。アプリの審査・配信と署名済みのインストールファイルはこのリポジトリに含みません。
