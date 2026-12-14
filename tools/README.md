## キャラクター素材

- Unreal Editor で Python Editor Script Plugin、Editor Scripting Utilities、Interchange の glTF インポーターを有効にし、Execute Python Script から `import_characters.py` を実行します。/Game/NEKORIS/Characters の各フォルダに GLB を取り込みます。既存のアセットがあるフォルダはスキップします。Three.js のシェーダーやゲームロジックはブラウザ用です。
- fal.ai でシャツ用の織り地を生成する場合は、プロジェクトのルートで `python tools/fal_bg.py --fabric` を実行します。Pillow と環境変数 `FAL_KEY` が必要です。FLUX Schnell を1回呼び出すため、料金がかかる場合があります。出力は `assets/textures/shirt-weave.jpg` です。
