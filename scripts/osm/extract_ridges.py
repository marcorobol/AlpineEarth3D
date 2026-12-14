"""
Estrae da un estratto OpenStreetMap (.osm.pbf, es. Geofabrik `europe/alps`) le creste con nome (`natural=arete` e
`natural=ridge`) come GeoJSON a righe, e conta le relazioni `route=mountaineering|alpine` (solo per sapere quanto
sono presenti: non si disegnano). Dati © contributori OpenStreetMap, ODbL 1.0.

    /tmp/osmvenv/bin/python -I scripts/osm/extract_ridges.py data/raw/osm/alps-latest.osm.pbf data/work/ridges-alps.geojsonl
"""

import json
import sys

import osmium

NAME_KEYS = ('name', 'name:it', 'name:de', 'name:fr', 'name:en', 'name:sl')


class Ridges(osmium.SimpleHandler):
    def __init__(self, out):
        super().__init__()
        self.out = out
        self.kept = 0
        self.skipped_noname = 0
        self.skipped_admin = 0
        self.routes = {}

    def way(self, w):
        nat = w.tags.get('natural')
        if nat not in ('arete', 'ridge'):
            return
        if w.tags.get('boundary') or w.tags.get('admin_level'):
            self.skipped_admin += 1  # etichetta sbagliata: confini amministrativi con natural=ridge
            return
        names = {k: w.tags[k][:80] for k in NAME_KEYS if k in w.tags}
        if not names:
            self.skipped_noname += 1
            return
        try:
            coords = [[round(n.lon, 5), round(n.lat, 5)] for n in w.nodes]
        except osmium.InvalidLocationError:
            return
        if len(coords) < 2:
            return
        props = {'kind': nat, **names}
        if 'ele' in w.tags:
            props['ele'] = w.tags['ele'][:10]
        self.out.write(json.dumps({'type': 'Feature', 'properties': props, 'geometry': {'type': 'LineString', 'coordinates': coords}}, ensure_ascii=False) + '\n')
        self.kept += 1

    def relation(self, r):
        if r.tags.get('type') == 'route' and r.tags.get('route') in ('mountaineering', 'alpine'):
            k = r.tags['route']
            self.routes[k] = self.routes.get(k, 0) + 1


def main():
    src, dst = sys.argv[1:3]
    with open(dst, 'w', encoding='utf-8') as out:
        h = Ridges(out)
        h.apply_file(src, locations=True, idx='flex_mem')
    print(f'creste con nome: {h.kept}; senza nome: {h.skipped_noname}; confini mal etichettati: {h.skipped_admin}; relazioni route: {h.routes}')


if __name__ == '__main__':
    main()
