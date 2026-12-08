"""
Estrae da un file OpenStreetMap (.osm.pbf, es. l'estratto Geofabrik Nord-Est) solo cio' che serve allo strato
"sentieri": sentieri e forestali con difficolta', percorsi numerati (escursionismo, MTB, bici), ferrate, piste da sci
e itinerari di scialpinismo. Scrive GeoJSON a righe (una Feature per riga), da trasformare in tessere vettoriali con
scripts/build-trail-tiles.ts.

    python3 scripts/osm/extract_trails.py data/raw/osm/nord-est-latest.osm.pbf data/work/trails.geojsonl

Richiede pyosmium (pip install osmium). Due passate: prima le relazioni (per sapere a quali percorsi appartiene
ogni tratto), poi le vie con le coordinate dei nodi.
"""

import json
import sys

import osmium

TRAIL_HIGHWAYS = {'path', 'footway', 'track', 'bridleway', 'steps', 'via_ferrata', 'cycleway'}
# Scala SAC/CAI: T1 escursionistico ... T6 alpinistico difficile.
SAC = {
    'hiking': 1,
    'mountain_hiking': 2,
    'demanding_mountain_hiking': 3,
    'alpine_hiking': 4,
    'demanding_alpine_hiking': 5,
    'difficult_alpine_hiking': 6,
}
NETWORK_RANK = {'iwn': 4, 'nwn': 3, 'rwn': 2, 'lwn': 1}
ROUTE_KINDS = {'hiking': 'hk', 'foot': 'hk', 'mtb': 'mtb', 'bicycle': 'bike', 'ski': 'ski', 'piste': 'ski'}


def clean(v, n=60):
    return v.strip()[:n] if v else None


class Relations(osmium.SimpleHandler):
    """Prima passata: per ogni via, i percorsi di cui fa parte."""

    def __init__(self):
        super().__init__()
        self.member_routes = {}  # way id -> list of (kind, ref, name, network, colour)
        self.count = {}

    def relation(self, r):
        t = r.tags
        if t.get('type') not in ('route', 'superroute'):
            return
        kind = ROUTE_KINDS.get(t.get('route', ''))
        if not kind:
            return
        info = (kind, clean(t.get('ref'), 20), clean(t.get('name')), t.get('network'), clean(t.get('colour'), 20))
        self.count[kind] = self.count.get(kind, 0) + 1
        for m in r.members:
            if m.type == 'w':
                self.member_routes.setdefault(m.ref, []).append(info)


class Ways(osmium.SimpleHandler):
    def __init__(self, member_routes, out):
        super().__init__()
        self.routes = member_routes
        self.out = out
        self.factory = osmium.geom.GeoJSONFactory()
        self.written = {'trail': 0, 'piste': 0}

    def emit(self, layer, w, props):
        try:
            geom = self.factory.create_linestring(w)
        except Exception:  # nodi mancanti ai bordi dell'estratto
            return
        # Solo i valori assenti: mtb:scale=0 (facile) e' un dato.
        props = {k: v for k, v in props.items() if v is not None and v != ''}
        self.out.write(json.dumps({'type': 'Feature', 'properties': {'layer': layer, **props}, 'geometry': json.loads(geom)}, ensure_ascii=False, separators=(',', ':')) + '\n')
        self.written[layer] += 1

    def way(self, w):
        t = w.tags
        hw = t.get('highway')
        routes = self.routes.get(w.id, [])
        piste = t.get('piste:type')

        if piste and not (w.is_closed() and t.get('area') == 'yes'):
            self.emit('piste', w, {
                'type': piste,
                'diff': t.get('piste:difficulty'),
                'name': clean(t.get('piste:name') or t.get('name')),
                'ref': clean(t.get('piste:ref') or t.get('ref'), 20),
            })

        if hw not in TRAIL_HIGHWAYS and not routes:
            return
        if hw is None and not routes:
            return

        def refs(kind):
            rs = sorted({r[1] for r in routes if r[0] == kind and r[1]})
            return ';'.join(rs) or None

        hiking = [r for r in routes if r[0] == 'hk']
        best = max(hiking, key=lambda r: NETWORK_RANK.get(r[3] or '', 0), default=None)
        long = next((r for r in sorted(hiking, key=lambda r: -NETWORK_RANK.get(r[3] or '', 0)) if NETWORK_RANK.get(r[3] or '', 0) >= 2), None)
        ferrata = hw == 'via_ferrata' or t.get('via_ferrata_scale') is not None or t.get('climbing') == 'via_ferrata'
        self.emit('trail', w, {
            'hw': hw or 'other',
            'sac': SAC.get(t.get('sac_scale', '')),
            'mtb': int(t['mtb:scale'][0]) if t.get('mtb:scale', '')[:1].isdigit() else None,
            'vis': t.get('trail_visibility'),
            'ferrata': 1 if ferrata else None,
            'vf': t.get('via_ferrata_scale'),
            'name': clean(t.get('name')),
            'hk': refs('hk'),
            'net': best[3] if best else None,
            'long': (long[1] or long[2]) if long else None,
            'mtbr': refs('mtb'),
            'bike': refs('bike'),
            'skir': refs('ski'),
        })


def main():
    src, dst = sys.argv[1], sys.argv[2]
    rel = Relations()
    rel.apply_file(src)
    print('percorsi per tipo:', rel.count, '- vie in percorsi:', len(rel.member_routes), flush=True)
    with open(dst, 'w', encoding='utf-8') as out:
        ways = Ways(rel.member_routes, out)
        ways.apply_file(src, locations=True, idx='flex_mem')
    print('scritte:', ways.written, flush=True)


if __name__ == '__main__':
    main()
