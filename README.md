# ねこハウスチェイス

家の中でネコになってネズミを追いかけ、イヌ・人・障害物から逃げる3Dゲームです。
ビルド不要で、`index.html` を静的サーバーで配信すればブラウザで動きます（three.js は `vendor/` に同梱）。

```sh
python3 -m http.server 8000   # → http://localhost:8000/
```

## あそびかた

| 操作 | PC | スマホ |
| --- | --- | --- |
| 移動 | WASD / 矢印キー | 画面左をドラッグ |
| ジャンプ | Space | ジャンプボタン |
| ダッシュ（スタミナ消費） | Shift | ダッシュボタン長押し |
| 視点 | マウスドラッグ / Q・E | 画面右をドラッグ |

- ネズミを全部つかまえるとステージクリア。ステージが進むとネズミ・イヌ・人が増えて速くなります。
- イヌと人は、壁や家具にさえぎられて見えないネコには気づきません。物かげに隠れてやり過ごせます。
- イヌは見つけると追いかけてきます。テーブルやカウンターなど高い所までは届きません。
- 人は高い所でも手が届きます。ロボット掃除機にぶつかると驚いてしばらく動けません。
- ネズミはベッドやソファの下に逃げ込みます。出てくるまで待ちましょう。

## スマホで遊ぶ

- 横画面で遊びます。スマホを縦に持っているときは画面が90度回って表示されるので、横に持ち替えてください。
- HTTPSで公開したページをブラウザの「ホーム画面に追加」で登録すると、全画面のアプリとして起動でき、一度開けばオフラインでも遊べます。
- 動きが重い端末では解像度を自動で下げます。
- ダッシュボタンを押したまま指をずらすと、走りながら視点を回せます。

## 素材とクレジット

| 対象 | 作品名 / 作者 | ライセンス |
| --- | --- | --- |
| ネコ | [cat Walk](https://sketchfab.com/3d-models/fc6e597a81ce4dc291dcca6a9e6888ba) / Erina eka syaharani | CC BY 4.0 |
| イヌ | [Dog from Lamps](https://sketchfab.com/3d-models/a43ed994cafc43ebae92dad0440c246b) / Flightyfelon | CC BY 4.0 |
| 人 | [Man Woman Walk](https://sketchfab.com/3d-models/bbaa566445074509a32ef5059a9d0bc2) / Iko Nia | CC BY 4.0 |
| 家具・観葉植物・ネズミ、床と壁のテクスチャ、窓の外の全天球写真 | [Poly Haven](https://polyhaven.com/) | CC0 |

ネコ・イヌ・人のモデルは Objaverse データセット経由で取得し、大きさ・質感・動きの区間を調整して使っています。人とイヌはBlenderで形状を再加工し、表情の変形と遠距離用の簡略モデルを追加しています。ネズミはPoly Havenのモデルに毛・ヒゲ・しっぽの動きを加えました。
読み込めなかった素材は、コードで生成した簡易版で表示されます。

## 構成

- `src/world.js` — 家（壁・家具）、当たり判定、経路探索
- `src/actors.js` — ネコ・イヌ・ネズミ・人のモデルとアニメーション
- `src/main.js` — 操作、AI、ルール、HUD

## タイトル素材の更新

リポジトリのルートから実行します。通常のゲーム起動には以下のツールは不要です。

- Blender 4.3 で `blender -b -P tools/mascot.py` を実行すると、タイトル専用の猫を描画し、透過画像 `assets/mascot.png` を更新します。
- 任意の背景生成には Python と Pillow が必要です。環境変数 `FAL_KEY` をローカルに設定し、`python tools/fal_bg.py` を実行します。fal.ai の FLUX Schnell に固定の英文プロンプトを送信して1枚生成し、`assets/room.png` を置き換えます。利用料が発生する場合があります。キーをリポジトリやブラウザに保存しないでください。
- Unreal Engine 5 では Python Editor Script Plugin と Editor Scripting Utilities を有効にし、エディタの Execute Python Script で `tools/import_ui.py` を指定します。2枚の PNG を /Game/NEKORIS/UI に UI 用テクスチャとして保存します。既存素材はスキップするため、更新時にはエディタの再インポートを使います。UMG では Image の Brush に割り当てます。ゲーム本体は Three.js で動作します。
