#!/usr/bin/env python3
"""Rebuild all Web Stories: p1 = own hero (generated replacement where weak),
remaining slides from a global pool of distinct images matched by topic
keywords. Every pool image is used at most once across all stories, so no
image repeats within or across stories. At most one seller banner per story.
"""
import json, os, re, sys, subprocess, collections, shutil
from PIL import Image, ImageFilter, ImageStat
import numpy as np

ROOT = os.getcwd()
NEW_HEROES = os.path.join(os.getcwd(), 'scripts/story-fix-heroes')
DRY = '--dry' in sys.argv

def dhash(path):
    im = Image.open(path).convert('L').resize((17, 16))
    px = list(im.getdata()); bits = 0
    for y in range(16):
        for x in range(16):
            bits = (bits << 1) | (px[y*17+x] > px[y*17+x+1])
    return bits

def hist(path):
    im = Image.open(path).convert('RGB').resize((120, 160))
    a = np.asarray(im).reshape(-1, 3) // 64
    h = np.bincount(a[:,0]*16 + a[:,1]*4 + a[:,2], minlength=64).astype(float)
    return [float(v) for v in h / h.sum()]

def similar(a, b):
    if bin(a['hash'] ^ b['hash']).count('1') <= 40: return True
    return sum(min(x, y) for x, y in zip(a['hist'], b['hist'])) >= 0.62

def variance(path):
    return ImageStat.Stat(Image.open(path).convert('L').resize((90, 120))).stddev[0]

node = r'''
const fs=require('fs'),yaml=require('js-yaml');
function walk(d){return fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(d+'/'+e.name):[d+'/'+e.name])}
let out=[];
for(const f of walk('src').filter(x=>x.endsWith('.md'))){const t=fs.readFileSync(f,'utf8');const m=t.match(/^---\n([\s\S]*?)\n---/);if(!m)continue;const fm=yaml.load(m[1]);if(!fm.story)continue;
out.push({file:f,slug:fm.story.slug,title:fm.title,silo:fm.silo,hero:fm.hero,heroAlt:fm.heroAlt,product:fm.story.product||null,pages:fm.story.pages.map(p=>({image:p.image,alt:p.alt,title:p.title,text:p.text}))})}
console.log(JSON.stringify(out));
'''
env = dict(os.environ, NODE_PATH=os.path.join(os.getcwd(), 'node_modules'))
arts = json.loads(subprocess.check_output(['node', '-e', node], cwd=ROOT, env=env))

banners_src = open(os.path.join(ROOT, 'src/_data/banners.js')).read()
def banner(product, kind):
    m = re.search(r'\n  %s: \{(.*?)\n  \},' % re.escape(product), banners_src, re.S)
    if not m: return None
    m2 = re.search(r'%s: \{\s*src: "([^"]+)",\s*width: \d+,\s*height: \d+,\s*alt: "([^"]*)"' % kind, m.group(1))
    return (os.path.join(ROOT, 'src' + m2.group(1)), m2.group(2)) if m2 else None

def find_new_hero(slug):
    if not os.path.isdir(NEW_HEROES): return None
    for f in sorted(os.listdir(NEW_HEROES)):
        stem = re.sub(r'^media-generation-', '', f)
        stem = re.sub(r'-0-[0-9a-f-]{36}\.[a-z]+$', '', stem)
        if (slug.startswith(stem) or stem.startswith(slug[:28])) and f.rsplit('.', 1)[-1].lower() in ('webp', 'png', 'jpg', 'jpeg'):
            return os.path.join(NEW_HEROES, f)
    return None

STOP = set('the a an and or of to in for with on your you how do does is are best guide what when why without from into this that it its at by as be can will'.split())
def words(s): return set(w for w in re.findall(r'[a-z]{3,}', s.lower()) if w not in STOP)

# ---- global pool: original story slides + guide hero/mid images ----
pool = []  # dict path, alt, seller(bool), owner slug
for a in arts:
    for p in a['pages']:
        path = os.path.join(ROOT, 'src' + p['image'])
        if os.path.exists(path):
            pool.append(dict(path=path, alt=p['alt'], seller=('seller' in p['alt'].lower()), owner=a['slug'], silo=a['silo']))
    for suffix in ('-1600.webp', '-mid-1600.webp'):
        path = os.path.join(ROOT, 'src' + a['hero'] + suffix)
        if os.path.exists(path):
            pool.append(dict(path=path, alt=a['heroAlt'], seller=('mid' in suffix), owner=a['slug'], silo=a['silo']))

# dedupe pool perceptually (keep first, prefer non-seller + owner match later via score)
BRANDS = ['warmmio','repelnest','katusharp','fuugu','drydon','heatoor','windobotz','ionclear','jetstrike','katori','rowelle','cloedar','matsato','lidvio','pestpulse','fountail','blizzair','seesprox','aircooler']
for item in pool:
    low = item['alt'].lower()
    if 'banner' in low or 'seller' in low: item['seller'] = True
    item['brands'] = [b for b in BRANDS if b in low]
    _im = Image.open(item['path']).convert('RGB').resize((60, 80))
    _px = list(_im.getdata())
    _orange = sum(1 for r, g, b in _px if r > 200 and 60 < g < 170 and b < 80) / len(_px)
    if _orange > 0.18:
        item['seller'] = True
        if 'warmmio' not in item['brands']: item['brands'].append('warmmio')
    item['hash'] = dhash(item['path']); item['var'] = variance(item['path']); item['hist'] = hist(item['path'])
pool = [p for p in pool if p['var'] >= 18]
pool.sort(key=lambda p: (p['seller'],))
uniq = []
for item in pool:
    if any(bin(item['hash'] ^ u['hash']).count('1') <= 40 for u in uniq):
        continue
    uniq.append(item)
print('pool raw', len(pool), 'unique', len(uniq), 'needed', len(arts) * 6)

used = set(); used_paths = set()
def take(item):
    used.add(id(item)); return item

def cover_crop(im, W=720, H=960):
    im = im.convert('RGB'); s = max(W/im.width, H/im.height)
    im = im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)
    x = (im.width-W)//2; y = (im.height-H)//2
    return im.crop((x, y, x+W, y+H))

def contain_blur(im, W=720, H=960):
    im = im.convert('RGB'); bg = cover_crop(im, W, H).filter(ImageFilter.GaussianBlur(40))
    s = min(W/im.width, H/im.height)
    fg = im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)
    bg.paste(fg, ((W-fg.width)//2, (H-fg.height)//2)); return bg

# pre-assign heroes so pool copies of own hero aren't reused
plans = {}
for a in arts:
    hero_path = find_new_hero(a['slug']) or os.path.join(ROOT, 'src' + a['hero'] + '-1600.webp')
    hh = dhash(hero_path)
    for item in uniq:
        if bin(item['hash'] ^ hh).count('1') <= 40:
            used.add(id(item))
    plans[a['slug']] = [dict(path=hero_path, alt=a['heroAlt'], seller=False)]

for a in arts:
    slug = a['slug']; picked = plans[slug]
    topic = words(a['title'] + ' ' + slug.replace('-', ' ') + ' ' + ' '.join(p['title'] for p in a['pages']))
    seller_used = False
    # own mid/banner first if distinct and unused
    own = []
    mid = os.path.join(ROOT, 'src' + a['hero'] + '-mid-1600.webp')
    if os.path.exists(mid): own.append(dict(path=mid, alt=a['heroAlt'], seller=True))
    if a['product']:
        b = banner(a['product'], 'intro')
        if b: own.append(dict(path=b[0], alt=b[1], seller=True))
    for cand in own:
        if len(picked) >= 7 or seller_used: break
        h = dhash(cand['path'])
        match = [u for u in uniq if bin(u['hash'] ^ h).count('1') <= 40]
        if cand['path'] in used_paths: continue
        if match and id(match[0]) in used: continue
        if match: take(match[0])
        used_paths.add(cand['path'])
        picked.append(cand); seller_used = True
    # fill from pool by keyword score, own-owner bonus, seller cap
    def score(item):
        s = len(topic & words(item['alt']))
        if item['owner'] == slug: s += 3
        if item.get('silo') == a['silo']: s += 2
        else: s -= 4
        if item.get('brands') and a['product'] not in item['brands']: s -= 6
        return s
    cands = sorted([u for u in uniq if id(u) not in used], key=score, reverse=True)
    picked_hist = [hist(p['path']) for p in picked]
    for thresh in (0.62, 0.72, 0.82, 0.95):
        for item in cands:
            if len(picked) >= 7: break
            if id(item) in used: continue
            if item['seller'] and seller_used and thresh < 0.95: continue
            if any(sum(min(x, y) for x, y in zip(item['hist'], ph)) >= thresh for ph in picked_hist): continue
            take(item); picked.append(item); picked_hist.append(item['hist'])
            if item['seller']: seller_used = True
    plans[slug] = picked
    print(len(picked), slug, [os.path.basename(p['path']) for p in picked])

short = [s for s, p in plans.items() if len(p) < 7]
print('short:', short)
if DRY: sys.exit(0)
assert not short

for a in arts:
    slug = a['slug']; picked = plans[slug]
    loaded = [(Image.open(p['path']).copy(), p['alt'], p['seller']) for p in picked]
    outdir = os.path.join(ROOT, 'src/assets/images/stories', slug)
    os.makedirs(outdir, exist_ok=True)
    for i, (im, alt, seller) in enumerate(loaded, 1):
        (contain_blur(im) if seller else cover_crop(im)).save(os.path.join(outdir, f'p{i}.webp'), 'WEBP', quality=82)
    shutil.copyfile(os.path.join(outdir, 'p1.webp'), os.path.join(ROOT, 'src/assets/images/stories', slug + '.webp'))
    new_hero = find_new_hero(slug)
    if new_hero:
        im = Image.open(new_hero).convert('RGB')
        for w, hgt in ((1600, 900), (800, 450)):
            s = max(w/im.width, hgt/im.height)
            r = im.resize((round(im.width*s), round(im.height*s)), Image.LANCZOS)
            x = (r.width-w)//2; y = (r.height-hgt)//2
            r.crop((x, y, x+w, y+hgt)).save(os.path.join(ROOT, 'src' + a['hero'] + f'-{w}.webp'), 'WEBP', quality=82)
    md = os.path.join(ROOT, a['file']); lines = open(md).read().split('\n')
    page_idx = -1; in_story = False
    for i, line in enumerate(lines):
        if re.match(r'^story:', line): in_story = True; continue
        if in_story and re.match(r'^[A-Za-z]', line): in_story = False
        if not in_story: continue
        if re.match(r'\s+- id:', line): page_idx += 1
        m = re.match(r'(\s+image: ).*', line)
        if m and 0 <= page_idx < 7: lines[i] = m.group(1) + f'/assets/images/stories/{slug}/p{page_idx+1}.webp'
        m = re.match(r'(\s+alt: ).*', line)
        if m and 0 <= page_idx < 7:
            lines[i] = m.group(1) + '"' + picked[page_idx]['alt'].replace('"', "'") + '"'
    open(md, 'w').write('\n'.join(lines))
print('done')
