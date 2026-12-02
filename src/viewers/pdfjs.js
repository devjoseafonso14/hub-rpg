// pdf.js configurado pro HUB: worker e arquivos de apoio locais (nada da internet).
// Usado pelo viewer de PDF e pela prévia do arrasto.
import { pdfjs } from "react-pdf";

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

// Fontes padrão, mapas de caracteres e decodificadores: servidos em /pdfjs/ (ver vite.config.js).
export const OPCOES_PDF = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
  iccUrl: "/pdfjs/iccs/",
  isEvalSupported: false,
};

export { pdfjs };
