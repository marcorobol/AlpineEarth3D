/**
 * Il decodificatore dei file `.om` nel Worker (alias di `@openmeteo/file-format-wasm` in wrangler.toml): il caricatore
 * del pacchetto scarica il WebAssembly e lo compila da byte, che nei Worker è vietato; qui è un modulo del bundle.
 */
import { createModule } from '../node_modules/@openmeteo/file-format-wasm/runtime.js';
import wasm from '../node_modules/@openmeteo/file-format-wasm/dist/om_file_format.wasm';

export default async function init(): Promise<unknown> {
  // Da un modulo già compilato `instantiate` rende l'istanza sola, il caricatore si aspetta `{ instance }`.
  const original = WebAssembly.instantiate;
  WebAssembly.instantiate = (async (module: WebAssembly.Module) => ({ instance: await original(module) })) as unknown as typeof WebAssembly.instantiate;
  try {
    return await createModule({ wasmBinary: wasm }, undefined);
  } finally {
    WebAssembly.instantiate = original;
  }
}
