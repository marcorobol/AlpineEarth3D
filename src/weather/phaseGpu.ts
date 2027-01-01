/**
 * Le tessere del tempo significativo disegnate dalla scheda grafica (WebGL2): le stesse regole di phaseTiles.ts e
 * significant.ts e la stessa interpolazione della libreria, ma il cambio d'ora carica solo le griglie del modello.
 * Vale per le griglie regolari in latitudine e longitudine; altrimenti, o senza WebGL2, disegna la CPU.
 */
import { LOW_CLOUD, STORM_CAPE, WEATHER_RGBA, CLASS, WET_MM, MODERATE_MM, HEAVY_MM } from './significant';

export const GPU_FIELDS = ['rain', 'snow', 'snowline', 'cloud', 'low', 'cape', 'code'] as const;

/** Le griglie di un istante, righe da sud. */
export interface PhaseRaster {
  lonMin: number;
  latMin: number;
  dx: number;
  dy: number;
  nx: number;
  ny: number;
  layers: Partial<Record<(typeof GPU_FIELDS)[number], Float32Array>>;
}

export interface Dot {
  fill: [number, number, number, number];
  rim: [number, number, number, number];
  step: number;
  radius: number;
}

export interface TileView {
  key: string;
  heights: Float32Array;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** Origine della tessera in pixel della tela dall'origine del mondo. */
  originX: number;
  originY: number;
  /** Pixel dello schermo per pixel della tela. */
  scale: number;
}

export interface GpuOptions {
  /** Lato delle quote e lato della tela. */
  size: number;
  out: number;
  /** Ogni tanti pixel si legge la quota neve. */
  step: number;
  mixM: number;
  /** Nubi basse, nebbia, nebbia gelata. */
  dots: [Dot, Dot, Dot];
}

/** Al posto di NaN, che negli shader non è affidabile. */
const MISSING = -1e30;

const VERTEX = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

/** Comune ai due passaggi: lettura delle griglie come la libreria (bilineare, a triangolo se manca un solo punto). */
const common = (): string => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
const float MISS = -1e30;
uniform sampler2D u_rain, u_snow, u_snowline, u_cloud, u_low, u_cape, u_code;
uniform bool u_has[7];
uniform ivec2 u_grid;
/** Colonna = x + y * (pixel / lato); riga dalla latitudine: z = latitudine della prima riga, w = passo. */
uniform vec4 u_map;
/** Mercatore: y del bordo alto e altezza della tessera, divise per il raggio. */
uniform vec2 u_merc;
out vec4 color;

bool miss(float v) { return v < -1e29; }

vec2 gridAt(vec2 p) {
  float lat = degrees(2.0 * atan(exp(u_merc.x - p.y * u_merc.y)) - 1.5707963267948966);
  return vec2(u_map.x + p.x * u_map.y, (lat - u_map.z) / u_map.w);
}
bool outside(vec2 g) { return g.x < 0.0 || g.y < 0.0 || g.x >= float(u_grid.x) || g.y >= float(u_grid.y); }

float linear(sampler2D t, bool has, vec2 g) {
  if (!has || outside(g)) return MISS;
  ivec2 i = ivec2(floor(g));
  if (i.x + 1 >= u_grid.x || i.y + 1 >= u_grid.y) return MISS;
  float x = fract(g.x), y = fract(g.y);
  float a = texelFetch(t, i, 0).r, b = texelFetch(t, i + ivec2(1, 0), 0).r, c = texelFetch(t, i + ivec2(0, 1), 0).r, d = texelFetch(t, i + ivec2(1, 1), 0).r;
  float wa = (1.0 - x) * (1.0 - y), wb = x * (1.0 - y), wc = (1.0 - x) * y, wd = x * y;
  bool na = miss(a), nb = miss(b), nc = miss(c), nd = miss(d);
  int n = int(na) + int(nb) + int(nc) + int(nd);
  if (n == 0) return a * wa + b * wb + c * wc + d * wd;
  if (n > 1) return MISS;
  if (na) return x + y < 1.0 ? MISS : (b * wb + c * wc + d * wd) / (wb + wc + wd);
  if (nb) return x - y > 0.0 ? MISS : (a * wa + c * wc + d * wd) / (wa + wc + wd);
  if (nc) return x - y < 0.0 ? MISS : (a * wa + b * wb + d * wd) / (wa + wb + wd);
  return x + y > 1.0 ? MISS : (a * wa + b * wb + c * wc) / (wa + wb + wc);
}

/** Codice del tempo: nebbia sfumata come presenza, il resto della cella più vicina (smoothCode). */
float codeAt(vec2 g) {
  if (!u_has[6] || outside(g)) return MISS;
  ivec2 i = ivec2(floor(g));
  if (i.x + 1 < u_grid.x && i.y + 1 < u_grid.y) {
    float x = fract(g.x), y = fract(g.y);
    vec4 v = vec4(texelFetch(u_code, i, 0).r, texelFetch(u_code, i + ivec2(1, 0), 0).r, texelFetch(u_code, i + ivec2(0, 1), 0).r, texelFetch(u_code, i + ivec2(1, 1), 0).r);
    vec4 w = vec4((1.0 - x) * (1.0 - y), x * (1.0 - y), (1.0 - x) * y, x * y);
    if (dot(vec4(equal(v, vec4(48.0))), w) > 0.5) return 48.0;
    if (dot(vec4(equal(v, vec4(45.0))), w) > 0.5) return 45.0;
  }
  float c = texelFetch(u_code, min(ivec2(floor(g + 0.5)), u_grid - 1), 0).r;
  return c == 45.0 || c == 48.0 ? 0.0 : c;
}
`;

/** Primo passaggio, alla risoluzione delle quote: colore di fondo (paint). */
const colors = (o: GpuOptions): string => `${common()}
uniform sampler2D u_height;
uniform vec4 u_colors[${WEATHER_RGBA.length}];

float strength(float mm) { return mm >= ${f(HEAVY_MM)} ? 2.0 : mm >= ${f(MODERATE_MM)} ? 1.0 : 0.0; }

// Come paint: le nubi basse non colorano il fondo, sono puntini.
float weather(float rain, float cloud, float snow, float code, float cape) {
  if (code >= 95.0) return ${f(CLASS.storm)} + (code >= 96.0 ? 1.0 : 0.0);
  if (miss(code) && cape >= ${f(STORM_CAPE)} && rain >= ${f(MODERATE_MM)}) return ${f(CLASS.storm)};
  if (code == 56.0 || code == 66.0) return ${f(CLASS.ice)};
  if (code == 57.0 || code == 67.0) return ${f(CLASS.ice + 1)};
  if (rain >= ${f(WET_MM)}) {
    float share = miss(snow) ? (code >= 71.0 && code <= 86.0 && code != 80.0 && code != 81.0 && code != 82.0 ? 1.0 : 0.0) : snow / rain;
    if (share >= 0.8) return ${f(CLASS.snow)} + strength(rain);
    if (share >= 0.2) return ${f(CLASS.mixed)} + (rain >= ${f(MODERATE_MM)} ? 1.0 : 0.0);
    return ${f(CLASS.rain)} + strength(rain);
  }
  if (code == 45.0) return ${f(CLASS.fog)};
  if (code == 48.0) return ${f(CLASS.freezingFog)};
  return miss(cloud) ? -1.0 : clamp(floor(cloud / 10.0), 0.0, 9.0);
}

/** La quota neve sul reticolo rado, sfumata tra i quattro angoli. */
float snowlineAt(ivec2 p) {
  ivec2 corner = p / ${o.step};
  vec2 t = vec2(p - corner * ${o.step}) / ${f(o.step)};
  float v[4];
  for (int k = 0; k < 4; k++) {
    ivec2 q = (corner + ivec2(k & 1, k >> 1)) * ${o.step};
    v[k] = linear(u_snowline, u_has[2], gridAt((vec2(q) + 0.5) / ${f(o.size)}));
    if (miss(v[k])) return MISS;
  }
  return mix(mix(v[0], v[1], t.x), mix(v[2], v[3], t.x), t.y);
}

void main() {
  // La riga 0 della tessera è quella alta, cioè la prima riga della trama.
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 g = gridAt((vec2(p) + 0.5) / ${f(o.size)});
  float rain = linear(u_rain, u_has[0], g);
  if (rain >= ${f(WET_MM / 2)}) rain = max(rain, ${f(WET_MM)});
  float height = texelFetch(u_height, p, 0).r;
  float line = snowlineAt(p);
  float share = miss(line) || miss(height) ? -1.0 : height > line + ${f(o.mixM)} ? 1.0 : height < line - ${f(o.mixM)} ? 0.0 : 0.5;
  float snow = share < 0.0 ? linear(u_snow, u_has[1], g) : miss(rain) ? MISS : rain * share;
  float code = codeAt(g);
  if (code == 45.0 || code == 48.0) code = 0.0;
  float c = weather(rain, linear(u_cloud, u_has[3], g), snow, code, linear(u_cape, u_has[5], g));
  color = c < 0.0 ? vec4(0.0) : vec4(u_colors[int(c)].rgb, 1.0) * u_colors[int(c)].a;
}`;

/** Secondo passaggio, sulla tela: il fondo ingrandito e sopra i puntini (paintDots). */
const dots = (o: GpuOptions): string => `${common()}
uniform sampler2D u_base;
uniform vec4 u_fill[3], u_rim[3];
/** Per tipo: passo e raggio del reticolo, fase x e y dall'origine del mondo. */
uniform vec4 u_dot[3];
uniform float u_scale;

void main() {
  vec2 p = vec2(gl_FragCoord.x, ${f(o.out)} - gl_FragCoord.y);
  vec4 c = texture(u_base, p / ${f(o.out)});
  for (int k = 0; k < 3; k++) {
    float period = u_dot[k].x, radius = u_dot[k].y;
    for (int j = 0; j < 2; j++) {
      float offset = period * (j == 0 ? 0.25 : 0.75);
      vec2 center = offset + floor((p + u_dot[k].zw - offset) / period + 0.5) * period - u_dot[k].zw;
      float d = distance(p, center);
      float outer = clamp(radius + 0.65 / u_scale - d + 0.5, 0.0, 1.0);
      if (outer <= 0.0) continue;
      vec2 g = gridAt(center / ${f(o.out)});
      float code = codeAt(g);
      int kind = code == 45.0 ? 1 : code == 48.0 ? 2 : linear(u_low, u_has[4], g) >= ${f(LOW_CLOUD)} ? 0 : -1;
      if (kind != k) continue;
      float inner = clamp(radius - d + 0.5, 0.0, 1.0);
      vec4 rim = vec4(u_rim[k].rgb, 1.0) * u_rim[k].a * outer * (1.0 - inner);
      vec4 dotColor = vec4(u_fill[k].rgb, 1.0) * u_fill[k].a * inner + rim;
      c = dotColor + c * (1.0 - dotColor.a);
    }
  }
  color = c;
}`;

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);

export interface PhaseGpu {
  /** La tessera, o null se la scheda grafica non può (contesto perso, griglia troppo grande). */
  draw(raster: PhaseRaster, tile: TileView): ImageBitmap | null;
}

/** Null senza WebGL2 o se gli shader non si compilano. */
export function createPhaseGpu(o: GpuOptions): PhaseGpu | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(o.out, o.out);
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  const program = (source: string): WebGLProgram | null => {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      gl.attachShader(p, shader);
    }
    gl.linkProgram(p);
    if (gl.getProgramParameter(p, gl.LINK_STATUS)) return p;
    console.warn('tempo significativo: shader non validi', gl.getProgramInfoLog(p), gl.getAttachedShaders(p)?.map((s) => gl.getShaderInfoLog(s)));
    return null;
  };
  const first = program(colors(o));
  const second = program(dots(o));
  if (!first || !second) return null;

  const texture = (unit: number, filter: number): WebGLTexture => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const floats = (unit: number, data: Float32Array, width: number, height: number): void => {
    const clean = new Float32Array(data.length);
    for (let i = 0; i < data.length; i++) clean[i] = Number.isFinite(data[i]) ? data[i] : MISSING;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, clean);
  };

  // Unità: 0–6 le griglie, 7 le quote, 8 il fondo.
  GPU_FIELDS.forEach((_, unit) => texture(unit, gl.NEAREST));
  const base = texture(8, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, o.size, o.size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, base, 0);
  /** Quote già caricate, le ultime usate in coda. */
  const heights = new Map<string, WebGLTexture>();
  let loaded: PhaseRaster | null = null;

  const uniforms = (p: WebGLProgram) => (name: string): WebGLUniformLocation | null => gl.getUniformLocation(p, name);
  for (const p of [first, second]) {
    gl.useProgram(p);
    const at = uniforms(p);
    GPU_FIELDS.forEach((name, unit) => gl.uniform1i(at(`u_${name}`), unit));
  }
  gl.useProgram(first);
  gl.uniform1i(uniforms(first)('u_height'), 7);
  gl.uniform4fv(uniforms(first)('u_colors'), WEATHER_RGBA.flatMap(([r, g, b, a]) => [r / 255, g / 255, b / 255, a]));
  gl.useProgram(second);
  gl.uniform1i(uniforms(second)('u_base'), 8);
  gl.uniform4fv(uniforms(second)('u_fill'), o.dots.flatMap((d) => d.fill));
  gl.uniform4fv(uniforms(second)('u_rim'), o.dots.flatMap((d) => d.rim));

  return {
    draw(raster, tile) {
      if (gl.isContextLost() || raster.nx > maxSize || raster.ny > maxSize) return null;
      if (raster !== loaded) {
        GPU_FIELDS.forEach((name, unit) => {
          const data = raster.layers[name];
          if (data) floats(unit, data, raster.nx, raster.ny);
        });
        loaded = raster;
      }
      let height = heights.get(tile.key);
      heights.delete(tile.key);
      if (!height) {
        height = texture(7, gl.NEAREST);
        floats(7, tile.heights, o.size, o.size);
        if (heights.size >= 64) {
          const [oldest, t] = heights.entries().next().value!;
          gl.deleteTexture(t);
          heights.delete(oldest);
        }
      }
      heights.set(tile.key, height);
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, height);

      const b = tile.bounds;
      const R = 6378137;
      const deg = 180 / Math.PI;
      const has = GPU_FIELDS.map((name) => (raster.layers[name] ? 1 : 0));
      const place = (p: WebGLProgram): void => {
        gl.useProgram(p);
        const at = uniforms(p);
        gl.uniform1iv(at('u_has'), has);
        gl.uniform2i(at('u_grid'), raster.nx, raster.ny);
        // Longitudine lineare nella tessera: colonne calcolate qui, in doppia precisione.
        gl.uniform4f(at('u_map'), ((b.minX / R) * deg - raster.lonMin) / raster.dx, (((b.maxX - b.minX) / R) * deg) / raster.dx, raster.latMin, raster.dy);
        gl.uniform2f(at('u_merc'), b.maxY / R, (b.maxY - b.minY) / R);
      };

      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      // La trama del fondo non si può leggere mentre ci si scrive.
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.viewport(0, 0, o.size, o.size);
      place(first);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, base);
      gl.viewport(0, 0, o.out, o.out);
      place(second);
      const at = uniforms(second);
      gl.uniform1f(at('u_scale'), tile.scale);
      gl.uniform4fv(
        at('u_dot'),
        o.dots.flatMap((d) => {
          const period = d.step / tile.scale;
          return [period, d.radius / tile.scale, tile.originX % period, tile.originY % period];
        }),
      );
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas.transferToImageBitmap();
    },
  };
}
