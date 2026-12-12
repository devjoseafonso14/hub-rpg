// Fase F: habilidades que mexem na ficha. O mestre escreve padrões por RPG (`.hub/efeitos.json`),
// ex.: `Aumenta {campo} em +{n}` ou `Aumenta o dano em +{dado} do mesmo tipo da {campo}`. O HUB
// procura os padrões nos textos e itens de lista do cabeçalho; o efeito só vale se o `{campo}` achar
// exatamente um campo que serve (número/conta/fixo/máximo pra `{n}`, dado ou grupo com `rolar` pra
// `{dado}`). O efeito é um extra: a ficha não muda. Nada aqui sabe de um RPG. Funções puras.
//
// Busca segura: o texto fixo é escapado, `{campo}` tem teto de 40 letras, números e dados têm teto
// de dígitos, um `{campo}` por padrão e só as primeiras 500 letras de cada item são lidas.
import { normalizar } from "./campos.js";

export const MAX = { padroes: 100, padrao: 200, porItem: 10, total: 200, letras: 500, desligados: 100, id: 200 };
const LIM_DADOS = 100;
const LIM_LADOS = 1000;

const PEDACO = /\{(campo|n|dado)\}/g;
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cortar = (t, max) => Array.from(t).slice(0, max).join("");
const FIM = "(?![0-9a-z])";

/** Confere um padrão: um `{campo}`, um `{n}` ou um `{dado}`, sem outras chaves e com alguma letra fixa. */
export function erroDoPadrao(texto) {
  if (typeof texto !== "string" || !texto.trim()) return "vazio";
  if (Array.from(texto).length > MAX.padrao) return `mais de ${MAX.padrao} letras`;
  const tokens = [...texto.matchAll(PEDACO)].map((m) => m[1]);
  const campo = tokens.filter((t) => t === "campo").length;
  const valor = tokens.filter((t) => t !== "campo").length;
  if (campo !== 1) return "precisa de um {campo}";
  if (valor !== 1) return "precisa de um {n} ou um {dado}";
  const fixo = texto.replace(PEDACO, "");
  if (/[{}]/.test(fixo)) return "chave { } sobrando";
  if (!/\p{L}/u.test(fixo)) return "precisa de alguma palavra fixa";
  return null;
}

/** Do JSON (`{ versao: 1, padroes: [texto] }`) pra lista de textos. null/estragado = []. */
export function lerPadroes(dados) {
  const lista = Array.isArray(dados?.padroes) ? dados.padroes : [];
  return lista.filter((p) => typeof p === "string").slice(0, MAX.padroes);
}

/** Do textarea (um por linha) pro JSON a gravar, e os erros por linha. */
export function padroesDoTexto(texto) {
  const linhas = String(texto ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const erros = [];
  linhas.forEach((l, i) => {
    const e = erroDoPadrao(l);
    if (e) erros.push(`Linha ${i + 1}: ${e}`);
  });
  if (linhas.length > MAX.padroes) erros.push(`No máximo ${MAX.padroes} padrões`);
  return { dados: { versao: 1, padroes: linhas }, erros };
}

/** Cada padrão válido vira { texto, re, tipo: "n"|"dado", sinal } (sinal: o "+"/"-" escrito antes). */
export function compilar(padroes) {
  const out = [];
  for (const p of (padroes ?? []).slice(0, MAX.padroes)) {
    if (erroDoPadrao(p)) continue;
    const norm = normalizar(p);
    const partes = norm.split(PEDACO); // [fixo, token, fixo, token, fixo]
    let re = "";
    let tipo = null;
    let sinal = 1;
    let campoNoFim = false;
    for (let i = 0; i < partes.length; i++) {
      if (i % 2 === 0) {
        re += escapar(partes[i]);
        continue;
      }
      const t = partes[i];
      if (t === "campo") {
        campoNoFim = i === partes.length - 2 && !partes[i + 1].trim();
        // no fim, guloso mas para na pontuação: "da arma x. Aumenta a força..." pega só "arma x"
        re += campoNoFim ? "([^\\n.,;]{1,40})" : "([^\\n]{1,40}?)";
      } else {
        tipo = t;
        if (/-\s*$/.test(partes[i - 1])) sinal = -1;
        re += t === "n" ? `([+-]?\\d{1,6}(?:[.,]\\d{1,3})?)${FIM}` : `([+-]?)(\\d{1,3})d(\\d{0,3})${FIM}`;
      }
    }
    const ordem = partes.filter((_, i) => i % 2 === 1);
    out.push({ texto: p, re: new RegExp(re, "g"), tipo, sinal, campoPrimeiro: ordem[0] === "campo" });
  }
  return out;
}

const PONTA = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

/** Índice nome/caminho normalizado → caminhos (grupos inclusive). */
function indice(campos) {
  const m = new Map();
  const por = (k, c) => {
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(c);
  };
  for (const [c, n] of campos?.porCaminho ?? []) {
    por(normalizar(n.nome), c);
    por(normalizar(c), c);
  }
  return m;
}

/** O campo que serve pro efeito, ou null. `{n}`: número/fixo/conta/recurso; `{dado}`: dados ou grupo com rolar. */
function alvoQueServe(campos, caminho, tipo) {
  const n = campos.porCaminho.get(caminho);
  if (!n) return null;
  if (tipo === "n") return ["numero", "valor", "formula", "recurso"].includes(n.tipo) ? caminho : null;
  if (n.tipo === "dados") return caminho;
  if (n.tipo === "grupo" && n.rolar) return n.rolar;
  return null;
}

/**
 * O trecho do `{campo}` ("a defesa", "arma x.") → { alvo } ou { motivo }. Tenta pedaços de palavras
 * seguidas, do maior pro menor; no 1º tamanho que acha campo, só vale se der um só que serve.
 */
function resolver(campos, idx, trecho, tipo) {
  const palavras = trecho.split(" ").map((p) => p.replace(PONTA, "")).filter(Boolean);
  for (let tam = palavras.length; tam >= 1; tam--) {
    const achados = new Set();
    for (let i = 0; i + tam <= palavras.length; i++) {
      for (const c of idx.get(palavras.slice(i, i + tam).join(" ")) ?? []) achados.add(c);
    }
    if (!achados.size) continue;
    const servem = new Set([...achados].map((c) => alvoQueServe(campos, c, tipo)).filter(Boolean));
    if (servem.size === 1) return { alvo: [...servem][0] };
    if (servem.size > 1) return { motivo: `"${palavras.join(" ")}" bate em mais de um campo` };
    return { motivo: `"${palavras.join(" ")}" não serve pra ${tipo === "n" ? "somar número" : "somar dado"}` };
  }
  return { motivo: `"${palavras.join(" ") || trecho}" não existe nesta ficha` };
}

const primeiroLado = (campos, alvo) => campos.porCaminho.get(alvo)?.termos?.find((t) => t.dado)?.dado.m ?? null;

/**
 * Procura os padrões nos textos e listas do cabeçalho.
 * → { efeitos: [{ id, origem, texto, trecho, padrao, alvo, n } | {..., dado: { sinal, n, m }}],
 *     avisos: [{ id, origem, texto, trecho, motivo }] }
 * O id = caminho da origem (+ [item]) + trecho: fica igual enquanto o texto não muda.
 */
export function acharEfeitos(campos, compilados) {
  const efeitos = [];
  const avisos = [];
  if (!compilados?.length || !campos?.lista) return { efeitos, avisos };
  const idx = indice(campos);
  const vistos = new Set();
  let total = 0;
  for (const no of campos.lista) {
    const textos = no.tipo === "texto" ? [[null, no.texto]] : no.tipo === "lista" ? no.itens.map((t, i) => [i, t]) : [];
    for (const [item, original] of textos) {
      if (total >= MAX.total) return { efeitos, avisos };
      if (typeof original !== "string" || !original.trim()) continue;
      const texto = normalizar(cortar(original, MAX.letras));
      const origem = item === null ? no.caminho : `${no.caminho}[${item}]`;
      let noItem = 0;
      for (const p of compilados) {
        p.re.lastIndex = 0;
        for (const m of texto.matchAll(p.re)) {
          if (noItem >= MAX.porItem || total >= MAX.total) break;
          noItem++;
          total++;
          const trecho = m[0].trim();
          let id = cortar(`${origem}|${trecho}`, MAX.id);
          for (let k = 2; vistos.has(id); k++) id = cortar(`${origem}|${trecho}`, MAX.id - 4) + `#${k}`;
          vistos.add(id);
          const base = { id, origem, texto: cortar(original, 120), trecho, padrao: p.texto };
          const trechoCampo = p.campoPrimeiro ? m[1] : p.tipo === "n" ? m[2] : m[4];
          const r = resolver(campos, idx, normalizar(trechoCampo), p.tipo);
          if (!r.alvo) {
            avisos.push({ ...base, motivo: r.motivo });
            continue;
          }
          const g = p.campoPrimeiro ? 2 : 1;
          if (p.tipo === "n") {
            const n = Number(m[g].replace(",", ".")) * p.sinal;
            if (!Number.isFinite(n) || n === 0) continue;
            efeitos.push({ ...base, alvo: r.alvo, n });
          } else {
            const qtd = Number(m[g + 1]);
            let lados = m[g + 2] === "" ? null : Number(m[g + 2]);
            if (lados === null) lados = primeiroLado(campos, r.alvo);
            if (!lados) {
              avisos.push({ ...base, motivo: `o dano de "${r.alvo}" não tem dado pra copiar o tipo` });
              continue;
            }
            if (qtd < 1 || qtd > LIM_DADOS || lados < 1 || lados > LIM_LADOS) {
              avisos.push({ ...base, motivo: "dado fora do limite" });
              continue;
            }
            const sinal = (m[g] === "-" ? -1 : 1) * p.sinal;
            efeitos.push({ ...base, alvo: r.alvo, dado: { sinal, n: qtd, m: lados } });
          }
        }
      }
    }
  }
  return { efeitos, avisos };
}

/** Só os ligados (os ids em `desligados` ficam de fora). */
export const ligados = (efeitos, desligados) => {
  const fora = new Set(desligados ?? []);
  return (efeitos ?? []).filter((e) => !fora.has(e.id));
};

/** Junta dados de efeito nas partes de um campo de dados: mesmo lado e sinal soma a quantidade. */
export function somarDados(partes, dados) {
  const out = partes.map((p) => (p.dado ? { ...p, dado: { ...p.dado } } : { ...p }));
  for (const d of dados) {
    const igual = out.find((p) => p.dado && p.dado.m === d.m && p.sinal === d.sinal);
    if (igual) igual.dado.n = Math.min(LIM_DADOS, igual.dado.n + d.n);
    else {
      let ultimo = -1;
      out.forEach((p, i) => p.dado && (ultimo = i));
      out.splice(ultimo + 1, 0, { sinal: d.sinal, dado: { n: d.n, m: d.m } });
    }
  }
  return out;
}

/** Texto curto pra tela: "Pele de Pedra: +2". */
export const rotuloDoEfeito = (e) => `${e.texto}: ${e.dado ? `${e.dado.sinal < 0 ? "−" : "+"}${e.dado.n}d${e.dado.m}` : `${e.n > 0 ? "+" : "−"}${String(Math.abs(e.n)).replace(".", ",")}`}`;
