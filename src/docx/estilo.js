// Formatação do Word (trechos <w:rPr> e <w:pPr>) → CSS pra mostrar no editor, e as mudanças que
// o editor faz nela (negrito, itálico...). O trecho original é mantido: só entra ou sai o que mudou.
import { arvore, atributo } from "./xml.js";

/** Ordem que o Word exige dentro de <w:rPr>. */
const ORDEM_RPR =
  "rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(
    " ",
  );
const ORDEM_PPR = "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr".split(" ");

/** Filhos diretos de um trecho: [{ nome (sem w:), xml }]. */
function partes(trecho) {
  if (!trecho) return [];
  return arvore(trecho).filhos.map((f) => ({ nome: f.nome.replace(/^w:/, ""), xml: trecho.slice(f.ini, f.fim) }));
}

const val = (xml) => atributo(xml, "w:val");
const ligado = (xml) => !["0", "false", "off", "none"].includes(val(xml) ?? "1");
const pt = (v, por) => `${Math.round((Number(v) / por) * 100) / 100}pt`;
const cor = (v) => (/^[0-9a-f]{6}$/i.test(v ?? "") ? `#${v}` : null);

const REALCE = {
  yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000",
  darkBlue: "#000080", darkCyan: "#008080", darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000",
  darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000", white: "#ffffff",
};

/** <w:rPr> → objeto de CSS. */
export function cssDoTexto(rpr) {
  const css = {};
  const riscos = {};
  for (const { nome, xml } of partes(rpr)) {
    if (nome === "b") css["font-weight"] = ligado(xml) ? "700" : "400";
    else if (nome === "i") css["font-style"] = ligado(xml) ? "italic" : "normal";
    else if (nome === "u") riscos.u = ligado(xml);
    else if (nome === "strike" || nome === "dstrike") riscos.s = ligado(xml);
    else if (nome === "caps" && ligado(xml)) css["text-transform"] = "uppercase";
    else if (nome === "smallCaps" && ligado(xml)) css["font-variant"] = "small-caps";
    else if (nome === "color" && cor(val(xml))) css.color = cor(val(xml));
    else if (nome === "sz" && Number(val(xml))) css["font-size"] = pt(val(xml), 2);
    else if (nome === "highlight" && REALCE[val(xml)]) css["background-color"] = REALCE[val(xml)];
    else if (nome === "shd" && cor(atributo(xml, "w:fill"))) css["background-color"] = cor(atributo(xml, "w:fill"));
    else if (nome === "vertAlign" && /^su/.test(val(xml) ?? "")) css["vertical-align"] = val(xml).slice(0, -6);
    else if (nome === "rFonts") {
      const f = atributo(xml, "w:ascii");
      if (f && /^[\p{L}\p{N} \-_.]+$/u.test(f)) css["font-family"] = `"${f}"`;
    }
  }
  if ("u" in riscos || "s" in riscos)
    css["text-decoration"] = [riscos.u && "underline", riscos.s && "line-through"].filter(Boolean).join(" ") || "none";
  return css;
}

const ALINHAR = { center: "center", right: "right", end: "right", both: "justify", left: "left", start: "left" };

/** <w:pPr> → objeto de CSS. */
export function cssDoParagrafo(ppr) {
  const css = {};
  for (const { nome, xml } of partes(ppr)) {
    if (nome === "jc" && ALINHAR[val(xml)]) css["text-align"] = ALINHAR[val(xml)];
    else if (nome === "spacing") {
      const [antes, depois] = [atributo(xml, "w:before"), atributo(xml, "w:after")];
      if (Number(antes) >= 0 && antes) css["margin-top"] = pt(antes, 20);
      if (Number(depois) >= 0 && depois) css["margin-bottom"] = pt(depois, 20);
    } else if (nome === "ind") {
      const esq = atributo(xml, "w:left") ?? atributo(xml, "w:start");
      const primeira = atributo(xml, "w:firstLine");
      if (Number(esq) > 0) css["margin-left"] = pt(esq, 20);
      if (Number(primeira) > 0) css["text-indent"] = pt(primeira, 20);
    }
  }
  return css;
}

export const juntarCss = (css) => Object.entries(css).map(([k, v]) => `${k}:${v}`).join(";");

/** { numId, nivel } da lista de um <w:pPr>, ou null. numId 0 = "sem lista". */
export function listaDe(ppr) {
  const p = partes(ppr).find((x) => x.nome === "numPr");
  if (!p) return null;
  const dentro = partes(p.xml);
  const numId = val(dentro.find((x) => x.nome === "numId")?.xml ?? "") ?? null;
  return { numId, nivel: Number(val(dentro.find((x) => x.nome === "ilvl")?.xml ?? "") ?? 0) || 0 };
}

/** Estilos de parágrafo de word/styles.xml: { padrao, porId: { id: { id, nome, css, lista, proximo } } }. */
export function lerEstilos(xml) {
  const porId = {};
  let padrao = null;
  let base = {};
  if (xml) {
    const crus = {};
    for (const f of arvore(xml).filhos) {
      const trecho = xml.slice(f.ini, f.fim);
      const filho = (no, nome) => no.filhos.find((x) => x.nome === nome);
      const cru = (n) => (n ? xml.slice(n.ini, n.fim) : "");
      if (f.nome === "w:docDefaults") {
        const r = filho(f, "w:rPrDefault");
        base = cssDoTexto(cru(r && filho(r, "w:rPr")));
      }
      if (f.nome !== "w:style" || atributo(trecho, "w:type") !== "paragraph") continue;
      const id = atributo(trecho, "w:styleId");
      const de = (nome) => (filho(f, nome) ? val(cru(filho(f, nome))) : null);
      crus[id] = {
        id,
        nome: de("w:name") ?? id,
        pai: de("w:basedOn"),
        proximo: de("w:next"),
        rpr: cru(filho(f, "w:rPr")),
        ppr: cru(filho(f, "w:pPr")),
        escondido: !!filho(f, "w:semiHidden"),
      };
      if (["1", "true", "on"].includes(atributo(trecho, "w:default"))) padrao = id;
    }
    for (const e of Object.values(crus)) {
      const linha = [];
      for (let x = e; x && !linha.includes(x); x = crus[x.pai]) linha.unshift(x);
      e.css = Object.assign({}, ...linha.map((x) => ({ ...cssDoParagrafo(x.ppr), ...cssDoTexto(x.rpr) })));
      e.lista = linha.reduce((l, x) => listaDe(x.ppr) ?? l, null);
      porId[e.id] = e;
    }
  }
  return { padrao, porId, base };
}

/** Listas de word/numbering.xml: numId → [formato de cada nível] ("bullet", "decimal"...). */
export function lerListas(xml) {
  const out = {};
  if (!xml) return out;
  const abstratas = {};
  const raiz = arvore(xml);
  const cru = (n) => xml.slice(n.ini, n.fim);
  for (const f of raiz.filhos) {
    if (f.nome !== "w:abstractNum") continue;
    abstratas[atributo(cru(f), "w:abstractNumId")] = f.filhos
      .filter((l) => l.nome === "w:lvl")
      .map((l) => {
        const n = l.filhos.find((x) => x.nome === "w:numFmt");
        return n ? val(cru(n)) : "decimal";
      });
  }
  for (const f of raiz.filhos) {
    if (f.nome !== "w:num") continue;
    const a = f.filhos.find((x) => x.nome === "w:abstractNumId");
    out[atributo(cru(f), "w:numId")] = abstratas[a && val(cru(a))] ?? [];
  }
  return out;
}

function trocar(trecho, tag, ordem, nome, novo) {
  const ps = partes(trecho).filter((p) => p.nome !== nome);
  if (novo) {
    const pos = ordem.indexOf(nome);
    // entra antes do primeiro que vem depois dele na ordem do Word
    const i = ps.findIndex((p) => {
      const o = ordem.indexOf(p.nome);
      return o === -1 ? ordem === ORDEM_PPR : o > pos;
    });
    ps.splice(i === -1 ? ps.length : i, 0, { nome, xml: novo });
  }
  return ps.length ? `<w:${tag}>${ps.map((p) => p.xml).join("")}</w:${tag}>` : "";
}

/** Troca (ou tira, com novo = "") uma propriedade do texto / do parágrafo. */
export const trocarNoTexto = (rpr, nome, novo) => trocar(rpr, "rPr", ORDEM_RPR, nome, novo);
export const trocarNoParagrafo = (ppr, nome, novo) => trocar(ppr, "pPr", ORDEM_PPR, nome, novo);
