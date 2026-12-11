// Rolar dados da ficha (fase A). O sorteio usa `crypto.getRandomValues` (o gerador do sistema, o
// mesmo das senhas), não `Math.random` (um gerador previsível feito pra velocidade). E sem viés:
// um número de 32 bits só vale se ficar abaixo do maior múltiplo de M (`2^32 − 2^32 mod M`); senão
// sorteia de novo. Assim cada face tem exatamente a mesma chance (o "resto da divisão" puro daria
// leve vantagem às faces baixas). Funções puras (node --test); o sorteio é injetável.
import { formatar, textoDosDados } from "./campos.js";

const MAX_HISTORICO = 10;
const MAX_TITULO = 80;
const MAX_DETALHE = 300;
const DOIS_32 = 2 ** 32;

/**
 * Sorteador de 1 a M. `encher(buf)` põe números de 32 bits num Uint32Array (o padrão é o do sistema);
 * nos testes, uma sequência fixa. Um só Uint32Array(1), reusado.
 */
export function criarSorteio(encher = (b) => globalThis.crypto.getRandomValues(b)) {
  const buf = new Uint32Array(1);
  return (m) => {
    const limite = DOIS_32 - (DOIS_32 % m);
    for (;;) {
      encher(buf);
      if (buf[0] < limite) return (buf[0] % m) + 1;
    }
  };
}

let padrao = null;
const sorteioPadrao = (m) => (padrao ??= criarSorteio())(m);

/**
 * Rola as partes de um campo de dados (`calcular(...).get(caminho).partes`, já com os valores em jogo).
 * → { expressao: "1d4+8", dados: [{ sinal, n, m, faces: [3] }], total }
 */
export function rolar(partes, sortear = sorteioPadrao) {
  let total = 0;
  const dados = [];
  for (const p of partes ?? []) {
    if (p.dado) {
      const faces = Array.from({ length: p.dado.n }, () => sortear(p.dado.m));
      const soma = faces.reduce((a, b) => a + b, 0);
      dados.push({ sinal: p.sinal, n: p.dado.n, m: p.dado.m, faces });
      total += p.sinal * soma;
    } else total += p.sinal * p.numero;
  }
  return { expressao: textoDosDados(partes ?? []), dados, total: Math.round(total * 1e6) / 1e6 };
}

/**
 * Fase D: "critico" se houver dado de 2 lados ou mais e TODOS os dados (de todos os grupos)
 * tirarem o máximo; "falha" se todos tirarem 1; senão null. Número fixo não conta; dado de 1 lado
 * não marca (máximo = mínimo).
 */
export function marcaDaRolagem(r) {
  const faces = [];
  for (const d of r?.dados ?? []) {
    if (d.m < 2) return null;
    for (const f of d.faces) faces.push([f, d.m]);
  }
  if (!faces.length) return null;
  if (faces.every(([f, m]) => f === m)) return "critico";
  if (faces.every(([f]) => f === 1)) return "falha";
  return null;
}

const cortar = (t, max) => Array.from(String(t)).slice(0, max).join("");

/** Linha do histórico: { titulo, expressao, detalhe, total } com o texto já limitado. */
export function linhaDaRolagem(titulo, r) {
  const detalhe = r.dados.map((d) => `${d.sinal < 0 ? "−" : ""}[${d.faces.join(", ")}]`).join(" ");
  return {
    titulo: cortar(titulo, MAX_TITULO),
    expressao: cortar(r.expressao, MAX_DETALHE),
    detalhe: cortar(detalhe, MAX_DETALHE),
    total: formatar(r.total),
    marca: marcaDaRolagem(r),
  };
}

/** Põe a rolagem nova na frente e corta em 10. */
export const noHistorico = (historico, linha) => [linha, ...(historico ?? [])].slice(0, MAX_HISTORICO);
