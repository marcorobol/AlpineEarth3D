"""
Copia statica degli itinerari di scialpinismo di Camptocamp.org (contenuto collaborativo: testo CC BY-SA 3.0,
coordinate CC BY-SA e ODbL; vedi SOURCES.md) sulle Alpi e a Lyngen, come GeoJSON a righe (una Feature per riga)
da trasformare in tessere con scripts/build-c2c-tiles.ts. Un punto per itinerario e, dove l'itinerario ha la
traccia, una linea semplificata.

    python3 -I scripts/c2c/fetch_skitours.py data/raw/c2c data/work/c2c-skitours.geojsonl [--cache-only]
    python3 -I scripts/c2c/fetch_skitours.py data/raw/c2c-alpine data/work/c2c-alpine.geojsonl --act mountain_climbing

Con `--act mountain_climbing` (alpinismo, 2026-12-14) gli stessi riquadri e la stessa procedura, con le difficoltà
alpinistiche al posto di quelle sciistiche; la cache va in una cartella diversa. Solo ciò che Camptocamp ha: punto e,
dove c'è, la traccia (nessuna geometria inventata).

Con --cache-only non fa richieste: scrive il file con ciò che è già nella cache (utile per un archivio parziale
mentre lo scarico è in corso, o per rifarlo dopo modifiche allo script).

Solo libreria standard. Richieste in sequenza con una pausa: l'elenco a pagine da 100 per ogni riquadro, poi una
richiesta per ogni itinerario con traccia. Riprendibile: elenchi e tracce restano nella cartella di cache (primo
argomento) e non si richiedono di nuovo. Aggiornamento manuale: svuotare la cache, rieseguire e ripubblicare.
"""

import json
import math
import os
import sys
import time
import urllib.request

API = 'https://api.camptocamp.org'
# Riquadri in lon/lat (ovest, sud, est, nord). Le Alpi a fasce di 1,5° di longitudine: l'API non pagina oltre
# 10.000 risultati per richiesta e sulle Alpi intere sono ~15.700.
AREAS = {f'alpi-{i}': (5.0 + 1.5 * i, 43.7, min(16.5, 5.0 + 1.5 * (i + 1)), 48.3) for i in range(8)}
AREAS['lyngen'] = (19.3, 69.2, 20.9, 70.1)
PAUSE_S = 1.5
# Tolleranza della semplificazione in metri Mercatore (~10 m al suolo a 46° N).
SIMPLIFY_M = 15
UA = {'User-Agent': 'alpine-earth-3d (uso personale, copia statica)'}


def get(path):
    req = urllib.request.Request(API + path, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def merc(lon, lat):
    return round(math.radians(lon) * 6378137), round(math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137)


def bbox3857(b):
    return ','.join(str(v) for v in (*merc(b[0], b[1]), *merc(b[2], b[3])))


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


ACT = 'skitouring'
RATINGS = ('global_rating', 'rock_free_rating', 'rock_required_rating', 'ice_rating', 'mixed_rating', 'aid_rating', 'engagement_rating', 'risk_rating', 'equipment_rating', 'exposition_rock_rating')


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
    if ACT != 'skitouring':
        for k in ('ski', 'lab', 'exp'):
            p.pop(k, None)
        p['dd'] = r.get('height_diff_difficulties')
        p['act'] = ' '.join(r.get('activities') or []) or None
        for k in RATINGS:
            p[k] = r.get(k)
    return {k: v for k, v in p.items() if v is not None and v != ''}


LICENSE = {
    "license": "Testo e dati CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/), coordinate anche ODbL 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). Questa copia ridotta resta sotto le stesse licenze.",
    "authors": "Contributori di Camptocamp.org: autori e cronologia di ogni itinerario su https://www.camptocamp.org/routes/<id> (proprietà id).",
    "licenseInfo": "https://www.camptocamp.org/articles/106728",
    "changes": "Solo l'attività richiesta (scialpinismo o alpinismo) nei riquadri dello script (Alpi e Lyngen); campi scelti; tracce semplificate a 15 m (Douglas-Peucker); coordinate in lon/lat. Script: scripts/c2c/fetch_skitours.py",
}


def cached_list(cache, name, b, cache_only=False):
    path = os.path.join(cache, f'list-{name}.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    if cache_only:
        print(name, 'elenco assente nella cache', flush=True)
        return []
    routes, off = [], 0
    while True:
        d = get(f'/routes?act={ACT}&bbox={bbox3857(b)}&limit=100&offset={off}&pl=it')
        routes += d['documents']
        off += 100
        print(name, 'elenco', len(routes), 'di', d['total'], flush=True)
        if not d['documents'] or off >= d['total']:
            break
        time.sleep(PAUSE_S)
    with open(path + '.tmp', 'w', encoding='utf-8') as f:
        json.dump(routes, f, ensure_ascii=False)
    os.replace(path + '.tmp', path)
    time.sleep(PAUSE_S)
    return routes


def main():
    global ACT
    if '--act' in sys.argv:
        ACT = sys.argv[sys.argv.index('--act') + 1]
    cache, out = sys.argv[1], sys.argv[2]
    cache_only = '--cache-only' in sys.argv[3:]
    os.makedirs(cache, exist_ok=True)
    routes = {}
    for name, b in AREAS.items():
        for r in cached_list(cache, name, b, cache_only):
            routes[r['document_id']] = r
    print('itinerari distinti', len(routes), flush=True)
    # Tracce già scaricate: una riga per itinerario, {"id": ..., "geom": "..."} (geom vuoto se assente).
    tracks_path = os.path.join(cache, 'tracks.jsonl')
    details = {}
    if os.path.exists(tracks_path):
        with open(tracks_path, encoding='utf-8') as f:
            for line in f:
                try:
                    d = json.loads(line)
                except ValueError:
                    continue  # riga a metà (scarico in corso o interrotto): si riscarica
                details[d['id']] = d['geom']
    todo = [] if cache_only else [i for i, r in routes.items() if (r.get('geometry') or {}).get('has_geom_detail') and i not in details]
    print('tracce in cache', len(details), 'da scaricare', len(todo), flush=True)
    with open(tracks_path, 'a', encoding='utf-8') as f:
        for n, i in enumerate(todo, 1):
            time.sleep(PAUSE_S)
            try:
                geom = (get(f'/routes/{i}').get('geometry') or {}).get('geom_detail') or ''
            except Exception as e:  # noqa: BLE001 - si riprova alla prossima esecuzione
                print('errore', i, e, flush=True)
                continue
            details[i] = geom
            f.write(json.dumps({'id': i, 'geom': geom}) + '\n')
            f.flush()
            if n % 50 == 0:
                print('tracce', n, 'di', len(todo), flush=True)
    points = tracks = 0
    with open(out, 'w', encoding='utf-8') as f:
        for i, r in routes.items():
            g = r.get('geometry') or {}
            if not g.get('geom'):
                continue
            p = props(r)
            x, y = json.loads(g['geom'])['coordinates'][:2]
            lines = []
            if details.get(i):
                gd = json.loads(details[i])
                parts = gd['coordinates'] if gd['type'] == 'MultiLineString' else [gd['coordinates']]
                lines = [[lonlat(*q[:2]) for q in rdp(part, SIMPLIFY_M)] for part in parts if len(part) >= 2]
            p['track'] = 1 if lines else 0
            f.write(json.dumps({'type': 'Feature', 'properties': {**p, 'layer': 'point'}, 'geometry': {'type': 'Point', 'coordinates': lonlat(x, y)}}, ensure_ascii=False, separators=(',', ':')) + '\n')
            points += 1
            if lines:
                # Stesse proprietà del punto: il clic sulla traccia apre la stessa scheda.
                f.write(json.dumps({'type': 'Feature', 'properties': {**p, 'layer': 'track'}, 'geometry': {'type': 'MultiLineString', 'coordinates': lines}}, ensure_ascii=False, separators=(',', ':')) + '\n')
                tracks += 1
    with open(out + '.license.json', 'w', encoding='utf-8') as f:
        json.dump({'source': 'Camptocamp.org, itinerari collaborativi (testo CC BY-SA 3.0, coordinate CC BY-SA 3.0 e ODbL)', **LICENSE, 'fetched': time.strftime('%Y-%m-%d'), 'areas': AREAS}, f, ensure_ascii=False, indent=1)
    print('scritti', points, 'itinerari e', tracks, 'tracce in', out, flush=True)


if __name__ == '__main__':
    main()
