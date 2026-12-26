"""fal.ai の Tripo H3.1 で家具を1点ずつ生成し、staging/ に保存する。開発用。

  python3 tools/fal_assets.py show chair                     送る内容の確認（通信なし）
  python3 tools/fal_assets.py create chair --spend-credits   生成を依頼（1点 0.30 ドル）
  python3 tools/fal_assets.py fetch chair                    できていれば保存
"""
import argparse
import json
import os
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from tripo_assets import validate_glb

MODEL = "tripo3d/h3.1/text-to-3d"
STAGING = Path(__file__).resolve().parents[1] / "staging"
STYLE = (" Realistic product scan look, photographic PBR materials, crisp seams and edges, real world proportions. "
         "Single centred object, upright, neutral even lighting baked out. No floor, no background, no people, no text, no logo.")
ITEMS = {
    # リビング（生成りのソファ、深緑の椅子、くるみ材、真ちゅう）に合わせる
    "chair": (12000, "Mid-century dining chair. Solid warm walnut frame with four slim round tapered legs, gently curved "
                     "low walnut backrest, thin padded seat upholstered in oatmeal cream woven linen with a fine piped seam."),
    "washer": (12000, "Modern front-loading household washing machine, 60 cm wide and 85 cm tall. Matte white enamel cabinet with softly "
                      "rounded edges, large round door with brushed steel ring and dark tinted convex glass, small detergent "
                      "drawer at top left, one brushed steel dial, small blank black display, thin plinth at the bottom."),
    "fridge": (10000, "Modern two-door household refrigerator, 90 cm wide, 78 cm deep, 185 cm tall. Bottom freezer drawer below a tall "
                      "upper door. Warm off-white satin enamel with softly rounded edges, slim vertical brushed brass handles, "
                      "fine dark door gaps, short dark plinth. Flat closed doors, plain blank front."),
    "bed": (14000, "Mid-century double bed, 230 cm long, 176 cm wide, headboard 105 cm tall. Solid warm walnut frame on six slim "
                   "tapered legs with an open 20 cm gap under the frame. Low curved walnut headboard, thick mattress, two plump "
                   "cream linen pillows, softly rumpled oatmeal linen duvet, folded rust orange knitted throw across the foot."),
    "wardrobe": (9000, "Mid-century three-door wardrobe, 200 cm wide, 58 cm deep, 205 cm tall. Warm walnut veneer carcass, three tall "
                       "flat closed doors in light natural oak with fine visible grain, small round brass knobs, thin dark gaps "
                       "between the doors, short tapered walnut legs."),
    "table": (8000, "Mid-century rectangular dining table, 220 cm long, 90 cm wide, 75 cm tall. Solid warm walnut top with softly "
                    "rounded edges and clear natural grain, slim apron, four round tapered legs set at the corners, completely "
                    "open underneath with no stretcher. Clean empty table top."),
    "console": (9000, "Mid-century hallway console table, 150 cm wide, 50 cm deep, 86 cm tall. Warm walnut top and frame, two shallow "
                      "drawers in light natural oak with small round brass knobs, four slim round tapered legs, open underneath. "
                      "Clean empty top."),
}


def call(url, payload=None):
    if urlsplit(url).scheme != "https" or urlsplit(url).hostname != "queue.fal.run":
        raise SystemExit("想定外の接続先です。")
    headers = {"Content-Type": "application/json"}
    if os.getenv("FAL_KEY"):                    # 無ければ、実行環境のプロキシが鍵を付ける
        headers["Authorization"] = "Key " + os.environ["FAL_KEY"].strip()
    data = json.dumps(payload).encode() if payload else None
    with urlopen(Request(url, data=data, headers=headers), timeout=60) as response:
        return json.loads(response.read(2_000_000))


def body(name):
    faces, prompt = ITEMS[name]
    return {"prompt": prompt + STYLE, "face_limit": faces, "texture": True, "pbr": True, "texture_quality": "detailed"}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("action", choices=["show", "create", "fetch"])
    parser.add_argument("item", choices=ITEMS)
    parser.add_argument("--spend-credits", action="store_true")
    args = parser.parse_args()
    ticket = STAGING / f"{args.item}.json"
    if args.action == "show":
        print(json.dumps(body(args.item), indent=2, ensure_ascii=False))
    elif args.action == "create":
        if not args.spend_credits:
            raise SystemExit("料金がかかります。--spend-credits を付けて実行してください。")
        if ticket.exists():
            raise SystemExit("依頼済みです。作り直すときは staging の控えを移してください。")
        job = call(f"https://queue.fal.run/{MODEL}", body(args.item))
        STAGING.mkdir(exist_ok=True)
        ticket.write_text(json.dumps({k: job[k] for k in ("request_id", "status_url", "response_url")}, indent=2))
        print("依頼しました", job["request_id"])
    else:
        job = json.loads(ticket.read_text())
        state = call(job["status_url"])
        if state["status"] != "COMPLETED":
            print(state["status"])
            return
        if state.get("error"):
            raise SystemExit(f"生成に失敗しました: {state.get('error_type')} {state['error']}")
        result = call(job["response_url"])
        model = result.get("pbr_model") or result.get("model_mesh") or (result.get("model_urls") or {}).get("glb")
        host = urlsplit(model["url"]).hostname or ""
        if not host.endswith(".fal.media"):
            raise SystemExit("想定外の保存先です。")
        with urlopen(model["url"], timeout=120) as response:   # 公開リンクなので鍵は送らない
            blob = response.read(100_000_000)
        validate_glb(blob)
        (STAGING / f"{args.item}.glb").write_bytes(blob)
        print("保存しました", args.item, len(blob))


if __name__ == "__main__":
    try:
        main()
    except HTTPError as err:
        raise SystemExit(f"HTTP {err.code} {err.read(400).decode(errors='replace')}") from None
