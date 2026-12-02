// Extensão → viewer. Formato novo = viewer novo aqui, sem mexer no resto.
// Item sem viewer aparece apagado na sidebar e não abre.
// Todo viewer recebe { rpg, caminho, abrir } (abrir = abrir outro arquivo num painel).
import { lazy } from "react";
import MarkdownViewer from "./MarkdownViewer";
import ImageViewer from "./ImageViewer";
import { EXTENSOES_IMAGEM } from "./arquivos";

// o leitor de PDF é pesado: só carrega quando o primeiro PDF abre
const PdfViewer = lazy(() => import("./PdfViewer"));
// .docx (só leitura): idem, só carrega quando o primeiro abre
const DocxViewer = lazy(() => import("./DocxViewer"));

const VIEWERS = {
  md: MarkdownViewer,
  pdf: PdfViewer,
  docx: DocxViewer,
  ...Object.fromEntries(EXTENSOES_IMAGEM.map((ext) => [ext, ImageViewer])),
};

/** Componente que mostra arquivos dessa extensão, ou null. */
export function viewerPara(extensao) {
  return VIEWERS[String(extensao ?? "").toLowerCase()] ?? null;
}

export function temViewer(extensao) {
  return viewerPara(extensao) !== null;
}
