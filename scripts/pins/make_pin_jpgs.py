"""Create JPEG copies of Web Story covers for Pinterest (src/assets/images/pins/<slug>.jpg)."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
src = root / "src/assets/images/stories"
dst = root / "src/assets/images/pins"
dst.mkdir(parents=True, exist_ok=True)
made = 0
for f in sorted(src.glob("*.webp")):
    out = dst / f"{f.stem}.jpg"
    if out.exists() and out.stat().st_mtime >= f.stat().st_mtime:
        continue
    Image.open(f).convert("RGB").save(out, "JPEG", quality=88, optimize=True, progressive=True)
    made += 1
print(f"pin jpgs created/updated: {made}")
