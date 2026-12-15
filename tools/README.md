## fal の接続確認

[fal のキー管理](https://fal.ai/dashboard/keys)で API 権限のキーを作成し、実行環境のシークレットに `FAL_KEY` として設定します。値はキー本体のみです。接続先を制限する場合は `api.fal.ai`（認証確認）と `fal.run`（画像生成）を許可します。

リポジトリのルートで `python tools/fal_bg.py --check` を実行すると、FLUX Schnell の料金情報を取得して認証を確認します。画像の生成やファイルの変更は行いません。引数なしの実行は画像生成を開始するため、接続確認には必ず `--check` を付けてください。

## キャラクター素材

- Unreal Editor で Python Editor Script Plugin、Editor Scripting Utilities、Interchange の glTF インポーターを有効にし、Execute Python Script から `import_characters.py` を実行します。/Game/NEKORIS/Characters の各フォルダに GLB を取り込みます。既存のアセットがあるフォルダはスキップします。Three.js のシェーダーやゲームロジックはブラウザ用です。
- fal.ai でシャツ用の織り地を生成する場合は、プロジェクトのルートで `python tools/fal_bg.py --fabric` を実行します。Pillow と環境変数 `FAL_KEY` が必要です。FLUX Schnell を1回呼び出すため、料金がかかる場合があります。出力は `assets/textures/shirt-weave.jpg` です。
