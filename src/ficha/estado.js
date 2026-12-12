// Estado em jogo de uma ficha (etapa 10, ficha modular): o que muda na sessão, guardado em
// `.hub/estado/<ficha>.json` (o .md só muda no "Gravar na ficha"). Formato (versão 2):
//   { versao: 2, campos: { "pv": { atual: 7, base: 9 }, "atributos.força": { bonus: 2 } },
//     condicoes: ["Caído"], notas: "" }
// A chave é o caminho do campo (`campos.js`). `atual` = o valor em jogo, `base` = o da ficha quando
// foi mexido pela 1ª vez (se a ficha agora diz outro, a faixa avisa "a ficha mudou"), `bonus` = o
// bônus na hora (soma no número, na conta ou no máximo). Os três são opcionais, mas não todos.
// A versão 1 (`numeros` por nome) é lida e vira a 2: o nome antigo já é o caminho.
// Fase F: `desligados: [id]` (opcional) = os efeitos de habilidade que o mestre desligou nesta ficha.
// Funções puras (node --test); a store fica em `useEstados.js`.
import { LIMITES } from "./numeros.js";

export const VERSAO = 2;

// sem protótipo: um campo chamado "__proto__" é só mais um nome
const mapa = (entradas = []) => Object.assign(Object.create(null), Object.fromEntries(entradas));

export function vazio() {
  return { versao: VERSAO, campos: mapa(), condicoes: [], notas: "", desligados: [] };
}

/** Do JSON lido (já conferido pelo Rust) pro formato da store. null (sem arquivo) = vazio. */
export function doDisco(dados) {
  if (!dados) return vazio();
  const lidos = dados.campos ?? dados.numeros ?? {};
  return {
    versao: VERSAO,
    // números passam pelo mesmo limite da gravação (a v1 não tinha teto: 2e9 viraria erro no Rust)
    campos: mapa(Object.entries(lidos).map(([k, v]) => [k, limparEntrada(v)])),
    condicoes: [...(dados.condicoes ?? [])],
    notas: dados.notas ?? "",
    desligados: limparDesligados(dados.desligados),
  };
}

const MAX_DESLIGADOS = 100;
const MAX_ID = 200;
function limparDesligados(v) {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter((x) => typeof x === "string" && x && Array.from(x).length <= MAX_ID))].slice(0, MAX_DESLIGADOS);
}

/** Fase F: liga (`ligado` true) ou desliga um efeito de habilidade nesta ficha. */
export function alternarEfeito(e, id, ligado) {
  const atual = e.desligados ?? [];
  if (ligado) return atual.includes(id) ? { ...e, desligados: atual.filter((x) => x !== id) } : e;
  if (atual.includes(id) || typeof id !== "string" || !id || Array.from(id).length > MAX_ID) return e;
  return { ...e, desligados: [...atual, id].slice(-MAX_DESLIGADOS) };
}

/** Fase F: tira os desligados que a ficha não tem mais (só quando o estado já vai gravar). */
export function limparOrfaos(e, ids) {
  const vivos = new Set(ids);
  const d = (e.desligados ?? []).filter((x) => vivos.has(x));
  return d.length === (e.desligados ?? []).length ? e : { ...e, desligados: d };
}

/** Pro disco: objeto simples com a mesma ordem de chaves (o que o Rust espera). */
export function praDisco(e) {
  const out = { versao: VERSAO, campos: { ...e.campos }, condicoes: e.condicoes, notas: e.notas };
  // só aparece quando há algo desligado: o estado de quem não usa efeitos fica igual ao de antes
  if (e.desligados?.length) out.desligados = [...e.desligados];
  return out;
}

const arredondar = (n) => {
  const r = Math.round(n * 1e6) / 1e6;
  const limitado = Math.max(-LIMITES.valor, Math.min(LIMITES.valor, r));
  return limitado === 0 ? 0 : limitado;
};

function limparEntrada(v) {
  const out = {};
  for (const k of ["atual", "base", "bonus"]) if (typeof v?.[k] === "number" && Number.isFinite(v[k])) out[k] = arredondar(v[k]);
  return out;
}

const tem = (e, nome) => Object.hasOwn(e.campos, nome);
const cheio = (e) => Object.keys(e.campos).length >= LIMITES.campos;

/** Valor na tela: { atual, original, base, mudou } (mudou = a ficha tem outro valor desde a 1ª mexida). */
export function valorDe(e, nome, original) {
  const n = tem(e, nome) ? e.campos[nome] : null;
  const mexido = !!n && n.atual !== undefined;
  return {
    atual: mexido ? n.atual : original,
    original,
    base: n?.base,
    mudou: mexido && n.base !== undefined && n.base !== original,
  };
}

/** Bônus na hora do campo (0 = nenhum). */
export const bonusDe = (e, nome) => (tem(e, nome) && typeof e.campos[nome].bonus === "number" ? e.campos[nome].bonus : 0);

/** Troca (ou põe no fim) a entrada do campo; entrada vazia sai. */
function comCampo(e, nome, campo) {
  const sai = Object.keys(campo).length === 0;
  const entradas = Object.entries(e.campos)
    .filter(([k]) => k !== nome || !sai)
    .map(([k, v]) => (k === nome ? [k, campo] : [k, v]));
  if (!tem(e, nome) && !sai) entradas.push([nome, campo]);
  return { ...e, campos: mapa(entradas) };
}

/** Põe o valor atual (guarda a base na 1ª vez). */
export function definir(e, nome, original, valor) {
  const antes = tem(e, nome) ? e.campos[nome] : null;
  if (!antes && cheio(e)) return e;
  return comCampo(e, nome, { ...antes, atual: arredondar(valor), base: antes?.base ?? original });
}

export function mexer(e, nome, original, delta) {
  return definir(e, nome, original, valorDe(e, nome, original).atual + delta);
}

/** Bônus na hora: 0 tira o bônus (e a entrada some se não sobrar nada). */
export function definirBonus(e, nome, valor) {
  const antes = tem(e, nome) ? e.campos[nome] : null;
  const b = arredondar(Number(valor) || 0);
  if (!antes && (b === 0 || cheio(e))) return e;
  const campo = { ...antes };
  if (b === 0) delete campo.bonus;
  else campo.bonus = b;
  return comCampo(e, nome, campo);
}

/** A ficha mudou: "Usar o da ficha" (atual = base = o novo valor). */
export function usarDaFicha(e, nome, original) {
  const antes = tem(e, nome) ? e.campos[nome] : null;
  return comCampo(e, nome, { ...antes, atual: original, base: original });
}

/** A ficha mudou: "Manter" o atual e aceitar o novo valor da ficha como base. */
export function manter(e, nome, original) {
  if (!tem(e, nome) || e.campos[nome].atual === undefined) return e;
  return comCampo(e, nome, { ...e.campos[nome], base: original });
}

/** Depois do "Gravar na ficha": a ficha já diz o valor em jogo, então sai `atual`/`base` (o bônus fica). */
export function gravado(e, nome) {
  if (!tem(e, nome)) return e;
  const resto = { ...e.campos[nome] };
  delete resto.atual;
  delete resto.base;
  return comCampo(e, nome, resto);
}

/**
 * Depois do Salvar do modo edição: leva o estado em jogo pros caminhos novos (`trocas` = antigo →
 * novo). Quem chega por cima de uma entrada que já existia fica no lugar dela (nada repetido).
 */
export function moverCampos(e, trocas) {
  if (!trocas?.size) return e;
  const novos = new Map();
  for (const [k, v] of Object.entries(e.campos)) {
    const destino = trocas.get(k) ?? k;
    if (trocas.has(k) || !novos.has(destino)) novos.set(destino, { ...v });
  }
  return { ...e, campos: mapa([...novos]) };
}

/** Fase D: tira o que estava em jogo nesses campos (viraram valor fixo, que não tem estado). */
export function largarCampos(e, nomes) {
  const fora = new Set(nomes ?? []);
  if (!Object.keys(e.campos).some((k) => fora.has(k))) return e;
  return { ...e, campos: mapa(Object.entries(e.campos).filter(([k]) => !fora.has(k))) };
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
