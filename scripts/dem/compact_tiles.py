"""
Formato compatto delle tessere Terrarium (DSM e DTM Trentino): quote arrotondate a 10 cm e WebP senza perdita.
Misurato (SOURCES.md, 2026-12-08): il DSM z16 scende al 44,5% del PNG, errore massimo 0,05 m.

  python -I scripts/dem/compact_tiles.py <cartella PNG z/x/y.png> <cartella di uscita z/x/y.webp> [processi]

Alfa 0 (nessun dato) resta alfa 0 con RGB a zero. Riprende da dove si era fermato (salta i file già scritti).
Copia metadata.json. Richiede Pillow e numpy (es. il venv /tmp/osmvenv usato per i sentieri).
"""
import io
import os
import shutil
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image

STEP_M = 0.1


def compact(png: bytes) -> bytes:
    a = np.asarray(Image.open(io.BytesIO(png)).convert('RGBA')).astype(np.int64)
    h = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    h = np.round(h / STEP_M) * STEP_M
    v = np.round((h + 32768) * 256).astype(np.int64)
    out = np.stack([(v >> 16) & 255, (v >> 8) & 255, v & 255, a[..., 3]], -1).astype(np.uint8)
    out[a[..., 3] == 0] = 0
    b = io.BytesIO()
    Image.fromarray(out, 'RGBA').save(b, 'WEBP', lossless=True, method=6, exact=True)
    return b.getvalue()


def job(args):
    src, dst = args
    if os.path.exists(dst):
        return os.path.getsize(src), os.path.getsize(dst)
    with open(src, 'rb') as f:
        data = compact(f.read())
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, dst)
    return os.path.getsize(src), len(data)


def main():
    src_dir, out_dir = sys.argv[1], sys.argv[2]
    procs = int(sys.argv[3]) if len(sys.argv) > 3 else max(1, (os.cpu_count() or 2) - 2)
    jobs = []
    for z in sorted(d for d in os.listdir(src_dir) if d.isdigit()):
        for root, _, files in os.walk(os.path.join(src_dir, z)):
            for f in files:
                if f.endswith('.png'):
                    rel = os.path.relpath(os.path.join(root, f), src_dir)
                    jobs.append((os.path.join(src_dir, rel), os.path.join(out_dir, rel[:-4] + '.webp')))
    os.makedirs(out_dir, exist_ok=True)
    if os.path.exists(os.path.join(src_dir, 'metadata.json')):
        shutil.copy(os.path.join(src_dir, 'metadata.json'), os.path.join(out_dir, 'metadata.json'))
    tot_in = tot_out = 0
    with Pool(procs) as pool:
        for i, (a, b) in enumerate(pool.imap_unordered(job, jobs, chunksize=64), 1):
            tot_in += a
            tot_out += b
            if i % 5000 == 0 or i == len(jobs):
                print(f'{i}/{len(jobs)} tessere: {tot_in / 1e9:.2f} GB PNG -> {tot_out / 1e9:.2f} GB WebP ({100 * tot_out / tot_in:.1f}%)', flush=True)


if __name__ == '__main__':
    main()
