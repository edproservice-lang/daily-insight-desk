#!/usr/bin/env python3
"""Build affiliate banners for Daily Insight Desk.

Prefer official producer creatives when we already have them. Otherwise compose
three layouts from the seller product photo plus benefits-only copy (no medical
claims, no invented numbers, no testimonials).
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "src" / "assets" / "images" / "banners"
PRODUCTS = ROOT / "src" / "assets" / "images" / "products"
LANDERS = Path("/workspace/dailyinsightdesk/story-fill/candidates/landers")
BANNERS_JS = ROOT / "src" / "_data" / "banners.js"
PREVIEW = Path("/tmp/banner-composed")

MOSS = (30, 59, 49, 255)
MOSS_MID = (44, 83, 70, 255)
PAPER = (243, 238, 230, 255)
PAPER_DEEP = (232, 224, 210, 255)
CARD = (251, 248, 242, 255)
INK = (34, 28, 22, 255)
BRASS = (109, 76, 40, 255)
CREAM = (247, 243, 234, 255)

FONT_DIR = Path("/usr/share/fonts/truetype/sand-box")
SERIF = {
    400: FONT_DIR / "custom/Source Serif Pro/SourceSerifPro-Regular.ttf",
    600: FONT_DIR / "custom/Source Serif Pro/SourceSerifPro-Semibold.ttf",
    700: FONT_DIR / "custom/Source Serif Pro/SourceSerifPro-Bold.ttf",
    900: FONT_DIR / "custom/Source Serif Pro/SourceSerifPro-Black.ttf",
}
INTER = FONT_DIR / "google/Inter/Inter-VariableFont_opsz,wght.ttf"

# Official lander creatives already downloaded from the producers' pages.
OFFICIAL = {
    "jetterix": {
        "intro": (
            "jetterix-1-powerful",
            "Official Jetterix creative: the hose nozzle spraying a concrete walkway, with the headline Powerful Nozzle",
        ),
        "mid": (
            "jetterix-7-hose",
            "Official Jetterix before-and-after photos of a paver patio, labeled Before and After",
        ),
        "end": (
            "jetterix-03-clean",
            "Official Jetterix photo of the nozzle rinsing a paver patio from a garden hose",
        ),
    },
    "katusharp": {
        "intro": (
            "katusharp-features",
            "Official KatuSharp creative of two chef knives with the AngleLock base set at 15 degrees for a finer edge and 20 degrees for a stronger edge",
        ),
        "mid": (
            "katusharp-material",
            "Official KatuSharp creative of the wood-wrapped rolling disc, with the headline 2-Step Sharpening System",
        ),
        "end": (
            "katusharp-zero",
            "Official KatuSharp photo of a home cook rolling the sharpener along a kitchen knife on the magnetic angle base",
        ),
    },
    "rowelle": {
        "intro": (
            "rowelle-portable",
            "Official Rowelle creative: packing the handheld steamer in a suitcase, with the headline Portable & Ready to Go",
        ),
        "mid": (
            "rowelle-modes",
            "Official Rowelle creative showing dry-press and steam modes, with the headline Twist & Switch Modes",
        ),
        "end": (
            "rowelle-collars",
            "Official Rowelle photos of the steamer and dry iron used on a collar, a cuff, silk, and linen",
        ),
    },
}

# Existing Katori banners already on the site (chef / lander / rinse).
KATORI = {
    "chef": {
        "src": "/assets/images/banners/katori-chef.webp",
        "width": 1000,
        "height": 1000,
        "alt": "Katori founder Kaito Mason beside the titanium cutting board, with the quote A Chef's Tool for Every Kitchen",
    },
    "lander": {
        "src": "/assets/images/banners/katori-lander-hero.webp",
        "width": 1456,
        "height": 732,
        "alt": "Katori offer: 100% Pure Titanium Cutting Board, No More Microplastics, Bacteria Or Dull Knives, with a link to the current seller offer",
    },
    "rinse": {
        "src": "/assets/images/banners/katori-rinse.webp",
        "width": 1456,
        "height": 640,
        "alt": "Hands rinsing a Katori titanium cutting board at the sink and loading it in a dishwasher, with the message that it rinses clean after garlic and onion",
    },
}

# Benefits-only headlines taken from products.js. No medical claims, no invented numbers.
COPY = {
    "windobotz": {
        "short": "Windobotz",
        "image": "windobotz.webp",
        "intro": ("Clean indoor windows without a ladder", "A window-cleaning robot with suction, spray, wiping pads, and a remote."),
        "mid": ("Suction, spray, and wiping pads", "Designed for repeated light cleaning on smooth indoor glass."),
        "end": ("A robot for large indoor panes", "You control the run with the included remote."),
    },
    "aircooler": {
        "short": "HomePro AirCooler",
        "image": "homepro-aircooler.webp",
        "intro": ("A portable evaporative cooler", "It blows a humidified breeze and needs no installation."),
        "mid": ("Plug in and set the fan", "Compact enough for a desk or bedside, with no window bracket."),
        "end": ("A cooler you can move", "An adjustable fan switch and no install."),
    },
    "nuroclean": {
        "short": "NuroClean",
        "image": "nuroclean.webp",
        "intro": ("Cleaning tablets and a reusable bottle", "Dissolve one tablet in water, then spray and wipe."),
        "mid": ("Fill, drop a tablet, spray", "One reusable bottle can replace a cluster of ordinary sprays."),
        "end": ("A smaller cabinet of cleaners", "The offer includes tablets plus a reusable spray bottle."),
    },
    "cloedar": {
        "short": "Cloedar Holkeem",
        "image": "cloedar-holkeem.webp",
        "intro": ("A rolling knife sharpener", "A magnetic angle base holds the knife while you roll the disc."),
        "mid": ("Restore, then refine the edge", "A 400-grit disc restores the edge; a 10,000-grit disc polishes it."),
        "end": ("Sharpen without a whetstone", "Manual, with no electricity, cords, or batteries."),
    },
    "repelnest": {
        "short": "RepelNest",
        "image": "repelnest.webp",
        "intro": ("Poison-free rodent pouches", "A pouch-based deterrent for garages, attics, basements, and storage."),
        "mid": ("Place the pouches, skip the traps", "Ten pouches you set out according to the label."),
        "end": ("For homes, sheds, and RVs", "Intended for the home, garage, attic, warehouse, trucks, and RVs."),
    },
    "ionclear": {
        "short": "IonClear Spray",
        "image": "ionclear-spray.webp",
        "intro": ("A reusable electric spray bottle", "Designed to turn tap water and table salt into a fresh solution."),
        "mid": ("Fill, add salt, press start", "A fresh batch is ready in about eight minutes."),
        "end": ("Reuse the same bottle", "A trigger nozzle and a 300 ml reservoir for later batches."),
    },
    "fuugu": {
        "short": "Fuugu Power Foamer",
        "image": "fuugu.webp",
        "intro": ("A pre-dosed toilet-bowl foamer", "Tear one bag, pour it in, and let the foam climb the sides."),
        "mid": ("Foam that packs under the rim", "Designed for hard-water rings, limescale, and rust stains."),
        "end": ("Pour, wait, and flush", "Free of chlorine bleach, ammonia, and quats."),
    },
    "matsato": {
        "short": "Matsato Osuren",
        "image": "matsato.webp",
        "intro": ("A chef’s knife with a finger hole", "A stainless santoku-style blade with a wood handle."),
        "mid": ("A hole in the blade for control", "The index-finger opening is designed to steady the cut."),
        "end": ("Everyday kitchen prep", "A stainless-steel chef’s knife with a pakka and acacia handle."),
    },
    "lidvio": {
        "short": "Lidvio",
        "image": "lidvio.webp",
        "intro": ("A compact toilet-lid unit", "It mounts under the lid with a double-sided adhesive base."),
        "mid": ("Starts when the lid closes", "A tilt sensor starts the lamp and aroma mist, then shuts off."),
        "end": ("A short automatic cycle", "Designed to run about 90 seconds after the lid shuts."),
    },
    "pestpulse": {
        "short": "PestPulse",
        "image": "pestpulse.webp",
        "intro": ("A plug-in ultrasonic repellent", "Designed to emit sound pulses, with no sprays or bait."),
        "mid": ("Plug it in and leave it", "A compact indoor unit with a front button and indicator light."),
        "end": ("No sprays and no bait", "Designed so the frequency adjusts automatically over time."),
    },
    "seesprox": {
        "short": "SEES ProX",
        "image": "seesprox.webp",
        "intro": ("A cordless mini leaf blower", "For leaves, dust, grass clippings, and light snow."),
        "mid": ("Brushless and rechargeable", "A portable blower with a battery, charger, and carrying case."),
        "end": ("A compact outdoor blower", "Cordless, so you can clear a path without a cord."),
    },
    "blizzair": {
        "short": "BlizzAir",
        "image": "blizzair.webp",
        "intro": ("A portable wall air conditioner", "Designed to cool and heat a room without a window kit."),
        "mid": ("Plug-and-play, no drilling", "No window kit and no professional installer."),
        "end": ("Cool, heat, fan, and timer", "A wall-mounted unit with six listed modes."),
    },
    "drydon": {
        "short": "Drydon",
        "image": "drydon.webp",
        "intro": ("A compact mini dehumidifier", "A thermoelectric unit with no compressor."),
        "mid": ("A small unit for damp rooms", "It has a removable tank and a quiet listed operation."),
        "end": ("No compressor in the cabinet", "A compact dehumidifier you can move from room to room."),
    },
    "jetstrike": {
        "short": "JetStrike",
        "image": "jetstrike.webp",
        "intro": ("A hose wand with a squeeze trigger", "It fits a garden hose and needs no electricity."),
        "mid": ("A brass tip and a metal wand", "Designed for outdoor rinsing without gas or chemicals."),
        "end": ("A tighter stream from the hose", "A squeeze-trigger wand you attach to a standard hose."),
    },
    "warmmio": {
        "short": "Warmmio",
        "image": "warmmio.webp",
        "intro": ("A compact plug-in ceramic heater", "Thermostat, remote, touch screen, and a timer."),
        "mid": ("Plug it in and set the heat", "A portable heater with no vents or wiring to install."),
        "end": ("Heat with a remote and a timer", "A compact ceramic heater for a smaller room."),
    },
    "fountail": {
        "short": "FounTail",
        "image": "fountail.webp",
        "intro": ("A stainless-steel pet fountain", "A wireless, rechargeable bowl with three flow modes."),
        "mid": ("Filtered running water for pets", "304 stainless steel, with triple-layer filtration."),
        "end": ("A quiet everyday drinking bowl", "A 4 L stainless fountain you can recharge."),
    },
    "heatoor": {
        "short": "Heatoor",
        "image": "heatoor.webp",
        "intro": ("A plug-in ceramic wall heater", "PTC heating with a remote, a touchscreen, and a timer."),
        "mid": ("No tools and no vents", "Plug it in, or use the included wall-mount kit."),
        "end": ("Heat now, a fan later", "A cooling-fan mode is listed for warmer months."),
    },
}


def font_serif(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(SERIF[weight]), size)


def font_sans(size: int, weight: int = 400) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(INTER), size)
    try:
        f.set_variation_by_axes([14, weight])
    except Exception:
        pass
    return f


def wrap(draw: ImageDraw.ImageDraw, text: str, font, max_width: int) -> list[str]:
    words = text.split()
    lines, line = [], ""
    for word in words:
        trial = (line + " " + word).strip()
        if draw.textlength(trial, font=font) <= max_width:
            line = trial
        else:
            if line:
                lines.append(line)
            line = word
    if line:
        lines.append(line)
    return lines or [""]


def text_block(draw, text, font, max_width, fill, xy, spacing=8, align="left"):
    lines = wrap(draw, text, font, max_width)
    x, y = xy
    for line in lines:
        w = draw.textlength(line, font=font)
        lx = x if align == "left" else x + (max_width - w) / 2 if align == "center" else x + max_width - w
        draw.text((lx, y), line, font=font, fill=fill)
        bbox = draw.textbbox((0, 0), line, font=font)
        y += (bbox[3] - bbox[1]) + spacing
    return y


def fit_photo(img: Image.Image, box: tuple[int, int], radius: int = 28) -> Image.Image:
    w, h = box
    img = img.convert("RGBA")
    # Drop a near-white studio background so the photo sits on our panel.
    if img.mode == "RGBA":
        pass
    scale = min(w / img.width, h / img.height)
    nw, nh = max(1, int(img.width * scale)), max(1, int(img.height * scale))
    img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    if radius > 0:
        mask = Image.new("L", img.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, nw, nh), radius=min(radius, nw // 6, nh // 6), fill=255)
        if img.mode != "RGBA":
            img = img.convert("RGBA")
        img.putalpha(mask)
    return img


def paste_shadow(base: Image.Image, photo: Image.Image, xy: tuple[int, int], blur: int = 18, offset: int = 8):
    x, y = xy
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    layer = Image.new("RGBA", photo.size, (0, 0, 0, 0))
    mask = photo.getchannel("A") if photo.mode == "RGBA" else Image.new("L", photo.size, 255)
    layer.paste((0, 0, 0, 90), (0, 0), mask)
    shadow.paste(layer, (x + offset, y + offset), layer)
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur))
    base.alpha_composite(shadow)
    base.alpha_composite(photo, (x, y))


def load_product_photo(filename: str) -> Image.Image:
    path = PRODUCTS / filename
    return Image.open(path).convert("RGBA")


def compose(product_id: str, variant: str, meta: dict) -> tuple[Path, dict]:
    title = meta["short"]
    headline, sub = meta[variant]
    photo = load_product_photo(meta["image"])

    if variant == "intro":
        W, H = 1456, 732
        canvas = Image.new("RGBA", (W, H), PAPER)
        draw = ImageDraw.Draw(canvas)
        panel_w = 620
        draw.rectangle((0, 0, panel_w, H), fill=MOSS)
        draw.rectangle((panel_w, 0, panel_w + 10, H), fill=BRASS)
        # text on moss
        pad = 64
        y = 88
        kicker = font_sans(22, 600)
        draw.text((pad, y), "FEATURED OFFER", font=kicker, fill=(247, 243, 234, 200))
        y += 40
        y = text_block(draw, title, font_serif(58, 700), panel_w - pad * 2, CREAM, (pad, y), spacing=6)
        y += 18
        draw.rectangle((pad, y, pad + 72, y + 5), fill=BRASS)
        y += 28
        y = text_block(draw, headline, font_serif(34, 600), panel_w - pad * 2, CREAM, (pad, y), spacing=8)
        y += 16
        text_block(draw, sub, font_sans(24, 400), panel_w - pad * 2, (247, 243, 234, 230), (pad, y), spacing=6)
        # photo on paper
        box_w, box_h = W - panel_w - 100, H - 80
        fitted = fit_photo(photo, (box_w, box_h), radius=8)
        px = panel_w + 10 + (W - panel_w - 10 - fitted.width) // 2
        py = (H - fitted.height) // 2
        paste_shadow(canvas, fitted, (px, py), blur=16, offset=6)
        alt = f"{title} banner: seller photo of the product beside the headline “{headline}”"

    elif variant == "mid":
        W, H = 1456, 640
        canvas = Image.new("RGBA", (W, H), CARD)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle((0, 0, W, 8), fill=MOSS)
        draw.rectangle((0, H - 8, W, H), fill=MOSS)
        box_w, box_h = 620, H - 80
        fitted = fit_photo(photo, (box_w, box_h), radius=20)
        px, py = 48 + (box_w - fitted.width) // 2, (H - fitted.height) // 2
        paste_shadow(canvas, fitted, (px, py), blur=18, offset=8)
        tx = 720
        tw = W - tx - 64
        y = 88
        draw.text((tx, y), title.upper(), font=font_sans(20, 650), fill=MOSS_MID)
        y += 40
        y = text_block(draw, headline, font_serif(44, 700), tw, INK, (tx, y), spacing=8)
        y += 16
        draw.rectangle((tx, y, tx + 72, y + 4), fill=BRASS)
        y += 24
        text_block(draw, sub, font_sans(26, 400), tw, INK, (tx, y), spacing=8)
        alt = f"{title} banner: seller photo of the product with the headline “{headline}”"

    else:  # end
        W, H = 1456, 640
        canvas = Image.new("RGBA", (W, H), MOSS)
        draw = ImageDraw.Draw(canvas)
        draw.rectangle((W - 12, 0, W, H), fill=BRASS)
        tx, tw = 64, 680
        y = 100
        draw.text((tx, y), title.upper(), font=font_sans(20, 650), fill=(247, 243, 234, 200))
        y += 40
        y = text_block(draw, headline, font_serif(46, 700), tw, CREAM, (tx, y), spacing=8)
        y += 16
        draw.rectangle((tx, y, tx + 72, y + 4), fill=BRASS)
        y += 24
        text_block(draw, sub, font_sans(26, 400), tw, (247, 243, 234, 230), (tx, y), spacing=8)
        box_w, box_h = 620, H - 72
        fitted = fit_photo(photo, (box_w, box_h), radius=20)
        px = W - 40 - fitted.width
        py = (H - fitted.height) // 2
        paste_shadow(canvas, fitted, (px, py), blur=20, offset=6)
        alt = f"{title} banner: seller photo of the product with the headline “{headline}”"

    out = OUT / f"{product_id}-{variant}.webp"
    rgb = Image.new("RGB", canvas.size, (243, 238, 230))
    rgb.paste(canvas, mask=canvas.split()[-1])
    rgb.save(out, "WEBP", quality=82, method=6)
    # preview jpeg
    PREVIEW.mkdir(parents=True, exist_ok=True)
    prev = rgb.copy()
    prev.thumbnail((1000, 500))
    prev.save(PREVIEW / f"{product_id}-{variant}.jpg", "JPEG", quality=85)
    return out, {"src": f"/assets/images/banners/{out.name}", "width": rgb.width, "height": rgb.height, "alt": alt}


def convert_official(product_id: str, variant: str, source_name: str, alt: str) -> tuple[Path, dict]:
    src = LANDERS / source_name
    im = Image.open(src)
    if im.mode in ("RGBA", "P"):
        bg = Image.new("RGB", im.size, (255, 255, 255))
        im = im.convert("RGBA")
        bg.paste(im, mask=im.split()[-1] if im.mode == "RGBA" else None)
        im = bg
    else:
        im = im.convert("RGB")
    out = OUT / f"{product_id}-{variant}.webp"
    im.save(out, "WEBP", quality=82, method=6)
    return out, {"src": f"/assets/images/banners/{out.name}", "width": im.width, "height": im.height, "alt": alt}


def js_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace('"', '\\"')


def write_banners_js(data: dict) -> None:
    lines = ["const banners = {"]
    for pid, variants in data.items():
        lines.append(f"  {pid}: {{")
        for vid, meta in variants.items():
            lines.append(f"    {vid}: {{")
            lines.append(f'      src: "{meta["src"]}",')
            lines.append(f'      width: {meta["width"]},')
            lines.append(f'      height: {meta["height"]},')
            lines.append(f'      alt: "{js_escape(meta["alt"])}",')
            lines.append("    },")
        lines.append("  },")
    lines.append("};")
    lines.append("")
    lines.append("export function hasBanners(productId) {")
    lines.append("  const set = banners[productId];")
    lines.append('  return Boolean(set && set.intro && set.mid && set.end);')
    lines.append("}")
    lines.append("")
    lines.append("export default banners;")
    lines.append("")
    BANNERS_JS.write_text("\n".join(lines))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    catalog: dict = {}

    # Katori: reuse the three official creatives already on the site, plus intro/mid/end aliases.
    catalog["katori"] = {
        "chef": KATORI["chef"],
        "lander": KATORI["lander"],
        "rinse": KATORI["rinse"],
        "intro": KATORI["chef"],
        "mid": KATORI["lander"],
        "end": KATORI["rinse"],
    }

    for pid, variants in OFFICIAL.items():
        catalog[pid] = {}
        for vid, (name, alt) in variants.items():
            path, meta = convert_official(pid, vid, name, alt)
            catalog[pid][vid] = meta
            print(f"official {pid}/{vid}: {path.name} {meta['width']}x{meta['height']}")

    for pid, meta in COPY.items():
        catalog[pid] = {}
        for vid in ("intro", "mid", "end"):
            path, info = compose(pid, vid, meta)
            catalog[pid][vid] = info
            print(f"composed {pid}/{vid}: {path.name} {info['width']}x{info['height']}")

    write_banners_js(catalog)
    print(f"wrote {BANNERS_JS} ({len(catalog)} products)")


if __name__ == "__main__":
    main()
