"""Generate an optional background locally. Requires FAL_KEY and Pillow."""
import io, json, os, urllib.request
from pathlib import Path
from PIL import Image
key = os.getenv("FAL_KEY")
if not key:
    raise SystemExit("FAL_KEY が未設定です。生成を中止しました。")
request = urllib.request.Request("https://fal.run/fal-ai/flux/schnell",
    data=json.dumps(dict(prompt="Cozy Japanese living room, mint teal monochrome pastel vector illustration, sunny window, houseplants, soft shapes, gentle contrast, empty center, no animals, no lettering",image_size="square_hd",num_images=1)).encode(),
    headers={"Authorization":"Key "+key,"Content-Type":"application/json"})
with urllib.request.urlopen(request,timeout=120) as response:
    url=json.load(response)["images"][0]["url"]
if not url.startswith("https://"):
    raise ValueError("HTTPS required")
with urllib.request.urlopen(url,timeout=60) as response:
    img=Image.open(io.BytesIO(response.read(16000000))).convert("RGB")
img.save(Path(__file__).resolve().parents[1]/"assets/room.png")
