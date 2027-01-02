/** Passaggi intermedi tra due ore del modello, per l'animazione del tempo significativo. */

/** Il codice del tempo non si media: è quello dell'ora più vicina. */
const CATEGORIES = new Set(['weather_code']);

/** Le griglie a una frazione `t` (0–1) tra due istanti; dove un dato manca in uno, vale l'altro. */
export function blendValues(a: ReadonlyMap<string, Float32Array>, b: ReadonlyMap<string, Float32Array>, t: number): Map<string, Float32Array> {
  return new Map(
    [...a].map(([name, from]) => {
      const to = b.get(name);
      if (!to || to.length !== from.length) return [name, from];
      if (CATEGORIES.has(name)) return [name, t < 0.5 ? from : to];
      const out = new Float32Array(from.length);
      for (let i = 0; i < out.length; i++) {
        const x = from[i];
        const y = to[i];
        out[i] = Number.isNaN(x) ? y : Number.isNaN(y) ? x : x + (y - x) * t;
      }
      return [name, out];
    }),
  );
}
