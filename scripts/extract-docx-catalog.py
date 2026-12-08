"""Extract every product from DEEEEE01.docx into a full staging JSON:
name, price, description, spec pairs, application highlights, photo, and the
super category -> leaf category assignment.

The document has no category column, so categories are derived from the
product names/models. Judgement calls were confirmed with the shop owner.
"""
import zipfile, re, json, os, shutil, unicodedata, html
from collections import Counter

DOCX = 'dataset/DEEEEE01.docx'
OUT_JSON = 'generated-images/docx-staging.json'
IMG_OUT = 'generated-images/products'

z = zipfile.ZipFile(DOCX)
rels = z.read('word/_rels/document.xml.rels').decode('utf-8', 'ignore')
idmap = dict(re.findall(r'Id="([^"]+)"[^>]*Target="([^"]+)"', rels))
xml = z.read('word/document.xml').decode('utf-8', 'ignore')

def txt(s):
    # Word stores & < > as XML entities; undo them so names and spec values
    # come out exactly as printed in the document.
    return html.unescape(''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', s)))

def imgs_of(s):
    return [idmap.get(e, '?').split('/')[-1] for e in re.findall(r'r:embed="([^"]+)"', s)]

# --- top-level body children, in document order ----------------------------
inner = re.search(r'<w:body>(.*)</w:body>', xml, re.S).group(1)
children, pos = [], 0
while True:
    m = re.compile(r'<w:(p|tbl)([ >])').search(inner, pos)
    if not m:
        break
    tag, start = m.group(1), m.start()
    close = f'</w:{tag}>'
    end = inner.find(close, start)
    if end == -1:
        break
    children.append((tag, inner[start:end + len(close)]))
    pos = end + len(close)

tables = [c for t, c in children if t == 'tbl']
t0 = tables[0]

# --- price parsing: strip barcode/OCR prefixes glued to the price ----------
COMMA = re.compile(r'(\d{1,3}(?:,\d{3})+)')
PLAIN = re.compile(r'^(\d+)$')

def parse_price(raw):
    s = (raw or '').strip()
    if not s:
        return None
    m = COMMA.search(s)
    if m:
        return int(m.group(1).replace(',', ''))
    m = PLAIN.match(s)
    if m:
        return int(m.group(1))
    return None

PRICEISH = re.compile(r'^(?:[-0-9]{6,24})?(\d{1,3}(?:,\d{3})*|\d+)$')
MARKER = re.compile(r'^(Applications|Technical Specifications|Product Description|Description|Important|'
                    r'Safety Note|Manufacturer|Volume|Specification|Technical Note|Parameter|Name|Price|Image)')

# ---------------------------------------------------------------------------
# 1. Indexed catalogue table (exact: image is column-aligned)
# ---------------------------------------------------------------------------
products = []
order = []
t0_rows = re.findall(r'<w:tr[ >].*?</w:tr>', t0, re.S)
for r in t0_rows[1:]:
    cells = re.findall(r'<w:tc>.*?</w:tc>', r, re.S)
    if not cells:
        continue
    name = re.split(r'(?:Product )?Description', txt(cells[0]))[0].strip()
    if not name or name == 'Volume':
        continue
    imgs = imgs_of(''.join(cells[1:]))
    price = txt(cells[-1]).strip() if len(cells) >= 3 else ''
    key = re.sub(r'[^a-z0-9]', '', name.lower())
    if key in order:
        continue
    order.append(key)
    products.append({'name': name, 'price': price, 'images': imgs, 'src': 'table0'})

# ---------------------------------------------------------------------------
# 2. Walk the rest of the document, carrying the current product so that
#    descriptions, application lists and detail spec tables all attach to it.
# ---------------------------------------------------------------------------
MARKER_PREFIX = re.compile(
    r'^(Confirm|Verify|Check|Note:|These |Specifications |The |It |Its |Ideal |Suitable |Designed |'
    r'Features |Applications|Technical)')

# ---------------------------------------------------------------------------
# 2. Walk the document in order. Bullet lines inside an "Applications" block
#    look exactly like product names but belong to the product above, so they
#    are tagged rather than dropped (they become that product's highlights).
# ---------------------------------------------------------------------------
flush = []


def looks_like_name(t):
    if not t or len(t) < 4 or len(t) > 90:
        return False
    if t.endswith('.') or t.endswith(':') or PRICEISH.match(t):
        return False
    if MARKER.match(t) or MARKER_PREFIX.match(t):
        return False
    return len(t.split()) <= 12


by_key = {}
order = []
mode = None
current = None
pending_name = None
in_apps = False

# seed from the indexed catalogue table
for p in products:
    key = re.sub(r'[^a-z0-9]', '', p['name'].lower())
    by_key[key] = dict(p, desc=[], apps=[], specs=[])
    order.append(key)


def harvest(tag, ch, allow_names):
    """Consume one top-level element, return True if a name was claimed."""
    global mode, current, pending_name, in_apps
    imgs = imgs_of(ch)
    t = txt(ch).strip()

    if tag == 'tbl':
        if ch is t0:
            return False
        rows = re.findall(r'<w:tr[ >].*?</w:tr>', ch, re.S)
        # Some detail tables open with the product's own name instead of a
        # "Parameter | Specification" header. Without this the specs of the
        # previous product would keep accumulating.
        if rows:
            first = re.findall(r'<w:tc>.*?</w:tc>', rows[0], re.S)
            if first:
                head = txt(first[0]).strip()
                inline_name = re.split(r'(?:Product )?Description', head)[0].strip()
                if inline_name and looks_like_name(inline_name) and head != inline_name + 'Description':
                    key = re.sub(r'[^a-z0-9]', '', inline_name.lower())
                    if key not in by_key:
                        # the product's only name appears inside this table
                        by_key[key] = {'name': inline_name, 'price': None, 'images': [],
                                       'desc': [], 'apps': [], 'specs': [], 'src': 'table'}
                        order.append(key)
                    current = key
        pairs = []
        for r in rows:
            cs = re.findall(r'<w:tc>.*?</w:tc>', r, re.S)
            if len(cs) >= 2:
                k, v = txt(cs[0]).strip(), txt(cs[1]).strip()
                if k and v and k.lower() not in ('parameter', 'specification', 'name'):
                    pairs.append({'label': k, 'value': v})
        if current:
            by_key[current]['specs'].extend(pairs)
        for img in imgs:
            if img != '?' and current and img not in by_key[current]['images']:
                by_key[current]['images'].append(img)
        return False

    if not t:
        for img in imgs:
            if img != '?' and current and img not in by_key[current]['images']:
                by_key[current]['images'].append(img)
        return False

    if t == 'Applications':
        in_apps = True
        mode = 'apps'
        return False
    if t in ('Technical Specifications', 'Specification'):
        in_apps = False
        mode = 'specs'
        return False
    if t in ('Product Description', 'Description'):
        in_apps = False
        mode = 'desc'
        return False
    if MARKER.match(t):
        in_apps = False
        mode = None
        return False

    if PRICEISH.match(t):
        price = parse_price(t)
        in_apps = False
        mode = None
        if price is not None and current and not by_key[current]['price']:
            by_key[current]['price'] = price
        return False

    if in_apps:
        # bullet inside an Applications list -> highlight of the current product
        if current:
            by_key[current]['apps'].append(t)
        return False

    if allow_names and looks_like_name(t):
        key = re.sub(r'[^a-z0-9]', '', t.lower())
        if key not in by_key:
            by_key[key] = {'name': t, 'price': None, 'images': list(imgs), 'desc': [],
                           'apps': [], 'specs': [], 'src': 'body'}
            order.append(key)
        current = key
        mode = 'desc'
        return True

    if current:
        p = by_key[current]
        if mode == 'desc':
            p['desc'].append(t)
        elif mode == 'apps':
            p['apps'].append(t)
    return False


# First pass: collect names/prices/specs/highlights/images.
for tag, ch in children:
    if tag == 'tbl' and ch is t0:
        continue
    harvest(tag, ch, allow_names=True)

# Second pass: applications bullets follow a "Technical Note"/price, so a
# product's own price line can trail behind its bullets. Re-attach any photo
# whose owner lost it to the nearest preceding product name.
last_key = None
for tag, ch in children:
    if tag == 'tbl' and ch is t0:
        continue
    for img in imgs_of(ch):
        if img != '?' and last_key and img not in by_key[last_key]['images']:
            by_key[last_key]['images'].append(img)
    t = txt(ch).strip()
    if t and looks_like_name(t) and re.sub(r'[^a-z0-9]', '', t.lower()) in by_key:
        last_key = re.sub(r'[^a-z0-9]', '', t.lower())
# ---------------------------------------------------------------------------
# 3. Explicit photo fixes for the six photos inside detail tables.
# ---------------------------------------------------------------------------
SPEC_PHOTO_OWNER = {
    'image41.jpeg': 'DC Miniature Water Pump – 3V–5V',
    'image42.jpeg': 'Arduino UNO R3 – ATmega328P Microcontroller Development Board',
    'image46.jpeg': 'Victron BlueSolar PWM DUO LCD & USB Solar Charge Controller – 12/24V, 20A',
    'image54.jpeg': 'HC-05 Bluetooth Serial Communication Module',
    'image59.jpeg': 'ESP32-CAM Development Board with OV2640 Camera Module',
    'image72.jpeg': '44.4mm Tweeter Speaker Voice Coil',
}
for img, owner in SPEC_PHOTO_OWNER.items():
    key = re.sub(r'[^a-z0-9]', '', owner.lower())
    if key in by_key:
        p = by_key[key]
        for q in by_key.values():
            if img in q['images'] and q is not p:
                q['images'] = [i for i in q['images'] if i != img]
        if img not in p['images']:
            p['images'].insert(0, img)

# ---------------------------------------------------------------------------
# 4. Category rules (super category -> leaf).
# ---------------------------------------------------------------------------
def to_number(price):
    d = re.sub(r'[^\d.]', '', str(price or ''))
    try:
        return int(float(d)) if d else 0
    except ValueError:
        return 0


RULES = [
    (r'620w|445w|solar photovoltaic|\bpv panel\b|solar panel', 'solar-system', 'solar-panels'),
    (r'battery storage|lithium-ion battery|\bbaterie\b|9ah|7ah', 'solar-system', 'solar-batteries'),
    (r'charge controller|soller controller|bluesolar', 'solar-system', 'charge-controllers'),
    (r'inverter', 'solar-system', 'solar-inverters'),
    (r'street lamp|work light|rechargeable lighting', 'solar-system', 'solar-lighting'),
    (r'automatic transfer switch|\bats\b|bms 1512a', 'solar-system', 'solar-accessories'),
    (r'matrix keypad|keypad', 'electronics', 'switches'),
    (r'relay', 'electronics', 'switches'),
    (r'reed switch|power switch', 'electronics', 'switches'),
    (r'transistor|j340|\b2n\d|bc\d{3}|tip\d', 'electronics', 'transistors'),
    (r'diac|diode|rectifier|zener', 'electronics', 'diodes-rectifiers'),
    (r'thermistor|ntc', 'electronics', 'sensors-modules'),
    (r'resistor', 'electronics', 'resistors'),
    (r'capacitor|capaciror|[µmu]f\b', 'electronics', 'CAPACITORS'),
    (r'jumper wire', 'electronics', 'accessories'),
    (r'female jack|lithium 2032|tripod', 'electronics', 'accessories'),
    (r'blender|kettle|fridge|iron|safe|foarm cleaner', 'electronics', 'home-appliances'),
    (r'multimeter|screwdriver|srew driver|plier|solder|rework|glue|wd-40|epoxy', 'electronics', 'tools-equipment'),
    (r'buzzer', 'electronics', 'audio'),
    (r'speaker|tweeter|woofer|microphone|diaphragm|coil|amplifier|radio|headset|eva speaker', 'electronics', 'audio'),
    (r'lcd|display|backlight|tv brick|led strip|tv led', 'electronics', 'displays'),
    (r'stepper|servo|water pump|motor|h-bridge|l298n', 'electronics', 'motors-pumps'),
    (r'esp32|esp8266|arduino|bluetooth|wi-fi|wifi|gsm|rfid|mp3 module|sim800|hc-0[56]', 'electronics', 'microcontrollers-boards'),
    (r'sensor|dht\d|lm35|ldr|hc-sr|tcrt|mlx|mpu-|soil moisture|humidity|proximity', 'electronics', 'sensors-modules'),
]

def assign_category(name):
    n = name.lower()
    for pattern, sup, leaf in RULES:
        if re.search(pattern, n):
            return sup, leaf
    return None, None

def slugify(s):
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()[:80]

# ---------------------------------------------------------------------------
# 5. Assemble + extract photos
# ---------------------------------------------------------------------------
# Brand map: only names the document spells out are claimed.
BRANDS = ['SENNHEISER', 'SENHEISER', 'SHURE', 'YAMAHA', 'SONY', 'Victron', 'Philips',
          'NOVA', 'SCOLITT', 'SOARIN', 'KAM', 'Arduino', 'SCOLITT', 'GNN', 'Teco']

def brand_of(name):
    for b in BRANDS:
        if b.lower() in name.lower():
            return b
    return ''


out = []
for i, key in enumerate(order, start=1):
    p = by_key[key]
    name = re.sub(r'\s*&\s*', ' & ', p['name']).strip()
    desc = ' '.join(x.strip() for x in p['desc'] if x.strip()).strip()
    sup, leaf = assign_category(name)
    price = to_number(p.get('price'))
    # model number: prefer the spec table, then the parenthesised model in the name
    model = ''
    for s in p['specs']:
        if s['label'].lower().startswith('model'):
            model = s['value']
            break
    if not model:
        m = re.search(r'[–\-]\s*([A-Z0-9][A-Z0-9\-./ ]{2,})(?:\s|$)', name)
        if m:
            model = m.group(1).strip()
    out.append({
        'sku': f'SHS-{i:04d}',
        'name': name,
        'slug': slugify(f'{name}-SHS-{i:04d}'),
        'price': price,
        'description': desc,
        'specs': p['specs'],
        'highlights': [a.strip() for a in p['apps'] if a.strip()],
        'superCategory': sup,
        'leafCategory': leaf,
        'brand': brand_of(name),
        'model': model,
        'images': p['images'],
    })

# --- near-duplicate detection -------------------------------------------
# The document lists some products twice (once in a detail section, once in a
# bare list) with different prices. Keep the richer entry and drop the other.
STOP = {'to', 'and', 'with', 'for', 'the', 'of', 'a', 'x'}

def sig(name):
    # Digits stay in the signature: 12V/5V relays, 9Ah/7Ah batteries, HC-05/HC-06
    # and 10/12/15-inch cones are different products that share a name shape.
    toks = re.findall(r'[a-z0-9]+', name.lower())
    toks = [t for t in toks if t not in STOP]
    return ' '.join(sorted(toks))

groups = {}
for p in out:
    groups.setdefault(sig(p['name']), []).append(p)
dropped = []
for g in groups.values():
    if len(g) < 2:
        continue
    g.sort(key=lambda p: (len(p['specs']) + len(p['description']) + (1 if p['images'] else 0), p['price']),
           reverse=True)
    keep, rest = g[0], g[1:]
    for p in rest:
        dropped.append(p)
        print(f'  ! duplicate dropped: {p["name"]!r} (price {p["price"]}) '
              f'kept {keep["name"]!r} (price {keep["price"]})')
if dropped:
    out = [p for p in out if p not in dropped]

if os.path.isdir(IMG_OUT):
    shutil.rmtree(IMG_OUT)
os.makedirs(IMG_OUT, exist_ok=True)
copied = 0
for p in out:
    for img in p['images']:
        if img == '?':
            continue
        if f'word/media/{img}' in z.namelist():
            with open(os.path.join(IMG_OUT, f'{p["sku"]}.{img.rsplit(".", 1)[-1].lower()}'), 'wb') as f:
                f.write(z.read(f'word/media/{img}'))
            copied += 1

json.dump(out, open(OUT_JSON, 'w'), indent=1)

# ---------------------------------------------------------------------------
print(f'products: {len(out)}')
print(f'photos extracted: {copied}')
print(f'with photo: {sum(1 for p in out if p["images"])}')
print(f'with description: {sum(1 for p in out if p["description"])}')
print(f'with specs: {sum(1 for p in out if p["specs"])}')
print(f'with highlights: {sum(1 for p in out if p["highlights"])}')
print(f'price 0: {sum(1 for p in out if p["price"] == 0)}')
print()
for (sup, leaf), n in sorted(Counter((p['superCategory'], p['leafCategory']) for p in out).items(), key=lambda kv: -kv[1]):
    print(f'  {n:3d}  {sup or "??"} / {leaf or "??"}')
print()
print('NEED A CATEGORY DECISION:')
for p in out:
    if not p['leafCategory'] or p['leafCategory'] == 'CAPACITORS':
        print(f'  - {p["name"][:64]:66s} price={p["price"]}')
print('\nPRICE = 0:')
for p in out:
    if p['price'] == 0:
        print(f'  - {p["name"][:64]:66s} specs={len(p["specs"])}')
print(f'\nwrote {OUT_JSON}')