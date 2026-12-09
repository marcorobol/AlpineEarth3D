"""
Tiene di un GeoJSON a righe (scripts/osm/extract_trails.py) solo le linee con almeno un punto nel riquadro.
Serve per Lyngen: la richiesta Overpass porta anche le vie lontane dei percorsi lunghi che passano di lì.

    python3 -I scripts/osm/clip_bbox.py data/work/trails-lyngen.geojsonl data/work/trails-lyngen-box.geojsonl 19.3 69.2 20.9 70.1
"""

import json
import sys


def main():
    src, out = sys.argv[1], sys.argv[2]
    w, s, e, n = (float(v) for v in sys.argv[3:7])
    kept = dropped = 0
    with open(src, encoding='utf-8') as f, open(out, 'w', encoding='utf-8') as o:
        for line in f:
            coords = json.loads(line)['geometry']['coordinates']
            if any(w <= x <= e and s <= y <= n for x, y in coords):
                o.write(line)
                kept += 1
            else:
                dropped += 1
    print('tenute', kept, 'fuori dal riquadro', dropped)


if __name__ == '__main__':
    main()
