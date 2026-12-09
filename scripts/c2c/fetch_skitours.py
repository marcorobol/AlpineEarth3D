"""
Copia statica degli itinerari di scialpinismo di Camptocamp.org (contenuto collaborativo: testo CC BY-SA 3.0,
coordinate CC BY-SA e ODbL; vedi SOURCES.md) nel riquadro del Trentino-Alto Adige e dintorni, come GeoJSON per
la modalità "Scialpinismo". Un punto per itinerario e, dove l'itinerario ha la traccia, una linea semplificata.

    python3 -I scripts/c2c/fetch_skitours.py public/routes/c2c-skitours.geojson

Solo libreria standard. Poche richieste in sequenza con una pausa (elenco a pagine da 100, poi una richiesta per
ogni itinerario con traccia). Aggiornamento manuale: rieseguire e ripubblicare.
"""

import json
import math
import sys
import time
import urllib.request

API = 'https://api.camptocamp.org'
# EPSG:3857, circa 10,4–12,5 E, 45,6–47,1 N.
BBOX = '1155000,5727000,1390000,5952000'
PAUSE_S = 1.5
# Tolleranza della semplificazione in metri Mercatore (~10 m al suolo a 46° N).
SIMPLIFY_M = 15
UA = {'User-Agent': 'alpine-earth-3d (uso personale, copia statica)'}


def get(path):
    req = urllib.request.Request(API + path, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def lonlat(x, y):
    return [round(x / 6378137 * 180 / math.pi, 5), round(math.degrees(2 * math.atan(math.exp(y / 6378137)) - math.pi / 2), 5)]


def rdp(pts, eps):
    """Ramer-Douglas-Peucker iterativo su [x, y, ...]."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a][:2], pts[b][:2]
        dx, dy = x2 - x1, y2 - y1
        n = math.hypot(dx, dy) or 1e-9
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            d = abs(dy * (pts[i][0] - x1) - dx * (pts[i][1] - y1)) / n
            if d > best:
                best, idx = d, i
        if best > eps:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    return [p for p, k in zip(pts, keep) if k]


def props(r):
    loc = r['locales'][0] if r.get('locales') else {}
    title = loc.get('title') or ''
    prefix = loc.get('title_prefix')
    p = {
        'id': r['document_id'],
        'name': f'{prefix} – {title}' if prefix else title,
        'lang': loc.get('lang'),
        'emax': r.get('elevation_max'),
        'dup': r.get('height_diff_up'),
        'ori': ' '.join(r.get('orientations') or []) or None,
        'ski': r.get('ski_rating'),
        'lab': r.get('labande_ski_rating'),
        'exp': r.get('ski_exposition'),
        'q': r.get('quality'),
    }
    return {k: v for k, v in p.items() if v is not None and v != ''}


LICENSE = {
    "license": "Testo e dati CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/), coordinate anche ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). Questa copia ridotta resta sotto le stesse licenze.",
    "authors": "Contributori di Camptocamp.org: autori e cronologia di ogni itinerario su https://www.camptocamp.org/routes/<id> (proprietà id).",
    "licenseInfo": "https://www.camptocamp.org/articles/106728",
    "changes": "Solo scialpinismo nel riquadro bbox3857; campi scelti; tracce semplificate a 15 m (Douglas-Peucker); coordinate in lon/lat. Script: scripts/c2c/fetch_skitours.py",
}


def main():
    out = sys.argv[1]
    routes, off = [], 0
    while True:
        d = get(f'/routes?act=skitouring&bbox={BBOX}&limit=100&offset={off}&pl=it')
        routes += d['documents']
        off += 100
        print('elenco', len(routes), 'di', d['total'], flush=True)
        if not d['documents'] or off >= d['total']:
            break
        time.sleep(PAUSE_S)
    features, tracks, by_id = [], 0, {}
    for r in routes:
        g = r.get('geometry') or {}
        if not g.get('geom'):
            continue
        p = props(r)
        x, y = json.loads(g['geom'])['coordinates'][:2]
        p['track'] = 1 if g.get('has_geom_detail') else 0
        by_id[r['document_id']] = p
        features.append({'type': 'Feature', 'properties': p, 'geometry': {'type': 'Point', 'coordinates': lonlat(x, y)}})
    for r in routes:
        if not (r.get('geometry') or {}).get('has_geom_detail'):
            continue
        time.sleep(PAUSE_S)
        detail = (get(f'/routes/{r["document_id"]}').get('geometry') or {}).get('geom_detail')
        if not detail:
            continue
        gd = json.loads(detail)
        parts = gd['coordinates'] if gd['type'] == 'MultiLineString' else [gd['coordinates']]
        lines = [[lonlat(*p[:2]) for p in rdp(part, SIMPLIFY_M)] for part in parts if len(part) >= 2]
        if not lines:
            continue
        tracks += 1
        # Stesse proprietà del punto: il clic sulla traccia apre la stessa scheda.
        features.append({'type': 'Feature', 'properties': by_id.get(r['document_id'], {'id': r['document_id']}), 'geometry': {'type': 'MultiLineString', 'coordinates': lines}})
        print('tracce', tracks, flush=True)
    fc = {
        'type': 'FeatureCollection',
        'source': 'Camptocamp.org, itinerari collaborativi (testo CC BY-SA 3.0, coordinate CC BY-SA 3.0 e ODbL)',
        # Licenze: la copia si ridistribuisce con il sito, quindi va con autori e licenze (CC BY-SA 3.0, ODbL).
        **LICENSE,
        'fetched': time.strftime('%Y-%m-%d'),
        'bbox3857': BBOX,
        'features': features,
    }
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(fc, f, ensure_ascii=False, separators=(',', ':'))
    print('scritti', len(features) - tracks, 'itinerari e', tracks, 'tracce in', out, flush=True)


if __name__ == '__main__':
    main()
