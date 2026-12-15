"""Check fal access or generate one of the local NEKORIS textures."""
import argparse
import io
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

MODEL = "fal-ai/flux/schnell"
ASSETS = Path(__file__).resolve().parents[1] / "assets"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Keep the authorization header on the original fal host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fal_request(key, url, payload=None):
    request = urllib.request.Request(url)
    request.add_unredirected_header("Authorization", "Key " + key)
    if payload is not None:
        request.data = json.dumps(payload).encode()
        request.add_header("Content-Type", "application/json")
    try:
        with urllib.request.build_opener(NoRedirect).open(
            request, timeout=120 if payload else 15
        ) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        reason = {
            401: "FAL_KEY の値と有効期限を確認してください。",
            403: "キーの API 権限と対象モデルへのアクセスを確認してください。",
            429: "リクエスト上限に達しました。時間をおいて再試行してください。",
        }.get(error.code, "fal の応答を確認してください。")
        raise SystemExit(f"fal HTTP {error.code}  {reason}") from None
    except (OSError, ValueError):
        raise SystemExit("fal への接続または応答の読み込みに失敗しました。") from None


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Verify API access without generating images")
    mode.add_argument("--fabric", action="store_true", help="Generate a shirt weave")
    args = parser.parse_args()
    key = os.getenv("FAL_KEY", "").strip()
    if not key:
        raise SystemExit("この実行環境に FAL_KEY が設定されていません。")
    if any(c.isspace() for c in key):
        raise SystemExit("FAL_KEY にはキー本体のみを設定してください。")

    if args.check:
        result = fal_request(key, f"https://api.fal.ai/v1/models/pricing?endpoint_id={MODEL}")
        if not any(row.get("endpoint_id") == MODEL for row in result.get("prices", [])):
            raise SystemExit("認証に成功しましたが、対象モデルの料金を確認できませんでした。")
        print(f"fal 認証成功  {MODEL} の料金情報を取得しました。画像生成は実行していません。")
        return

    from PIL import Image

    if args.fabric:
        prompt = (
            "Photorealistic seamless tileable woven ivory linen fabric albedo texture, "
            "macro flat scan, even diffuse light, subtle fine threads, uniform weave "
            "filling the frame, no folds, no shadows, no text"
        )
    else:
        prompt = (
            "Cozy Japanese living room, mint teal monochrome pastel vector illustration, "
            "sunny window, houseplants, soft shapes, gentle contrast, empty center, "
            "no animals, no lettering"
        )
    result = fal_request(key, f"https://fal.run/{MODEL}", {
        "prompt": prompt, "image_size": "square_hd", "num_images": 1,
    })
    url = result["images"][0]["url"]
    if not url.startswith("https://"):
        raise ValueError("HTTPS required")
    with urllib.request.urlopen(url, timeout=60) as response:
        img = Image.open(io.BytesIO(response.read(16_000_000))).convert("RGB")
    if args.fabric:
        img.resize((512, 512)).save(ASSETS / "textures" / "shirt-weave.jpg", quality=90)
    else:
        img.save(ASSETS / "room.png")


if __name__ == "__main__":
    main()
