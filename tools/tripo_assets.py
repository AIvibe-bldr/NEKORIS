"""Tripo v3 asset preparation for NEKORIS. Run on a developer machine only."""
import argparse
import json
import os
from pathlib import Path
import re
import struct
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

API = "https://openapi.tripo3d.ai/v3"
ANIMALS = {
    "cat": (14000, "Lean adult ginger mackerel tabby cat. White socks, chin and bib, amber eyes, "
             "subtle stripes, warm orange short fur, distinct paw pads, long lifted striped tail."),
    "mouse": (6000, "Field mouse. Grey brown short fur, pale belly, expressive black glossy eyes, "
               "round warm pink inner ears, tiny separated paws and a tapered gently curved tail."),
}
POSE = (" One realistic full body quadruped in a neutral standing pose for rigging. "
        "Feet apart, legs separated, head forward, tail clear of body. "
        "Bake fine fur detail into PBR textures. Clean mobile game topology. No floor, scenery or props.")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(req, limit):
    with build_opener(NoRedirect()).open(req, timeout=60) as response:
        body = response.read(limit + 1)
    if len(body) > limit:
        raise SystemExit("応答サイズが上限を超えています。")
    return body


def api(path, payload=None):
    key = os.getenv("TRIPO_API_KEY", "").strip()
    if not key:
        raise SystemExit("この環境に TRIPO_API_KEY がありません。")
    data = json.dumps(payload).encode() if payload else None
    req = Request(API + path, data=data, headers={"Content-Type": "application/json"})
    req.add_unredirected_header("Authorization", "Bearer " + key)
    result = json.loads(request(req, 2_000_000))
    if result.get("code", 0) != 0 or result.get("status") == "error":
        raise SystemExit("Tripo がリクエストを拒否しました。認証、権限、残高を確認してください。")
    return result.get("data", result)


def task_id(value):
    if not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", value):
        raise SystemExit("タスクIDが不正です。")
    return value


def validate_glb(blob):
    magic, version, length, size, tag = struct.unpack_from("<4sIII4s", blob)
    if (magic, version, length, tag) != (b"glTF", 2, len(blob), b"JSON"):
        raise ValueError()
    doc = json.loads(blob[20:20+size])
    n, kind = struct.unpack_from("<I4s", blob, 20+size)
    if kind != b"BIN\0" or n + size + 28 != length or not doc["meshes"]:
        raise ValueError()
    if any("uri" in ref for ref in doc["buffers"] + doc.get("images", [])):
        raise ValueError()


def fetch(tid):
    task = api("/tasks/" + task_id(tid))
    if task["status"] in ("queued", "running"):
        print("生成中です。しばらくしてから同じ fetch を実行してください。")
        return
    if task["status"] != "success":
        raise SystemExit("タスクが成功していません。Tripo で状態を確認してください。")
    out = task["output"]
    url = out.get("model_url") or out.get("pbr_model_url") or out.get("model")
    if not url or urlsplit(url).scheme != "https":
        raise ValueError()
    # The signed CDN link is a separate request with no API credentials.
    blob = request(Request(url), 100_000_000)
    validate_glb(blob)
    folder = Path(__file__).resolve().parents[1] / "staging"
    folder.mkdir(exist_ok=True)
    dst = folder / (tid + ".glb")
    with dst.open("xb") as f:
        f.write(blob)
    print("保存しました", dst.name, "Blender で骨格と寸法を確認してください。")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action")
    actions.add_parser("check", help="認証のみ確認。生成なし")
    create = actions.add_parser("create", help="クレジットを使って1体生成")
    create.add_argument("animal", choices=ANIMALS)
    create.add_argument("--spend-credits", action="store_true", required=True)
    actions.add_parser("fetch").add_argument("task_id")
    args = parser.parse_args()
    if args.action == "create":
        limit, animal = ANIMALS[args.animal]
        result = api("/generation/text-to-model", {
            "model": "v3.1-20260211", "prompt": animal + POSE,
            "face_limit": limit, "texture_quality": "detailed", "pbr": True, "texture": True,
        })
        print("タスクID", task_id(result["task_id"]))
    elif args.action == "fetch":
        fetch(args.task_id)
    else:
        if "balance" not in api("/account/balance"):
            raise ValueError()
        print("Tripo v3 認証成功。生成は実行していません。")


if __name__ == "__main__":
    try:
        main()
    except HTTPError as err:
        raise SystemExit(f"HTTP {err.code}。認証、許可ドメインまたはダウンロード期限を確認してください。") from None
    except FileExistsError:
        raise SystemExit("保存済みです。上書きはしません。") from None
    except (OSError, KeyError, ValueError, TypeError, AttributeError, struct.error):
        raise SystemExit("通信、応答形式、GLB または保存先に問題があります。生成の再実行前にタスク履歴を確認してください。") from None
