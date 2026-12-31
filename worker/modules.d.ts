declare module '*.wasm' {
  const module: WebAssembly.Module;
  export default module;
}
declare module '*/file-format-wasm/runtime.js' {
  export function createModule(options: { wasmBinary: WebAssembly.Module }, load: undefined): Promise<unknown>;
}
