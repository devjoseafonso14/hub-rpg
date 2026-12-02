// Prévia da 1ª página pro arrasto: o arquivo vai "no mouse" enquanto é arrastado.
//
// O navegador só aceita a imagem do arrasto no instante em que ele começa (de forma síncrona),
// então a prévia é preparada antes: quando o mouse passa por cima do item na sidebar.
// Fica guardada num cache pequeno e some quando o arquivo muda no disco.
import { readFile, readFileBytes } from "./api";
import { escutarMudancas } from "./mudancas";
import { EXTENSOES_IMAGEM, mimePara } from "./viewers/arquivos";

const LARGURA = 170; // px da prévia
const ALTURA_MAX = 230;
const LIMITE_CACHE = 60;

/** chave → { pronta, tipo: "canvas"|"texto", canvas?, titulo?, linhas? } */
const cache = new Map();
const chave = (rpg, caminho) => `${rpg}\u0000${caminho}`;

escutarMudancas((aviso) => {
  if (aviso.tudo) return cache.clear();
  for (const m of aviso.mudancas) for (const c of m.caminhos) cache.delete(chave(m.rpg, c));
});

/** Começa a preparar a prévia (se ainda não tem). Pode chamar à vontade: só gera uma vez. */
export function prepararPrevia(rpg, item) {
  const k = chave(rpg, item.caminho);
  if (cache.has(k)) return;
  cache.set(k, { pronta: false });
  gerar(rpg, item)
    .then((previa) => cache.has(k) && cache.set(k, { pronta: true, ...previa }))
    .catch(() => cache.has(k) && cache.set(k, { pronta: true, tipo: "nada" }));
  // cache pequeno: tira os mais antigos
  while (cache.size > LIMITE_CACHE) cache.delete(cache.keys().next().value);
}

/** A prévia, se já estiver pronta (senão null: o arrasto usa só o nome). */
export function previaPronta(rpg, item) {
  const p = cache.get(chave(rpg, item.caminho));
  return p?.pronta && p.tipo !== "nada" ? p : null;
}

async function gerar(rpg, item) {
  const ext = String(item.extensao ?? "").toLowerCase();
  if (ext === "md") return resumoMarkdown(await readFile(rpg, item.caminho));
  if (EXTENSOES_IMAGEM.includes(ext)) {
    const bytes = await readFileBytes(rpg, item.caminho);
    return { tipo: "canvas", canvas: await canvasDeImagem(bytes, ext) };
  }
  if (ext === "pdf") {
    const bytes = await readFileBytes(rpg, item.caminho);
    return { tipo: "canvas", canvas: await canvasDePdf(new Uint8Array(bytes)) };
  }
  return { tipo: "nada" };
}

/** Título + primeiras linhas, sem a marcação do markdown. */
function resumoMarkdown({ conteudo }) {
  let titulo = null;
  const linhas = [];
  for (const bruta of conteudo.split("\n")) {
    const l = bruta.trim();
    if (!l || /^\|?\s*:?-{3,}/.test(l) || /^-{3,}$/.test(l)) continue; // vazias, separadores
    const texto = l
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // imagens
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → texto
      .replace(/^#+\s*/, "")
      .replace(/^>\s*/, "")
      .replace(/^[-*+]\s+/, "• ")
      .replace(/^\d+\.\s+/, "• ")
      .replace(/[*_`]/g, "")
      .replace(/\s*\|\s*/g, "  ")
      .trim();
    if (!texto) continue;
    if (!titulo && /^#/.test(l)) titulo = texto;
    else linhas.push(texto.length > 70 ? `${texto.slice(0, 68)}…` : texto);
    if (linhas.length >= 8) break;
  }
  return { tipo: "texto", titulo, linhas };
}

function novoCanvas(largura, altura) {
  const c = document.createElement("canvas");
  c.width = Math.round(largura);
  c.height = Math.round(altura);
  return c;
}

async function canvasDeImagem(buffer, ext) {
  const url = URL.createObjectURL(new Blob([buffer], { type: mimePara(ext) }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const escala = Math.min(LARGURA / img.naturalWidth, ALTURA_MAX / img.naturalHeight, 1);
    const c = novoCanvas(img.naturalWidth * escala, img.naturalHeight * escala);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function canvasDePdf(bytes) {
  const { pdfjs, OPCOES_PDF } = await import("./viewers/pdfjs.js"); // só carrega o pdf.js quando precisa
  const tarefa = pdfjs.getDocument({ data: bytes, ...OPCOES_PDF });
  try {
    const doc = await tarefa.promise;
    const pagina = await doc.getPage(1);
    const base = pagina.getViewport({ scale: 1 });
    const viewport = pagina.getViewport({ scale: Math.min(LARGURA / base.width, ALTURA_MAX / base.height) });
    const c = novoCanvas(viewport.width, viewport.height);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; // PDF sem fundo vira transparente
    ctx.fillRect(0, 0, c.width, c.height);
    await pagina.render({ canvas: c, canvasContext: ctx, viewport }).promise;
    return c;
  } finally {
    tarefa.destroy(); // libera o worker (no pdf.js 5 quem tem destroy() é a tarefa, não o documento)
  }
}
