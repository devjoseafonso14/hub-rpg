// Estado em jogo de uma ficha (etapa 10): o que muda na sessão, guardado em
// `.hub/estado/<ficha>.json` (o .md nunca muda). Formato:
//   { versao: 1, numeros: { pv: { atual: 23, base: 30 } }, condicoes: ["Caído"], notas: "" }
// `base` = o valor da ficha quando o número foi mexido pela 1ª vez; se a ficha agora diz outro,
// a faixa avisa "a ficha mudou". Funções puras (node --test); a store fica em `useEstados.js`.
import { LIMITES } from "./numeros.js";

export const VERSAO = 1;

// sem protótipo: um campo chamado "__proto__" é só mais um nome
const mapa = (entradas = []) => Object.assign(Object.create(null), Object.fromEntries(entradas));

export function vazio() {
  return { versao: VERSAO, numeros: mapa(), condicoes: [], notas: "" };
}

/** Do JSON lido (já conferido pelo Rust) pro formato da store. null (sem arquivo) = vazio. */
export function doDisco(dados) {
  if (!dados) return vazio();
  return {
    versao: VERSAO,
    numeros: mapa(Object.entries(dados.numeros ?? {})),
    condicoes: [...(dados.condicoes ?? [])],
    notas: dados.notas ?? "",
  };
}

/** Pro disco: objeto simples com a mesma ordem de chaves (o que o Rust espera). */
export function praDisco(e) {
  return { versao: VERSAO, numeros: { ...e.numeros }, condicoes: e.condicoes, notas: e.notas };
}

const arredondar = (n) => {
  const r = Math.round(n * 1e6) / 1e6;
  const limitado = Math.max(-LIMITES.valor, Math.min(LIMITES.valor, r));
  return limitado === 0 ? 0 : limitado;
};

const tem = (e, nome) => Object.hasOwn(e.numeros, nome);

/** Valor na tela: { atual, original, mudou } (mudou = a ficha tem outro valor desde a 1ª mexida). */
export function valorDe(e, nome, original) {
  const n = tem(e, nome) ? e.numeros[nome] : null;
  return {
    atual: n ? n.atual : original,
    original,
    base: n?.base,
    mudou: !!n && n.base !== undefined && n.base !== original,
  };
}

function comNumero(e, nome, numero) {
  return { ...e, numeros: mapa([...Object.entries(e.numeros), [nome, numero]]) };
}

/** Põe o valor atual (guarda a base na 1ª vez). */
export function definir(e, nome, original, valor) {
  const antes = tem(e, nome) ? e.numeros[nome] : null;
  const base = antes?.base ?? original;
  if (!antes && Object.keys(e.numeros).length >= LIMITES.numeros) return e;
  return comNumero(e, nome, { atual: arredondar(valor), base });
}

export function mexer(e, nome, original, delta) {
  return definir(e, nome, original, valorDe(e, nome, original).atual + delta);
}

/** A ficha mudou: "Usar o da ficha" (atual = base = o novo valor). */
export function usarDaFicha(e, nome, original) {
  return comNumero(e, nome, { atual: original, base: original });
}

/** A ficha mudou: "Manter" o atual e aceitar o novo valor da ficha como base. */
export function manter(e, nome, original) {
  if (!tem(e, nome)) return e;
  return comNumero(e, nome, { ...e.numeros[nome], base: original });
}

/** Condição limpa (sem espaços nas pontas, até o limite) ou null. */
export function limparCondicao(texto) {
  const s = typeof texto === "string" ? texto.trim() : "";
  if (!s) return null;
  return Array.from(s).slice(0, LIMITES.condicao).join("").trimEnd();
}

export function porCondicao(e, texto) {
  const c = limparCondicao(texto);
  if (!c || e.condicoes.length >= LIMITES.condicoes) return e;
  if (e.condicoes.some((x) => x.toLowerCase() === c.toLowerCase())) return e;
  return { ...e, condicoes: [...e.condicoes, c] };
}

export function tirarCondicao(e, i) {
  return { ...e, condicoes: e.condicoes.filter((_, k) => k !== i) };
}

export function mudarNotas(e, texto) {
  return { ...e, notas: Array.from(String(texto ?? "")).slice(0, LIMITES.notas).join("") };
}

/**
 * Grava com espera: cada `agendar(chave)` adia a gravação `espera` ms; só existe timer depois de
 * uma mudança, e ele some ao gravar. Não grava se o JSON é igual ao último gravado.
 * `salvar(chave, valor)` devolve uma Promise; `aoPular(chave)` = nada mudou desde a última gravação. `relogio` é injetável pros testes.
 */
export function criarGravador({ salvar, aoPular = () => {}, espera = 600, relogio = globalThis }) {
  const timers = new Map();
  const ultimos = new Map(); // chave → JSON gravado (ou lido) por último
  const obter = new Map(); // chave → função que dá o estado atual
  const emVoo = new Map(); // chave → gravação em andamento (o fechar espera por ela)

  function gravar(chave) {
    timers.delete(chave);
    const valor = obter.get(chave)();
    const json = JSON.stringify(valor);
    const antes = emVoo.get(chave) ?? Promise.resolve();
    // uma de cada vez por ficha: a nova espera a anterior terminar (dê certo ou não)
    const promessa = antes
      .catch(() => {})
      .then(async () => {
        if (ultimos.get(chave) === json) return aoPular(chave);
        await salvar(chave, valor);
        ultimos.set(chave, json);
      });
    emVoo.set(chave, promessa);
    const limpar = () => emVoo.get(chave) === promessa && emVoo.delete(chave);
    promessa.then(limpar, limpar);
    return promessa;
  }

  return {
    /** O que está no disco agora (ao carregar), pra não regravar o mesmo. */
    conhecer(chave, valor) {
      ultimos.set(chave, JSON.stringify(valor));
    },
    agendar(chave, fn) {
      obter.set(chave, fn);
      relogio.clearTimeout(timers.get(chave));
      timers.set(chave, relogio.setTimeout(() => gravar(chave).catch(() => {}), espera));
    },
    /** Grava já o que está esperando e espera as gravações em andamento (de uma chave ou de todas). Rejeita se alguma falhar. */
    descarregar(chave) {
      const quer = (c) => chave === undefined || c === chave;
      const chaves = [...timers.keys()].filter(quer);
      for (const c of chaves) relogio.clearTimeout(timers.get(c));
      const voando = [...emVoo].filter(([c]) => quer(c) && !chaves.includes(c)).map(([, p]) => p);
      return Promise.all([...voando, ...chaves.map(gravar)]);
    },
    pendentes: () => timers.size,
    temPendente: (chave) => timers.has(chave),
    emVoo: () => emVoo.size,
  };
}
