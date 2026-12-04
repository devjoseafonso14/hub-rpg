// .docx ↔ editor.
//
// Regra principal: o arquivo é do mestre e foi feito no Word, então só o parágrafo que mudou é
// escrito de novo. Todo o resto do document.xml é copiado letra por letra, e os outros arquivos
// de dentro do .docx (imagens, estilos, cabeçalho...) nem são tocados.
// O que o editor não sabe editar (imagem, caixa de texto, campo, nota...) vira uma "peça" fixa,
// que guarda o XML original e não pode ser apagada.
//
// Nada aqui usa a tela: dá pra testar no node (src/docx/teste.mjs).
import JSZip from "jszip";
import { Schema } from "@milkdown/kit/prose/model";
import { arvore, atributo, codificar, decodificar, percorrer } from "./xml.js";
import {
  cssDoParagrafo,
  cssDoTexto,
  juntarCss,
  lerEstilos,
  lerListas,
  listaDe,
  trocarNoParagrafo,
} from "./estilo.js";

const cssPorRpr = new Map(); // o mesmo <w:rPr> aparece milhares de vezes
function estiloDoTexto(rpr) {
  let css = cssPorRpr.get(rpr);
  if (css === undefined) cssPorRpr.set(rpr, (css = juntarCss(cssDoTexto(rpr))));
  return css;
}

const peca = (tag, classe) => ({
  attrs: { id: {}, rotulo: {}, texto: { default: "" } },
  atom: true,
  selectable: true,
  toDOM: (n) => [
    tag,
    { class: `${classe}${n.attrs.texto ? " com-texto" : ""}`, title: "Fica como está (pra mudar isto, use o Word)" },
    n.attrs.texto || n.attrs.rotulo,
  ],
});

export const schema = new Schema({
  nodes: {
    doc: { content: "bloco+" },
    paragrafo: {
      group: "bloco",
      content: "inline*",
      attrs: { id: { default: null }, estilo: { default: null }, lista: { default: null }, css: { default: "" } },
      toDOM(n) {
        const a = { style: n.attrs.css };
        if (n.attrs.lista) {
          const [tipo, numId, nivel] = n.attrs.lista.split(":");
          a["data-lista"] = tipo;
          a.style += `;--nivel:${nivel};--conta:l${numId}-${nivel};counter-increment:l${numId}-${nivel}`;
        }
        return ["p", a, 0];
      },
    },
    tabela: {
      group: "bloco", content: "linha+", isolating: true, attrs: { id: { default: null } },
      toDOM: () => ["table", ["tbody", 0]],
    },
    linha: { content: "celula+", toDOM: () => ["tr", 0] },
    celula: {
      content: "bloco+", isolating: true, attrs: { id: { default: null }, colunas: { default: 1 } },
      toDOM: (n) => ["td", n.attrs.colunas > 1 ? { colspan: n.attrs.colunas } : {}, 0],
    },
    fixo: { group: "bloco", ...peca("div", "docx-fixo") },
    peca: { group: "inline", inline: true, ...peca("span", "docx-peca") },
    quebra: { group: "inline", inline: true, selectable: false, toDOM: () => ["br"] },
    text: { group: "inline" },
  },
  marks: {
    link: {
      attrs: { id: {}, abre: {} }, inclusive: false,
      toDOM: () => ["span", { class: "docx-link" }, 0],
    },
    // <w:rPr> inteiro: assim o texto editado não perde fonte, cor, tamanho...
    formato: { attrs: { rpr: {} }, toDOM: (m) => ["span", { style: estiloDoTexto(m.attrs.rpr) }, 0] },
  },
});

/** Marcadores sem aparência (indicadores, comentários): ficam onde estão. */
const INVISIVEL = /^w:(bookmark(Start|End)|comment(RangeStart|RangeEnd)|perm(Start|End)|proofErr|(moveFrom|moveTo)Range(Start|End))$/;

function textoDe(xml, no) {
  let s = "";
  percorrer(no, (n) => {
    if (n.nome === "w:t") s += decodificar(xml.slice(n.abreFim, n.fechaIni));
    else if (n.nome === "w:tab") s += " ";
  });
  return s;
}

function rotuloDe(trecho) {
  if (/<(w:txbxContent)/.test(trecho)) return "caixa de texto";
  if (/<(w:drawing|w:pict|w:object)\b/.test(trecho)) return "imagem";
  if (/<w:(foot|end)noteReference/.test(trecho)) return "nota";
  if (/<w:commentReference/.test(trecho)) return "comentário";
  if (/<m:oMath/.test(trecho)) return "fórmula";
  if (/<w:br\b[^>]*type="page"/.test(trecho)) return "quebra de página";
  if (/<w:br\b[^>]*type="column"/.test(trecho)) return "quebra de coluna";
  if (/<w:del\b/.test(trecho)) return "texto removido (revisão)";
  return "item do Word";
}

async function partePrincipal(zip) {
  const rels = zip.file("_rels/.rels");
  if (rels) {
    const xml = await rels.async("string");
    for (const r of arvore(xml).filhos) {
      const t = xml.slice(r.ini, r.fim);
      if (/\/officeDocument$/.test(atributo(t, "Type") ?? "")) return atributo(t, "Target").replace(/^\//, "");
    }
  }
  return "word/document.xml";
}

/**
 * Abre um .docx pro editor: { doc, base }. `doc` é o documento do ProseMirror; `base` guarda o
 * original, pra depois saber o que mudou. Dá erro (com explicação) se não der pra editar com segurança.
 */
export async function abrirDocx(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  if (Object.keys(zip.files).some((n) => n.startsWith("_xmlsignatures/")))
    throw new Error("o documento tem assinatura digital, que se perderia ao salvar");
  const parte = await partePrincipal(zip);
  if (!zip.file(parte)) throw new Error("não achei o texto do documento");
  const cru = await zip.file(parte).async("uint8array");
  let xml;
  try {
    xml = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(cru);
  } catch {
    throw new Error("o texto do documento não está em UTF-8");
  }
  const ler = async (nome) => (await zip.file(parte.replace(/[^/]*$/, nome))?.async("string")) ?? "";
  const estilos = lerEstilos(await ler("styles.xml"));
  const listas = lerListas(await ler("numbering.xml"));

  const raiz = arvore(xml);
  const corpo = raiz.filhos.find((f) => f.nome === "w:body");
  if (raiz.nome !== "w:document" || !corpo) throw new Error("formato de documento diferente do normal");

  const base = { bytes, zip, parte, xml, estilos, listas, info: new Map(), caixas: new Map() };
  let proximo = 1;
  let campo = 0; // campos do Word abertos (sumário, por exemplo, passa por vários parágrafos)
  const trecho = (n) => xml.slice(n.ini, n.fim);

  const campoEm = (no) => {
    let [abre, fecha] = [0, 0];
    percorrer(no, (n) => {
      if (n.nome !== "w:fldChar") return;
      const t = atributo(trecho(n), "w:fldCharType");
      if (t === "begin") abre++;
      else if (t === "end") fecha++;
    });
    return { abre, fecha };
  };

  function fixo(no, extra = {}) {
    const id = proximo++;
    const t = trecho(no);
    const imagem = /<(w:drawing|w:pict|w:object)\b/.test(t);
    const texto = imagem ? "" : textoDe(xml, no).trim();
    const n = schema.nodes.fixo.create({ id, rotulo: rotuloDe(t), texto: texto.slice(0, 400) });
    base.info.set(id, { no: n, ini: no.ini, fim: no.fim, fixo: true, ...extra });
    return n;
  }

  function pedaco(ini, fim, no, dentro, marcas) {
    const id = proximo++;
    const t = typeof dentro === "string" ? dentro : xml.slice(ini, fim);
    const imagem = /<(w:drawing|w:pict|w:object)\b/.test(t);
    const texto = imagem ? "" : no.map((x) => textoDe(xml, x)).join("");
    base.info.set(id, { pecaXml: t });
    return schema.nodes.peca.create({ id, rotulo: rotuloDe(t), texto }, null, marcas);
  }

  /** Conteúdo de um parágrafo (ou de um link): nós do editor. */
  function inline(filhos, marcasLink, out, margens) {
    for (let i = 0; i < filhos.length; i++) {
      const f = filhos[i];
      if (f.nome === "w:pPr") continue;
      if (INVISIVEL.test(f.nome)) {
        if (f.nome !== "w:proofErr") margens[/End$/.test(f.nome) ? "fim" : "ini"].push(trecho(f));
        continue;
      }
      if (f.nome === "w:r" && campoEm(f).abre) {
        // campo (número de página, referência...): uma peça só, do começo ao fim dele
        let saldo = 0;
        let j = i;
        for (; j < filhos.length; j++) {
          const c = campoEm(filhos[j]);
          saldo += c.abre - c.fecha;
          if (saldo <= 0) break;
        }
        const ate = Math.min(j, filhos.length - 1);
        out.push(pedaco(f.ini, filhos[ate].fim, filhos.slice(i, ate + 1), null, marcasLink));
        i = ate;
        continue;
      }
      if (f.nome === "w:r") {
        const r = f.filhos.find((x) => x.nome === "w:rPr");
        const rpr = r && r.fechaIni > r.abreFim ? trecho(r) : "";
        const marcas = rpr ? schema.marks.formato.create({ rpr }).addToSet(marcasLink) : marcasLink;
        let texto = "";
        const soltar = () => {
          if (texto) out.push(schema.text(texto, marcas));
          texto = "";
        };
        for (const c of f.filhos) {
          if (c.nome === "w:rPr" || c.nome === "w:lastRenderedPageBreak") continue;
          if (c.nome === "w:t") {
            let t = decodificar(xml.slice(c.abreFim, c.fechaIni)).replace(/[\r\n]+/g, " ");
            if (atributo(trecho(c), "xml:space") !== "preserve") t = t.trim();
            texto += t;
          } else if (c.nome === "w:tab") texto += "\t";
          else if (c.nome === "w:noBreakHyphen") texto += "‑";
          else if (c.nome === "w:softHyphen") texto += "­";
          else if (c.nome === "w:cr" || (c.nome === "w:br" && /^<w:br\s*\/?>/.test(trecho(c)))) {
            soltar();
            out.push(schema.nodes.quebra.create(null, null, marcas));
          } else {
            soltar();
            out.push(pedaco(0, 0, [c], `<w:r>${r ? trecho(r) : ""}${trecho(c)}</w:r>`, marcasLink));
          }
        }
        soltar();
      } else if (f.nome === "w:hyperlink" && !marcasLink.length && f.filhos.length && !campoEm(f).abre) {
        const link = schema.marks.link.create({ id: proximo++, abre: xml.slice(f.ini, f.abreFim) });
        inline(f.filhos, [link], out, margens);
      } else out.push(pedaco(f.ini, f.fim, [f], null, marcasLink));
    }
    return out;
  }

  function paragrafo(no, prefixo) {
    const c = campoEm(no);
    const dentroDeCampo = campo > 0 || c.abre !== c.fecha;
    campo = Math.max(0, campo + c.abre - c.fecha);
    if (dentroDeCampo) return fixo(no, { prefixo });
    const margens = { ini: [], fim: [] };
    const nos = inline(no.filhos, [], [], margens);
    const p = no.filhos.find((f) => f.nome === "w:pPr");
    const ppr = p ? trecho(p) : "";
    const ps = p?.filhos.find((f) => f.nome === "w:pStyle");
    const id = proximo++;
    const estilo = ps ? atributo(trecho(ps), "w:val") : null;
    const n = schema.nodes.paragrafo.create(
      { id, estilo, lista: listaDoParagrafo(base, estilo, ppr), css: cssPara(base, estilo, ppr) },
      nos,
    );
    base.info.set(id, {
      no: n, ini: no.ini, fim: no.fim, prefixo, ppr, margens,
      abre: xml.slice(no.ini, no.abreFim).replace(/\s*\/>$/, ">"),
      secao: p?.filhos.find((f) => f.nome === "w:sectPr") && trecho(p.filhos.find((f) => f.nome === "w:sectPr")),
    });
    return n;
  }

  const SO = {
    "w:tbl": /^w:(tblPr|tblGrid|tr|bookmarkStart|bookmarkEnd)$/,
    "w:tr": /^w:(tblPrEx|trPr|tc|bookmarkStart|bookmarkEnd)$/,
  };
  function tabela(no, prefixo) {
    const linhas = no.filhos.filter((f) => f.nome === "w:tr");
    const simples =
      campo === 0 &&
      linhas.length > 0 &&
      no.filhos.every((f) => SO["w:tbl"].test(f.nome)) &&
      linhas.every((l) => l.filhos.every((f) => SO["w:tr"].test(f.nome)) && l.filhos.some((f) => f.nome === "w:tc")) &&
      campoEm(no).abre === campoEm(no).fecha;
    if (!simples) {
      const c = campoEm(no);
      campo = Math.max(0, campo + c.abre - c.fecha);
      return fixo(no, { prefixo });
    }
    const id = proximo++;
    const n = schema.nodes.tabela.create(
      { id },
      linhas.map((l) =>
        schema.nodes.linha.create(
          null,
          l.filhos.filter((f) => f.nome === "w:tc").map((tc) => {
            const cid = proximo++;
            const pr = tc.filhos.find((f) => f.nome === "w:tcPr");
            const vao = pr?.filhos.find((f) => f.nome === "w:gridSpan");
            const colunas = Math.min(63, Number(vao && atributo(trecho(vao), "w:val")) || 1);
            return schema.nodes.celula.create({ id: cid, colunas }, caixa(tc, cid));
          }),
        ),
      ),
    );
    base.info.set(id, { no: n, ini: no.ini, fim: no.fim, prefixo });
    return n;
  }

  /** Blocos de um elemento que contém parágrafos (o corpo ou uma célula). */
  function caixa(no, id) {
    const blocos = [];
    let cabeca = xml.slice(no.ini, no.abreFim);
    let prefixo = "";
    let cauda = "";
    for (const f of no.filhos) {
      if (f.nome === "w:tcPr") cabeca += trecho(f);
      else if (f.nome === "w:sectPr") cauda += trecho(f);
      else if (INVISIVEL.test(f.nome)) prefixo += trecho(f);
      else {
        blocos.push(f.nome === "w:p" ? paragrafo(f, prefixo) : f.nome === "w:tbl" ? tabela(f, prefixo) : outro(f, prefixo));
        prefixo = "";
      }
    }
    if (!blocos.length) blocos.push(schema.nodes.paragrafo.create());
    base.caixas.set(id, {
      ini: no.ini, fim: no.fim, cabeca, celula: no.nome === "w:tc",
      cauda: prefixo + cauda + xml.slice(no.fechaIni, no.fim),
      ordem: blocos.map((b) => b.attrs.id), vazia: !no.filhos.length,
    });
    return blocos;
  }
  function outro(f, prefixo) {
    const c = campoEm(f);
    campo = Math.max(0, campo + c.abre - c.fecha);
    return fixo(f, { prefixo });
  }

  const doc = schema.nodes.doc.create(null, caixa(corpo, 0));
  doc.check();
  return { doc, base: { ...base, doc } };
}

export function cssPara(base, estilo, ppr = "") {
  const e = base.estilos.porId[estilo ?? base.estilos.padrao];
  return juntarCss({ ...e?.css, ...cssDoParagrafo(ppr) });
}

function listaDoParagrafo(base, estilo, ppr) {
  const l = listaDe(ppr) ?? base.estilos.porId[estilo ?? base.estilos.padrao]?.lista;
  if (!l || !l.numId || l.numId === "0") return null;
  const formato = base.listas[l.numId]?.[l.nivel];
  if (!formato || formato === "none") return null;
  return `${formato === "bullet" ? "ponto" : "numero"}:${l.numId.replace(/\W/g, "")}:${l.nivel}`;
}

/** Atributos de um parágrafo ao trocar o estilo dele. */
export function comEstilo(base, attrs, estilo) {
  const ppr = base.info.get(attrs.id)?.ppr ?? "";
  return { ...attrs, estilo, css: cssPara(base, estilo, ppr), lista: listaDoParagrafo(base, estilo, ppr) };
}

// ---------- editor → .docx ----------

function textoXml(s) {
  return s
    .split(/(\t|‑|­)/)
    .filter(Boolean)
    .map((t) =>
      t === "\t" ? "<w:tab/>"
      : t === "‑" ? "<w:noBreakHyphen/>"
      : t === "­" ? "<w:softHyphen/>"
      : `<w:t xml:space="preserve">${codificar(t)}</w:t>`,
    )
    .join("");
}

/** O document.xml novo: cópia do original, com os parágrafos mudados no lugar. */
export function montarXml(base, doc) {
  const usados = new Map(); // id → quantas vezes aparece (dividir um parágrafo repete o id)
  doc.descendants((n) => {
    if (n.type.name !== "text" && n.attrs.id != null) usados.set(n.attrs.id, (usados.get(n.attrs.id) ?? 0) + 1);
  });
  const vistos = new Map();

  function paragrafo(n) {
    const info = base.info.get(n.attrs.id);
    const vez = (vistos.get(n.attrs.id) ?? 0) + 1;
    if (info) vistos.set(n.attrs.id, vez);
    const primeiro = vez === 1;
    if (info && usados.get(n.attrs.id) === 1 && info.no.eq(n)) return info.prefixo + base.xml.slice(info.ini, info.fim);

    let ppr = info?.ppr ?? "";
    const { estilo, lista } = n.attrs;
    if (estilo !== (info?.no.attrs.estilo ?? null))
      ppr = trocarNoParagrafo(ppr, "pStyle", estilo ? `<w:pStyle w:val="${codificar(estilo).replace(/"/g, "&quot;")}"/>` : "");
    if (!lista && listaDoParagrafo(base, estilo, ppr))
      ppr = trocarNoParagrafo(ppr, "numPr", '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>');
    // a quebra de seção fica só no último pedaço de um parágrafo dividido
    if (info?.secao && vez < usados.get(n.attrs.id)) ppr = trocarNoParagrafo(ppr, "sectPr", "");

    let dentro = "";
    let link = null;
    n.forEach((f) => {
      const l = f.marks.find((m) => m.type.name === "link") ?? null;
      if (l?.attrs.id !== link?.attrs.id) dentro += (link ? "</w:hyperlink>" : "") + (l ? l.attrs.abre : "");
      link = l;
      if (f.type.name === "peca") dentro += base.info.get(f.attrs.id).pecaXml;
      else {
        const rpr = f.marks.find((m) => m.type.name === "formato")?.attrs.rpr ?? "";
        dentro += `<w:r>${rpr}${f.isText ? textoXml(f.text) : "<w:br/>"}</w:r>`;
      }
    });
    if (link) dentro += "</w:hyperlink>";
    const m = primeiro && info ? info.margens : { ini: [], fim: [] };
    return `${primeiro && info ? info.prefixo + info.abre : "<w:p>"}${ppr}${m.ini.join("")}${dentro}${m.fim.join("")}</w:p>`;
  }

  function tabela(n) {
    const info = base.info.get(n.attrs.id);
    if (info.no.eq(n)) return info.prefixo + base.xml.slice(info.ini, info.fim);
    let out = info.prefixo;
    let pos = info.ini;
    n.descendants((c) => {
      if (c.type.name === "tabela") return false;
      if (c.type.name !== "celula") return true;
      const cx = base.caixas.get(c.attrs.id);
      out += base.xml.slice(pos, cx.ini) + caixa(c, cx);
      pos = cx.fim;
      return false;
    });
    return out + base.xml.slice(pos, info.fim);
  }

  function caixa(n, cx) {
    const saida = [];
    n.forEach((b) => {
      const info = base.info.get(b.attrs.id);
      const xml =
        b.type.name === "paragrafo" ? paragrafo(b)
        : b.type.name === "tabela" ? tabela(b)
        : info.prefixo + base.xml.slice(info.ini, info.fim);
      saida.push({ id: b.attrs.id, xml });
    });
    // de um parágrafo apagado sobra o que não é texto: marcadores e quebra de seção
    cx.ordem.forEach((id, i) => {
      const info = base.info.get(id);
      if (!info || usados.has(id)) return;
      const resto =
        info.prefixo + (info.margens?.ini.join("") ?? "") + (info.margens?.fim.join("") ?? "") +
        (info.secao ? `<w:p><w:pPr>${info.secao}</w:pPr></w:p>` : "");
      if (!resto) return;
      let onde = -1;
      for (let j = i - 1; j >= 0 && onde < 0; j--) onde = saida.findLastIndex((s) => s.id === cx.ordem[j]);
      if (info.secao) saida.splice(onde + 1, 0, { id, xml: resto });
      else {
        // marcador solto entra antes de um bloco: o último da célula tem que ser um parágrafo
        const alvo = saida[Math.min(onde + 1, saida.length - 1)];
        alvo.xml = resto + alvo.xml;
      }
    });
    let xml = saida.map((s) => s.xml).join("");
    if (cx.celula && !/(<\/w:p>|<w:p(\s[^>]*)?\/>)$/.test(xml)) xml += "<w:p/>"; // o Word exige
    return cx.cabeca + xml + cx.cauda;
  }

  if (base.doc.eq(doc)) return base.xml;
  const corpo = base.caixas.get(0);
  return base.xml.slice(0, corpo.ini) + caixa(doc, corpo) + base.xml.slice(corpo.fim);
}

/** O documento resumido em texto, pra comparar o que foi pedido com o que foi gravado. */
function resumo(doc) {
  const out = [];
  doc.descendants((n) => {
    if (n.isText) out.push(codificar(n.text));
    else if (n.type.name === "peca" || n.type.name === "fixo") out.push(`[${n.attrs.rotulo}|${n.attrs.texto}]`);
    else if (n.type.name === "quebra") out.push("\\");
    // parágrafo vazio não conta: gravar pode precisar criar um (quebra de seção, fim de célula)
    else if (n.type.name !== "paragrafo" || n.childCount) out.push(`\n${n.type.name}${n.attrs.estilo ?? ""}:`);
  });
  return out.join("");
}

/**
 * O .docx novo: { bytes, aberto } (aberto = ele já lido pro editor). Antes de devolver, abre o resultado e confere: o texto tem que ser o do
 * editor e os outros arquivos de dentro têm que ser os mesmos. Se algo não bater, dá erro.
 */
export async function gerarDocx(base, doc) {
  const xml = montarXml(base, doc);
  if (xml === base.xml) return { bytes: base.bytes };
  const zip = await JSZip.loadAsync(base.bytes);
  const data = zip.file(base.parte).date;
  zip.file(base.parte, new TextEncoder().encode(xml), { date: data, createFolders: false });
  const bytes = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });

  const erro = (o) => new Error(`o documento novo não passou na conferência (${o}); nada foi salvo`);
  let novo;
  try {
    novo = await abrirDocx(bytes);
  } catch (e) {
    throw erro(e.message);
  }
  if (resumo(novo.doc) !== resumo(doc)) throw erro("texto diferente");
  const arquivos = (z) =>
    Object.values(z.files)
      .filter((f) => !f.dir && f.name !== base.parte)
      .map((f) => `${f.name}:${f._data.crc32}:${f._data.uncompressedSize}`)
      .sort()
      .join("\n");
  if (arquivos(novo.base.zip) !== arquivos(base.zip)) throw erro("arquivos internos diferentes");
  return { bytes, aberto: novo };
}
