"""Generate an optional background locally. Requires FAL_KEY and Pillow."""
import argparse, io, json, os, urllib.request
from pathlib import Path
from PIL import Image
parser = argparse.ArgumentParser()
parser.add_argument("--fabric", action="store_true", help="Generate a shirt weave for the characters")
args = parser.parse_args()
prompt = "Cozy Japanese living room, mint teal monochrome pastel vector illustration, sunny window, houseplants, soft shapes, gentle contrast, empty center, no animals, no lettering"
if args.fabric:
    prompt = "Photorealistic seamless tileable woven ivory linen fabric albedo texture, macro flat scan, even diffuse light, subtle fine threads, uniform weave filling the frame, no folds, no shadows, no text"
key = os.getenv("FAL_KEY")
if not key:
    raise SystemExit("FAL_KEY が未設定です。生成を中止しました。")
request = urllib.request.Request("https://fal.run/fal-ai/flux/schnell",
    data=json.dumps(dict(prompt=prompt,image_size="square_hd",num_images=1)).encode(),
    headers={"Authorization":"Key "+key,"Content-Type":"application/json"})
with urllib.request.urlopen(request,timeout=120) as response:
    url=json.load(response)["images"][0]["url"]
if not url.startswith("https://"):
    raise ValueError("HTTPS required")
with urllib.request.urlopen(url,timeout=60) as response:
    img=Image.open(io.BytesIO(response.read(16000000))).convert("RGB")
assets = Path(__file__).resolve().parents[1] / "assets"
if args.fabric:
    output = assets / "textures" / "shirt-weave.jpg"
    img.resize((512, 512)).save(output, quality=90)
    print("Generated", output)
else:
    img.save(assets / "room.png")
