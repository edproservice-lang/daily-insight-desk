"""Create JPEG copies of Web Story covers for Pinterest (src/assets/images/pins/<slug>.jpg).

Default: plain JPG copy (quality 88), as before.
--overlay: put the Web Story title (story.metaTitle, falling back to the cover page title)
           over the cover in large bold white text on a dark gradient band.
           Usage: python scripts/pins/make_pin_jpgs.py --overlay [--force] [--out DIR] [slug ...]
"""
import argparse
import re
from pathlib import Path

import yaml
from PIL import Image, ImageDraw, ImageFont, ImageFilter

root = Path(__file__).resolve().parents[2]
src = root / "src/assets/images/stories"
dst = root / "src/assets/images/pins"
CONTENT = root / "src"

W, H = 720, 960
MARGIN = 56
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/sand-box/google/Montserrat/Montserrat-VariableFont_wght.ttf",
    str(root / "scripts/pins/fonts/Montserrat-VariableFont_wght.ttf"),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]
SITE_LABEL = "dailyinsightdesk.com"


def load_font(size, weight=800):
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            font = ImageFont.truetype(path, size)
            try:
                font.set_variation_by_axes([weight])
            except Exception:
                pass
            return font
    return ImageFont.load_default()


def story_titles():
    """slug -> Web Story title, read from article front matter."""
    titles = {}
    for md in CONTENT.glob("*/*.md"):
        text = md.read_text(encoding="utf8")
        m = re.match(r"^---\n(.*?)\n---", text, re.S)
        if not m:
            continue
        try:
            fm = yaml.safe_load(m.group(1)) or {}
        except Exception:
            continue
        story = fm.get("story") or {}
        slug = story.get("slug")
        if not slug:
            continue
        title = story.get("metaTitle") or fm.get("storyTitle")
        if not title and story.get("pages"):
            title = (story["pages"][0] or {}).get("title")
        if title:
            titles[str(slug)] = str(title).strip()
    return titles


def wrap(draw, text, font, max_width):
    words = text.split()
    lines, cur = [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if draw.textlength(trial, font=font) <= max_width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def fit_title(draw, text, max_width, max_lines=3, start=84, minimum=48):
    size = start
    while size >= minimum:
        font = load_font(size)
        lines = wrap(draw, text, font, max_width)
        if len(lines) <= max_lines and all(draw.textlength(l, font=font) <= max_width for l in lines):
            return font, lines
        size -= 2
    font = load_font(minimum)
    return font, wrap(draw, text, font, max_width)


def band_detail(img, top, bottom):
    """Edge energy of a horizontal band; lower means calmer background."""
    crop = img.convert("L").crop((0, max(0, top), W, min(H, bottom)))
    edges = crop.filter(ImageFilter.FIND_EDGES)
    px = list(edges.tobytes())
    return sum(px) / max(1, len(px))


def overlay_title(img, title, position="auto"):
    img = img.convert("RGB")
    if img.size != (W, H):
        img = img.resize((W, H), Image.LANCZOS)
    draw = ImageDraw.Draw(img)
    font, lines = fit_title(draw, title, W - 2 * MARGIN)
    line_h = int(font.size * 1.14)
    block_h = line_h * len(lines)

    if position == "auto":
        top_score = band_detail(img, 0, 360)
        bottom_score = band_detail(img, 600, 960)
        # Prefer the top unless the bottom third is clearly calmer.
        position = "bottom" if bottom_score < top_score * 0.75 else "top"

    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    if position == "top":
        text_top = 64
        band_end = text_top + block_h + 150
        for y in range(0, band_end):
            t = y / band_end
            alpha = int(185 * (1 - t) ** 1.3 + 25 * (1 - t))
            od.line([(0, y), (W, y)], fill=(0, 0, 0, min(215, alpha)))
    else:
        text_bottom = H - 110
        text_top = text_bottom - block_h
        band_start = text_top - 150
        for y in range(band_start, H):
            t = (y - band_start) / (H - band_start)
            alpha = int(200 * t ** 1.2 + 20 * t)
            od.line([(0, y), (W, y)], fill=(0, 0, 0, min(220, alpha)))
    img = Image.alpha_composite(img.convert("RGBA"), overlay)
    draw = ImageDraw.Draw(img)

    y = text_top
    for line in lines:
        w = draw.textlength(line, font=font)
        x = (W - w) / 2
        draw.text((x + 2, y + 3), line, font=font, fill=(0, 0, 0, 120))
        draw.text((x, y), line, font=font, fill=(255, 255, 255, 255))
        y += line_h

    small = load_font(26, weight=600)
    label_w = draw.textlength(SITE_LABEL, font=small)
    ly = H - 58
    # soft shadow so the label reads on light floors too
    draw.text(((W - label_w) / 2 + 1, ly + 2), SITE_LABEL, font=small, fill=(0, 0, 0, 140))
    draw.text(((W - label_w) / 2, ly), SITE_LABEL, font=small, fill=(255, 255, 255, 235))
    return img.convert("RGB"), position


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--overlay", action="store_true", help="overlay the Web Story title")
    ap.add_argument("--force", action="store_true", help="regenerate even if the JPG is newer")
    ap.add_argument("--out", help="output directory (default: src/assets/images/pins)")
    ap.add_argument("--position", choices=["auto", "top", "bottom"], default="top",
                        help="top (default) keeps the lower part of the photo, where products usually sit, clear")
    ap.add_argument("slugs", nargs="*", help="only these story slugs")
    args = ap.parse_args()

    out_dir = Path(args.out) if args.out else dst
    out_dir.mkdir(parents=True, exist_ok=True)
    titles = story_titles() if args.overlay else {}
    made = 0
    for f in sorted(src.glob("*.webp")):
        if args.slugs and f.stem not in args.slugs:
            continue
        out = out_dir / f"{f.stem}.jpg"
        if not args.force and not args.out and out.exists() and out.stat().st_mtime >= f.stat().st_mtime:
            continue
        img = Image.open(f).convert("RGB")
        if args.overlay:
            title = titles.get(f.stem)
            if not title:
                print(f"no story title for {f.stem}; plain copy")
            else:
                img, pos = overlay_title(img, title, args.position)
                print(f"{f.stem}: '{title}' ({pos})")
            img.save(out, "JPEG", quality=85, optimize=True, progressive=True)
        else:
            img.save(out, "JPEG", quality=88, optimize=True, progressive=True)
        made += 1
    print(f"pin jpgs created/updated: {made}")


if __name__ == "__main__":
    main()
