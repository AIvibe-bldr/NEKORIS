# Catch me if you can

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
| マップの拡大（一時停止） | M または右上のマップをクリック | 右上のマップをタップ |

- ネズミを全部つかまえるとステージクリア。ステージが進むとネズミ・イヌ・人が増えて速くなります。
- イヌと人は、壁や家具にさえぎられて見えないネコには気づきません。物かげに隠れてやり過ごせます。
- イヌは見つけると追いかけてきます。テーブルやカウンターなど高い所までは届きません。
- 人は高い所でも手が届きます。ロボット掃除機にぶつかると驚いてしばらく動けません。
- ネズミはベッドやソファの下に逃げ込みます。出てくるまで待ちましょう。

## 試作版（`/play2/`）

`/play/` の素材を共用し、ルールだけを変えた試作版です。ネズミをくわえて寝床まで運ぶ、気配（？）と目のゲージ、いたずらと物音、人の生活、ギリギリ回避とコンボを入れています。

- `play2/src/routine.js` — 人がどこで何をするか（場所・姿勢・注意の強さ・順番）
- `play2/src/mischief.js` — いたずらできる小物、破片、寝床
- `play2/src/daylight.js` — 焼き込みの自然光（`play2/assets/daylight.bin.gz`。家具や窓を変えたら `python tools/bake-daylight.py play2` で作り直す）
- `play2/src/detail.js` の `furShells` — 猫の毛の厚み。層の数は `actors.js` の `makeCat` で PC 16・スマホ 7
- `play2/src/actors.js` の `sitting` — 立ち止まると座る姿勢。呼吸・瞬きも `makeCat` にある
- `play2/src/rooms.js` — リビング以外の部屋の造作（扉、ラグ、カーテン、水まわり、小物）。見た目だけで、当たり判定は `world.js` のまま
- `play2/src/look.css` — 画面の色と配置。タイトルの写真 `play2/assets/title*.jpg` はゲーム内で撮影したもの
- `play/assets` と `play/vendor` を参照しているので、これらを移動・改名すると `/play2/` も動かなくなります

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
| 試作版（`/play2/`）の食卓と椅子、洗濯機、冷蔵庫、ベッド、洋服ダンス、廊下のコンソール | [fal.ai](https://fal.ai/) の Tripo H3.1 で生成（`tools/fal_assets.py`） | — |
| 試作版（`/play2/`）の人の歩き・座り・待機の動き | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/)（NSF EIA-0196217 の助成で作成）。変換は `tools/mocap` | 研究・商用とも無料で利用可 |
| 家具・観葉植物・ネズミ、床と壁のテクスチャ、窓の外の全天球写真 | [Poly Haven](https://polyhaven.com/) | CC0 |

ネコ・イヌ・人のモデルは Objaverse データセット経由で取得し、大きさ・質感・動きの区間を調整して使っています。
読み込めなかった素材は、コードで生成した簡易版で表示されます。

## 構成

- `src/world.js` — 家（壁・家具）、当たり判定、経路探索
- `src/actors.js` — ネコ・イヌ・ネズミ・人のモデルとアニメーション
- `src/main.js` — 操作、AI、ルール、HUD
