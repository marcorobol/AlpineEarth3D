import * as maplibregl from 'maplibre-gl';

/**
 * Pioggia prevista come volume sopra il terreno (strato WebGL di MapLibre): una colonna per cella della griglia, dal
 * suolo a una quota fissa. Lungo lo sguardo le colonne si sommano; dall'alto resta un quadrato per cella, come in una
 * carta meteo. Il raggio di ogni pixel si ferma sul terreno (griglia di quote propria), quindi le montagne nascondono
 * la pioggia che sta dietro.
 */

export interface RainField {
  /** Centro della griglia. */
  lng: number;
  lat: number;
  /** Celle per lato e lato di una cella (m). */
  n: number;
  cellM: number;
  /** n×n, da nord a sud e da ovest a est: mm/h e 1 se neve. */
  mmh: Float32Array;
  snow: Uint8Array;
  /** Quota della sommità delle colonne (m). */
  top: number;
  /** Quote (m) su una griglia m×m che copre HEIGHTS_SPAN volte il lato della griglia, stesso ordine. */
  heights: Float32Array;
  m: number;
}

export const HEIGHTS_SPAN = 3;
/** Intensità oltre la quale l'opacità non cresce più (mm/h). */
const MAX_MMH = 12;

/** Opacità di una colonna vista dall'alto: cresce in fretta con la pioggia debole, poi poco. 0 se non piove. */
export function topOpacity(mmh: number): number {
  return mmh < 0.1 ? 0 : 0.18 + 0.6 * Math.sqrt(Math.min(mmh, MAX_MMH) / MAX_MMH);
}

const VERT = `#version 300 es
out vec2 v_ndc;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  v_ndc = p;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

// Coordinate locali: metri, x a est, y a sud, z = quota; origine al centro della griglia.
const FRAG = `#version 300 es
precision highp float;
in vec2 v_ndc;
out vec4 color;
uniform mat4 u_inv;
uniform sampler2D u_cells;   // r: opacità dall'alto, g: neve
uniform sampler2D u_heights; // quota in metri
uniform float u_half;        // semilato della griglia
uniform float u_top;
uniform float u_streaks;

float ground(vec2 p) {
  vec2 uv = p / (u_half * ${HEIGHTS_SPAN}.0 * 2.0) + 0.5;
  ivec2 s = textureSize(u_heights, 0);
  vec2 q = clamp(uv * vec2(s) - 0.5, vec2(0.0), vec2(s - 1) - 0.001);
  ivec2 i = ivec2(q);
  vec2 f = q - vec2(i);
  float a = texelFetch(u_heights, i, 0).r, b = texelFetch(u_heights, i + ivec2(1, 0), 0).r;
  float c = texelFetch(u_heights, i + ivec2(0, 1), 0).r, d = texelFetch(u_heights, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec4 a = u_inv * vec4(v_ndc, -1.0, 1.0);
  vec4 b = u_inv * vec4(v_ndc, 1.0, 1.0);
  vec3 o = a.xyz / a.w;
  vec3 d = normalize(b.xyz / b.w - o);
  // Intersezione con la scatola della griglia (quota 0..top).
  vec3 lo = vec3(-u_half, -u_half, 0.0), hi = vec3(u_half, u_half, u_top);
  vec3 t0 = (lo - o) / d, t1 = (hi - o) / d;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float near = max(max(tmin.x, tmin.y), max(tmin.z, 0.0));
  float far = min(min(tmax.x, tmax.y), tmax.z);
  if (far <= near) discard;
  float jitter = hash(gl_FragCoord.xy);
  // Montagne fra la camera e la griglia.
  for (int i = 0; i < 64; i++) {
    vec3 p = o + d * (near * (float(i) + jitter) / 64.0);
    if (p.z < ground(p.xy)) discard;
  }
  const int STEPS = 220;
  float dt = (far - near) / float(STEPS);
  float vertical = d.z * d.z;
  float tau = 0.0, snow = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = o + d * (near + dt * (float(i) + jitter));
    float g = ground(p.xy);
    if (p.z < g) break;
    vec2 uv = p.xy / (2.0 * u_half) + 0.5;
    vec2 cell = uv * vec2(textureSize(u_cells, 0));
    vec4 v = texelFetch(u_cells, clamp(ivec2(cell), ivec2(0), textureSize(u_cells, 0) - 1), 0);
    if (v.r <= 0.0) continue;
    // Margine tra le celle, per leggere la griglia.
    vec2 f = fract(cell);
    float edge = mix(1.0, smoothstep(0.0, 0.04, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y))), vertical * vertical);
    // Spessore ottico: dall'alto dipende solo dall'intensità (densità divisa per l'altezza della colonna); di lato
    // la densità è la stessa ovunque (riferita a mezza cella).
    float column = -log(1.0 - v.r);
    float width = 2.0 * u_half / float(textureSize(u_cells, 0).x);
    float density = column * mix(1.0 / (1.3 * width), 1.0 / max(u_top - g, 200.0), vertical);
    // Sfumatura verso il suolo, a media 1 lungo la colonna.
    float h = clamp((p.z - g) / max(u_top - g, 200.0), 0.0, 1.0);
    density *= mix(0.35 + 1.3 * h, 1.0, vertical);
    // Filamenti di pioggia: strisce verticali, spente guardando dall'alto.
    float s = step(0.55, hash(floor(p.xy / 70.0)));
    density *= mix(1.0, 0.25 + 1.67 * s, u_streaks * (1.0 - vertical));
    float add = density * edge * dt;
    tau += add;
    snow += add * v.g;
  }
  float alpha = 1.0 - exp(-tau);
  if (alpha < 0.004) discard;
  float white = snow / max(tau, 1e-5);
  float strength = clamp(tau / 1.6, 0.0, 1.0);
  vec3 rain = mix(vec3(0.45, 0.70, 0.95), vec3(0.10, 0.22, 0.62), strength);
  // Neve lilla: il bianco spariva sul terreno innevato.
  vec3 c = mix(rain, mix(vec3(0.82, 0.72, 0.98), vec3(0.48, 0.30, 0.78), strength), white);
  color = vec4(c * alpha, alpha);
}`;

/** Inversa 4×4 (colonne, come WebGL), in doppia precisione. */
export function invert4(m: ArrayLike<number>): Float64Array {
  const a = Array.from({ length: 4 }, (_, r) => [m[r], m[4 + r], m[8 + r], m[12 + r], r === 0 ? 1 : 0, r === 1 ? 1 : 0, r === 2 ? 1 : 0, r === 3 ? 1 : 0]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const k = a[c][c] || 1e-300;
    for (let j = 0; j < 8; j++) a[c][j] /= k;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = a[r][c];
      for (let j = 0; j < 8; j++) a[r][j] -= f * a[c][j];
    }
  }
  const out = new Float64Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out[c * 4 + r] = a[r][4 + c];
  return out;
}

/** a·b per matrici 4×4 in colonne. */
export function multiply4(a: ArrayLike<number>, b: ArrayLike<number>): Float64Array {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

export class RainVolumeLayer implements maplibregl.CustomLayerInterface {
  readonly id = 'weather-rain';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;
  streaks = true;
  private gl?: WebGL2RenderingContext;
  private program?: WebGLProgram;
  private textures: WebGLTexture[] = [];
  private field?: RainField;
  private dirty = true;

  setField(field: RainField): void {
    this.field = field;
    this.dirty = true;
  }

  onAdd(_map: maplibregl.Map, context: WebGLRenderingContext | WebGL2RenderingContext): void {
    const gl = context as WebGL2RenderingContext;
    this.gl = gl;
    const shader = (type: number, src: string): WebGLShader => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader non compilato');
      return s;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'programma non collegato');
    this.program = program;
    this.textures = [gl.createTexture(), gl.createTexture()];
    this.dirty = true;
  }

  onRemove(): void {
    for (const t of this.textures) this.gl?.deleteTexture(t);
    if (this.program) this.gl?.deleteProgram(this.program);
  }

  private upload(gl: WebGL2RenderingContext, f: RainField): void {
    const cells = new Uint8Array(f.n * f.n * 4);
    for (let i = 0; i < f.n * f.n; i++) {
      cells[i * 4] = Math.round(topOpacity(f.mmh[i]) * 255);
      cells[i * 4 + 1] = f.snow[i] ? 255 : 0;
    }
    const set = (unit: number, internal: number, size: number, format: number, type: number, data: ArrayBufferView): void => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, size, size, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    set(0, gl.RGBA8, f.n, gl.RGBA, gl.UNSIGNED_BYTE, cells);
    set(1, gl.R32F, f.m, gl.RED, gl.FLOAT, f.heights);
    this.dirty = false;
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, args: maplibregl.CustomRenderMethodInput): void {
    const gl = context as WebGL2RenderingContext;
    const f = this.field;
    if (!f || !this.program) return;
    gl.useProgram(this.program);
    if (this.dirty) this.upload(gl, f);
    const centre = maplibregl.MercatorCoordinate.fromLngLat([f.lng, f.lat], 0);
    const s = centre.meterInMercatorCoordinateUnits();
    const local = [s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, centre.x, centre.y, 0, 1];
    const inv = invert4(multiply4(args.defaultProjectionData.mainMatrix as ArrayLike<number>, local));
    const u = (name: string): WebGLUniformLocation | null => gl.getUniformLocation(this.program!, name);
    gl.uniformMatrix4fv(u('u_inv'), false, Float32Array.from(inv));
    gl.uniform1f(u('u_half'), (f.n * f.cellM) / 2);
    gl.uniform1f(u('u_top'), f.top);
    gl.uniform1f(u('u_streaks'), this.streaks ? 1 : 0);
    this.textures.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(u('u_cells'), 0);
    gl.uniform1i(u('u_heights'), 1);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }
}
