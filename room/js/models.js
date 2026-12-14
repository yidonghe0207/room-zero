// Room Zero v13 · the models, run in the visitor's browser (nothing they write leaves it). Loaded inside the two
// workers (js/worker.js), not by the page, so the page keeps drawing while the models think.
//   text  : MiniLM-L6 + a learned layer (js/mini.js, 22 MB) for English; mDeBERTa-v3 (js/text.js, 339 MB) otherwise
//   images: CLIP ViT-B/32 (or DINOv2-small) image encoder, 8-bit, on the CPU (WebAssembly, several threads)
import * as T from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

// v13: the site's own copy first (assets/hf); a model the site does not carry (the big reader, on a deployed copy)
// comes from the Hugging Face hub. Either way the browser keeps it (Cache Storage), so a second visit downloads nothing.
T.env.allowRemoteModels = true;
T.env.allowLocalModels = true;
T.env.useBrowserCache = true;
// a path without http: in front (transformers.js only checks that a local file exists when the path has no protocol;
// with a full URL the tokenizer looked missing and the reader fell back to the word list, in v11)
T.env.localModelPath = new URL('../../assets/hf/', import.meta.url).pathname;
T.env.backends.onnx.wasm.wasmPaths = new URL('../vendor/', import.meta.url).href;
T.env.backends.onnx.logLevel = 'error';
// several CPU threads when the page is cross-origin isolated (coi.js); one otherwise
const cores = (self.navigator && navigator.hardwareConcurrency) || 4;
T.env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.max(2, Math.min(8, Math.floor(cores / 2))) : 1;
export { T };
