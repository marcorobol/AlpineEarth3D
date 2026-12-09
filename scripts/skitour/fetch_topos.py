"""
Copia locale dei topo di scialpinismo di skitour.fr con traccia GPX, per tutti i massicci (Francia, Svizzera,
Italia, ...). I topo sono dati collaborativi CC BY-SA 4.0 (https://skitour.fr/api/); le uscite (CC BY-NC-ND 4.0)
e le foto NON vengono copiate. Vedi SOURCES.md.

    SKITOUR_API_KEY=... python3 -I scripts/skitour/fetch_topos.py <cartella> lists|details|gpx|geojsonl [opzioni]

Fasi, tutte riprendibili (salta ciò che è già in <cartella>):
  lists     1 + 1 richiesta API per massiccio (~210): elenco dei massicci e dei topo per massiccio (lists/m<id>.json)
  details   1 richiesta API per topo con traccia (details/<id>.json): autore, percorso del GPX, vette
            --max N limita le richieste di questa esecuzione (default 600: l'API ne concede 1000 ogni 24 h)
  gpx       scarica i file GPX dal sito (/topos/gpx/<id>.gpx → gpx/<id>.gpx), fuori dall'API, uno al secondo
  geojsonl  GPX → linee lon/lat a 5 decimali senza tempi né dati dei sensori, una riga GeoJSON per topo
            (<cartella>/skitour-topos.geojsonl), poi `npm run tiles:skitour`

La chiave si legge solo dalla variabile d'ambiente e non viene mai stampata. Solo libreria standard.
"""

import glob
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

SITE = 'https://skitour.fr'
API = SITE + '/api'
UA = 'alpine-earth-3d (mappa personale non commerciale; copia dei topo CC BY-SA, richieste lente)'
API_PAUSE_S = 1.2
GPX_PAUSE_S = 1.0
# Tolleranza della semplificazione in metri Mercatore (~5 m al suolo a 46° N).
SIMPLIFY_M = 7


def api(path):
    key = os.environ.get('SKITOUR_API_KEY')
    if not key:
        sys.exit('manca SKITOUR_API_KEY')
    req = urllib.request.Request(API + path, headers={'User-Agent': UA, 'cle': key})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False)
    os.replace(tmp, path)


def load(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def has_gpx(t):
    return str(t.get('gpx') or '0') != '0'


def all_topos(root):
    """Topo unici dagli elenchi per massiccio (un topo può comparire in più massicci)."""
    out = {}
    for f in sorted(glob.glob(os.path.join(root, 'lists', 'm*.json'))):
        for t in load(f):
            out.setdefault(str(t['id']), t)
    return out


def phase_lists(root):
    mpath = os.path.join(root, 'massifs.json')
    if not os.path.exists(mpath):
        save(mpath, api('/massifs'))
        time.sleep(API_PAUSE_S)
    massifs = load(mpath)
    done = 0
    for m in massifs:
        path = os.path.join(root, 'lists', f"m{m['id']}.json")
        if os.path.exists(path):
            continue
        # Con il parametro m l'API restituisce tutti i topo del massiccio in una risposta (misurato 2026-12-09: 307
        # per Bornes - Aravis; p=2 ripete la stessa lista), il limite di 100 vale solo senza parametri.
        items = api(f"/topos?m={m['id']}")
        time.sleep(API_PAUSE_S)
        done += 1
        if not isinstance(items, list):
            print(f"  m{m['id']} {m['nom']}: risposta {str(items)[:80]}")
            items = []
        save(path, items)
        print(f"m{m['id']:>4} {m['nom'][:40]:40} {len(items):4} topo, {sum(map(has_gpx, items)):4} con GPX")
    topos = all_topos(root)
    print(f'richieste {done}; massicci {len(massifs)}; topo unici {len(topos)}, con GPX {sum(map(has_gpx, topos.values()))}')


def phase_details(root, limit):
    todo = [i for i, t in all_topos(root).items() if has_gpx(t) and not os.path.exists(os.path.join(root, 'details', f'{i}.json'))]
    print(f'dettagli mancanti {len(todo)}, in questa esecuzione al più {limit}')
    for n, i in enumerate(todo[:limit], 1):
        try:
            d = api(f'/topo/{i}')
        except urllib.error.HTTPError as e:
            print(f'  topo {i}: HTTP {e.code}')
            if e.code == 429:
                break
            d = {'ERROR': e.code}
        save(os.path.join(root, 'details', f'{i}.json'), d)
        time.sleep(API_PAUSE_S)
        if n % 50 == 0:
            print(f'  {n}/{min(limit, len(todo))}')


def phase_gpx(root):
    # Il percorso del file è /topos/gpx/<id topo>.gpx (dal dettaglio dell'API, es. topo 8867): non serve aspettare la
    # fase details, che è limitata dalla quota dell'API.
    todo = [(i, f'/topos/gpx/{i}.gpx') for i, t in all_topos(root).items() if has_gpx(t) and not os.path.exists(os.path.join(root, 'gpx', f'{i}.gpx'))]
    print(f'GPX da scaricare {len(todo)}')
    os.makedirs(os.path.join(root, 'gpx'), exist_ok=True)
    total = 0
    for n, (i, g) in enumerate(todo, 1):
        req = urllib.request.Request(SITE + g, headers={'User-Agent': UA})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
        except urllib.error.HTTPError as e:
            print(f'  {g}: HTTP {e.code}')
            data = b''
        path = os.path.join(root, 'gpx', f'{i}.gpx')
        with open(path + '.tmp', 'wb') as f:
            f.write(data)
        os.replace(path + '.tmp', path)
        total += len(data)
        time.sleep(GPX_PAUSE_S)
        if n % 100 == 0:
            print(f'  {n}/{len(todo)} {total / 1048576:.0f} MiB')
    print(f'scaricati {len(todo)} GPX, {total / 1048576:.1f} MiB')


def merc(lon, lat):
    return (math.radians(lon) * 6378137, math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137)


def rdp(pts, eps):
    """Ramer-Douglas-Peucker iterativo su (lon, lat), distanze in metri Mercatore."""
    if len(pts) < 3:
        return pts
    m = [merc(*p) for p in pts]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = m[a], m[b]
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy) or 1e-9
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            d = abs(dy * (m[i][0] - x1) - dx * (m[i][1] - y1)) / n
            if d > best:
                best, idx = d, i
        if best > eps:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


POINT = re.compile(r'<(?:\w+:)?(?:trkpt|rtept)\b([^>]*)>')
ATTR = re.compile(r'\b(lat|lon)\s*=\s*["\']([-+0-9.eE]+)["\']')


def gpx_lines_loose(path):
    """Ripiego per GPX non validi (es. prefissi di namespace non dichiarati): punti cercati nel testo, per trkseg/rte."""
    with open(path, encoding='utf-8', errors='replace') as f:
        text = f.read()
    lines = []
    for tag in ('trkseg', 'rte'):
        for block in re.findall(rf'<(?:\w+:)?{tag}\b.*?</(?:\w+:)?{tag}>', text, flags=re.S):
            pts = []
            for attrs in POINT.findall(block):
                a = dict(ATTR.findall(attrs))
                if 'lat' in a and 'lon' in a:
                    pts.append((float(a['lon']), float(a['lat'])))
            if len(pts) >= 2:
                lines.append(pts)
        if lines:
            break
    return lines


def gpx_lines(path):
    """Tracce (trkseg) o, in mancanza, rotte (rte) del GPX come liste di (lon, lat)."""
    try:
        root = ET.parse(path).getroot()
    except ET.ParseError:
        return gpx_lines_loose(path)
    lines = []
    for tag in ('trkseg', 'rte'):
        for seg in root.iter():
            if seg.tag.rsplit('}', 1)[-1] != tag:
                continue
            pts = []
            for p in seg:
                if p.tag.rsplit('}', 1)[-1] in ('trkpt', 'rtept'):
                    try:
                        pts.append((float(p.get('lon')), float(p.get('lat'))))
                    except (TypeError, ValueError):
                        pass
            if len(pts) >= 2:
                lines.append(pts)
        if lines:
            break
    return lines


def phase_geojsonl(root):
    topos = all_topos(root)
    out = os.path.join(root, 'skitour-topos.geojsonl')
    n = bad = pts_in = pts_out = 0
    with open(out + '.tmp', 'w', encoding='utf-8') as f:
        for path in sorted(glob.glob(os.path.join(root, 'gpx', '*.gpx'))):
            i = os.path.basename(path)[:-4]
            dpath = os.path.join(root, 'details', f'{i}.json')
            d = load(dpath) if os.path.exists(dpath) else {}
            d = d if isinstance(d, dict) and 'ERROR' not in d else {}
            lines = gpx_lines(path)
            if not lines:
                bad += 1
                continue
            simp = []
            for ln in lines:
                pts_in += len(ln)
                s = [[round(x, 5), round(y, 5)] for x, y in rdp(ln, SIMPLIFY_M)]
                if len(s) >= 2:
                    simp.append(s)
                    pts_out += len(s)
            if not simp:
                bad += 1
                continue
            t = topos.get(i, {})
            massif = (d.get('massif') or t.get('massif') or {}).get('nom')
            p = {
                'id': int(i),
                'name': d.get('nom') or t.get('nom'),
                'author': (d.get('auteur') or {}).get('pseudo'),
                'massif': massif,
                'dup': d.get('denivele'),
                'ski': d.get('dif_ski'),
                'expo': d.get('expo'),
                'diff': d.get('difficulte'),
                'ori': d.get('orientation'),
            }
            p = {k: v for k, v in p.items() if v not in (None, '', '0') or k == 'id'}
            geom = {'type': 'LineString', 'coordinates': simp[0]} if len(simp) == 1 else {'type': 'MultiLineString', 'coordinates': simp}
            f.write(json.dumps({'type': 'Feature', 'properties': p, 'geometry': geom}, ensure_ascii=False, separators=(',', ':')) + '\n')
            n += 1
    os.replace(out + '.tmp', out)
    print(f'{n} tracce → {out} ({os.path.getsize(out) / 1048576:.1f} MiB); punti {pts_in} → {pts_out}; GPX vuoti o illeggibili {bad}')


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    root, phase = sys.argv[1], sys.argv[2]
    os.makedirs(root, exist_ok=True)
    if phase == 'lists':
        phase_lists(root)
    elif phase == 'details':
        limit = int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 600
        phase_details(root, limit)
    elif phase == 'gpx':
        phase_gpx(root)
    elif phase == 'geojsonl':
        phase_geojsonl(root)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
