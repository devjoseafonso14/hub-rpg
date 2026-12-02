// Índice de busca de um RPG, em memória: nomes (da árvore) + texto dos .md e dos PDFs.
//
// - .md: lidos de uma vez pelo Rust (read_texts) na primeira busca; relidos quando mudam.
// - .docx: o texto sai do XML de dentro do arquivo (rápido, não precisa de cache).
// - PDF: o texto sai do pdf.js (o mesmo que mostra o PDF, então as páginas batem com o viewer).
//   Livro grande demora na 1ª vez, então o texto fica guardado em .hub/cache/busca-pdf.json
//   e só é extraído de novo se o PDF mudar (tamanho ou data).
// - A busca em si é feita aqui, a cada tecla, sem ir ao disco.
import { fileInfo, loadCache, readFileBytes, readTexts, saveCache } from "../api";
import { escutarMudancas } from "../mudancas";
import { distanciaAproximada, errosAceitos, normalizar, normalizarComMapa, posicoes } from "./texto";

const CACHE = "busca-pdf.json";
const MAX_RESULTADOS = 80;
const TRECHOS_POR_ARQUIVO = 3;

const indices = new Map();

/** O índice do RPG (um por RPG, vive enquanto o app estiver aberto). */
export function indicePara(rpg) {
  if (!indices.has(rpg)) indices.set(rpg, new Indice(rpg));
  return indices.get(rpg);
}

/** Itens abríveis da árvore: arquivos e páginas de pasta. */
function itensDa(arvore, out = []) {
  for (const no of arvore ?? []) {
    if (no.tipo === "pasta") {
      if (no.pagina) out.push({ caminho: no.pagina, nome: no.nome, extensao: "md", pasta: no.caminho });
      itensDa(no.filhos, out);
    } else {
      out.push({ caminho: no.caminho, nome: no.nome, extensao: no.extensao });
    }
  }
  return out;
}

/** Texto do .md como aparece na tela: links e imagens sem o endereço (só o texto deles). */
function textoVisivel(md) {
  return md.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1");
}

/** Parte de um documento (o .md inteiro, ou uma página do PDF), já normalizada. */
function parte(texto, pagina = null) {
  return { texto, pagina, ...normalizarComMapa(texto) };
}

async function textoDoPdf(rpg, caminho) {
  const bytes = await readFileBytes(rpg, caminho);
  const { pdfjs, OPCOES_PDF } = await import("../viewers/pdfjs.js");
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(bytes), ...OPCOES_PDF });
  try {
    const doc = await tarefa.promise;
    const paginas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pagina = await doc.getPage(p);
      const conteudo = await pagina.getTextContent();
      paginas.push(conteudo.items.map((i) => (i.str ?? "") + (i.hasEOL ? "\n" : "")).join(""));
      pagina.cleanup();
    }
    return paginas;
  } finally {
    tarefa.destroy();
  }
}

/** Texto de um .docx: os parágrafos de word/document.xml (e cabeçalhos/rodapés), um por linha. */
async function textoDoDocx(rpg, caminho) {
  const bytes = await readFileBytes(rpg, caminho);
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes);
  const partes = Object.keys(zip.files)
    .filter((n) => /^word\/(document|header\d*|footer\d*|footnotes|endnotes)\.xml$/.test(n))
    .sort((a, b) => (a === "word/document.xml" ? -1 : b === "word/document.xml" ? 1 : a.localeCompare(b)));
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const linhas = [];
  for (const nome of partes) {
    const xml = new DOMParser().parseFromString(await zip.file(nome).async("string"), "application/xml");
    for (const p of xml.getElementsByTagNameNS(W, "p")) {
      let linha = "";
      for (const el of p.getElementsByTagNameNS(W, "*")) {
        if (el.localName === "t") linha += el.textContent;
        else if (el.localName === "tab") linha += " ";
        else if (el.localName === "br") linha += "\n";
      }
      if (linha.trim()) linhas.push(linha);
    }
  }
  return linhas.join("\n");
}

class Indice {
  constructor(rpg) {
    this.rpg = rpg;
    this.itens = []; // da árvore
    this.docs = new Map(); // caminho → { partes }
    this.pendentes = new Set(); // caminhos que precisam (re)ler
    this.preparado = false; // já começou a ler os textos?
    this.cache = null; // { versao, arquivos: { caminho: { tamanho, modificado, paginas } } }
    this.progresso = { lendo: false, pdfsFeitos: 0, pdfsTotal: 0, falhas: 0 };
    this.ouvintes = new Set();
    this.trabalhando = null;

    escutarMudancas((aviso) => {
      if (aviso.tudo) {
        for (const i of this.itens) this.pendentes.add(i.caminho);
      } else {
        for (const m of aviso.mudancas) {
          if (m.rpg !== this.rpg) continue;
          for (const c of m.caminhos) if (!c.startsWith(".hub")) this.pendentes.add(c);
        }
      }
      if (this.preparado) this.ler();
    });
  }

  /** Avisa `fn()` quando o índice muda (textos chegando, progresso dos PDFs). */
  ouvir(fn) {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  avisar() {
    for (const fn of this.ouvintes) fn();
  }

  /** A árvore mudou: atualiza os nomes e lê o que for novo (se a busca já foi usada). */
  definirArvore(arvore) {
    this.itens = itensDa(arvore);
    const existem = new Set(this.itens.map((i) => i.caminho));
    for (const c of this.docs.keys()) if (!existem.has(c)) this.docs.delete(c);
    for (const i of this.itens) if (!this.docs.has(i.caminho)) this.pendentes.add(i.caminho);
    if (this.preparado) this.ler();
    this.avisar();
  }

  /** Primeira vez que a pessoa vai buscar: começa a ler os textos. */
  preparar() {
    if (this.preparado) return;
    this.preparado = true;
    this.ler();
  }

  /** Lê o que está pendente (um trabalho por vez; o que chegar no meio entra na próxima volta). */
  ler() {
    if (this.trabalhando) {
      this.denovo = true;
      return;
    }
    this.trabalhando = this.lerPendentes()
      .catch((e) => console.warn("[busca] erro lendo textos", e))
      .finally(() => {
        this.trabalhando = null;
        if (this.denovo) {
          this.denovo = false;
          this.ler();
        }
      });
  }

  async lerPendentes() {
    const porCaminho = new Map(this.itens.map((i) => [i.caminho, i]));
    const pendentes = [...this.pendentes].filter((c) => porCaminho.has(c));
    this.pendentes.clear();
    const mds = pendentes.filter((c) => porCaminho.get(c).extensao === "md");
    const pdfs = pendentes.filter((c) => porCaminho.get(c).extensao === "pdf");
    const docxs = pendentes.filter((c) => porCaminho.get(c).extensao === "docx");

    // .md: em lotes
    for (let i = 0; i < mds.length; i += 200) {
      const lote = await readTexts(this.rpg, mds.slice(i, i + 200));
      for (const { caminho, texto } of lote) {
        if (texto == null) this.docs.delete(caminho);
        else this.docs.set(caminho, { partes: [parte(textoVisivel(texto))] });
      }
      this.avisar();
    }

    // .docx: extrai na hora (é rápido)
    for (const c of docxs) {
      try {
        this.docs.set(c, { partes: [parte(await textoDoDocx(this.rpg, c))] });
      } catch (e) {
        console.warn("[busca] não deu pra ler o .docx", c, e);
        this.docs.delete(c);
      }
    }
    if (docxs.length) this.avisar();

    if (!pdfs.length) return;
    // PDF: usa o texto guardado se o arquivo não mudou; senão extrai (um por vez)
    if (!this.cache) {
      try {
        this.cache = JSON.parse((await loadCache(this.rpg, CACHE)) ?? "null");
      } catch {
        this.cache = null;
      }
      if (this.cache?.versao !== 1) this.cache = { versao: 1, arquivos: {} };
    }
    const infos = new Map((await fileInfo(this.rpg, pdfs)).map((i) => [i.caminho, i]));
    const extrair = [];
    for (const c of pdfs) {
      const info = infos.get(c);
      const guardado = this.cache.arquivos[c];
      if (!info) {
        this.docs.delete(c);
      } else if (guardado && guardado.tamanho === info.tamanho && guardado.modificado === info.modificado) {
        this.docs.set(c, { partes: guardado.paginas.map((t, p) => parte(t, p + 1)) });
      } else {
        extrair.push(info);
      }
    }
    this.avisar();
    if (!extrair.length) return;

    this.progresso = { lendo: true, pdfsFeitos: 0, pdfsTotal: extrair.length, falhas: 0 };
    this.avisar();
    for (const info of extrair) {
      try {
        const paginas = await textoDoPdf(this.rpg, info.caminho);
        this.cache.arquivos[info.caminho] = { tamanho: info.tamanho, modificado: info.modificado, paginas };
        this.docs.set(info.caminho, { partes: paginas.map((t, p) => parte(t, p + 1)) });
      } catch (e) {
        console.warn("[busca] não deu pra ler o PDF", info.caminho, e);
        this.progresso.falhas++;
      }
      this.progresso.pdfsFeitos++;
      this.avisar();
    }
    // tira do cache o que não existe mais e guarda
    const existem = new Set(this.itens.map((i) => i.caminho));
    for (const c of Object.keys(this.cache.arquivos)) if (!existem.has(c)) delete this.cache.arquivos[c];
    saveCache(this.rpg, CACHE, JSON.stringify(this.cache)).catch((e) =>
      console.warn("[busca] não deu pra guardar o cache", e),
    );
    this.progresso = { ...this.progresso, lendo: false };
    this.avisar();
  }

  /**
   * Busca `termo`. Devolve:
   * { arquivos: [item], conteudo: [{ item, total, trechos: [{ antes, achado, depois, pagina }] , paginas }] }
   */
  buscar(termo) {
    const q = normalizar(termo);
    if (!q) return { arquivos: [], conteudo: [] };

    // nomes: contém = melhor; senão, aproximado (tolera erro de digitação)
    const aceitos = errosAceitos(q.length);
    const arquivos = [];
    for (const item of this.itens) {
      const nome = normalizar(item.nome);
      let nota;
      if (nome.startsWith(q)) nota = 0;
      else if (nome.includes(q)) nota = 1;
      else if (normalizar(item.caminho).includes(q)) nota = 3;
      else if (aceitos > 0) {
        const d = distanciaAproximada(q, nome);
        if (d <= aceitos) nota = 1 + d;
      }
      if (nota !== undefined) arquivos.push({ item, nota });
    }
    arquivos.sort((a, b) => a.nota - b.nota || a.item.nome.length - b.item.nome.length);

    // conteúdo: o termo inteiro, como no Ctrl+F (mínimo 2 letras)
    const conteudo = [];
    if (q.length >= 2) {
      for (const item of this.itens) {
        const doc = this.docs.get(item.caminho);
        if (!doc) continue;
        let total = 0;
        const trechos = [];
        const paginas = [];
        for (const p of doc.partes) {
          const achados = posicoes(p.norm, q);
          if (!achados.length) continue;
          total += achados.length;
          if (p.pagina) paginas.push(p.pagina);
          for (const pos of achados) {
            if (trechos.length >= TRECHOS_POR_ARQUIVO) break;
            trechos.push(trecho(p, pos, q.length));
          }
        }
        if (total) conteudo.push({ item, total, trechos, paginas });
      }
      conteudo.sort((a, b) => b.total - a.total || a.item.nome.localeCompare(b.item.nome, "pt-BR"));
    }

    return {
      arquivos: arquivos.slice(0, MAX_RESULTADOS).map((a) => a.item),
      conteudo: conteudo.slice(0, MAX_RESULTADOS),
      maisConteudo: Math.max(0, conteudo.length - MAX_RESULTADOS),
    };
  }
}

const MARCACAO = /[*_`#>|]+/g;

/** Pedaço do texto original em volta de um achado (pos/tamanho no normalizado). */
function trecho(p, pos, tamanho) {
  const ini = p.mapa[pos];
  const fim = p.mapa[pos + tamanho - 1] + 1;
  let a = Math.max(0, ini - 45);
  let d = Math.min(p.texto.length, fim + 70);
  // começa/termina em espaço, pra não cortar palavra
  if (a > 0) a = p.texto.indexOf(" ", a) + 1 || a;
  if (d < p.texto.length) d = p.texto.lastIndexOf(" ", d) > fim ? p.texto.lastIndexOf(" ", d) : d;
  const limpar = (t) => t.replace(/\s+/g, " ").replace(MARCACAO, "");
  return {
    antes: (a > 0 ? "…" : "") + limpar(p.texto.slice(a, ini)).trimStart(),
    achado: p.texto.slice(ini, fim).replace(/\s+/g, " "),
    depois: limpar(p.texto.slice(fim, d)).trimEnd() + (d < p.texto.length ? "…" : ""),
    pagina: p.pagina,
  };
}
