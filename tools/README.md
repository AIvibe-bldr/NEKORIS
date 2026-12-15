## fal の接続確認

[fal のキー管理](https://fal.ai/dashboard/keys)で API 権限のキーを作成し、実行環境のシークレットに `FAL_KEY` として設定します。値はキー本体のみです。接続先を制限する場合は `api.fal.ai`（認証確認）と `fal.run`（画像生成）を許可します。

リポジトリのルートで `python tools/fal_bg.py --check` を実行すると、FLUX Schnell の料金情報を取得して認証を確認します。画像の生成やファイルの変更は行いません。引数なしの実行は画像生成を開始するため、接続確認には必ず `--check` を付けてください。

## キャラクター素材

- Unreal Editor で Python Editor Script Plugin、Editor Scripting Utilities、Interchange の glTF インポーターを有効にし、Execute Python Script から `import_characters.py` を実行します。/Game/NEKORIS/Characters の各フォルダに GLB を取り込みます。既存のアセットがあるフォルダはスキップします。Three.js のシェーダーやゲームロジックはブラウザ用です。
- fal.ai でシャツ用の織り地を生成する場合は、プロジェクトのルートで `python tools/fal_bg.py --fabric` を実行します。Pillow と環境変数 `FAL_KEY` が必要です。FLUX Schnell を1回呼び出すため、料金がかかる場合があります。出力は `assets/textures/shirt-weave.jpg` です。

## Tripo でスマホ向けのモデルを準備する

開発環境のシークレットに `TRIPO_API_KEY` を登録し、`openapi.tripo3d.ai` に限定します。キーをゲームやリポジトリに書き込まないでください。Python 3 の標準ライブラリで実行できます。

1. `python3 tools/tripo_assets.py check` は残高照会で認証だけ確認します。金額とキーは表示しません。
2. **生成にはクレジットを消費します。** 承認後に `python3 tools/tripo_assets.py create cat --spend-credits` または `python3 tools/tripo_assets.py create mouse --spend-credits` で1件送信します。応答が途切れた場合は、二重発注を避けるため先にTripoの履歴を確認します。
3. `python3 tools/tripo_assets.py fetch TASK_ID` で完了したGLBを `staging/` に取得します。取得先のCDNにはキーを送信しません。ネットワーク制限がある場合はCDNへの通信許可も必要です。
4. Blender で輪郭、足の接地、UV、テクスチャ解像度を確認してください。ネコは既存の歩行リグへのウェイト転送、ネズミは鼻を +Z に向けた寸法・変形範囲の調整が必要です。確認前のモデルは自動公開されません。
