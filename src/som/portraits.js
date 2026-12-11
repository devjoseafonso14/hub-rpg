// Portraits com câmera na live (VDO.Ninja). Só contas, sem React: testável com `node --test`.
// O arquivo fica em `.hub/portraits.json`:
// { versao: 1, privacidade, portraits: [{ id, personagem, jogador?, link?, imagem?, ficha?, numeros? }],
//   arranjos: [{ nome, molduras: { [id]: { x, y, l, a } } }], atual }
// (x, y, l = largura, a = altura, em % da tela da live; moldura no arranjo = ligada)
// O link é o de VER do VDO.Ninja (`?view=`), guardado só com `view` e `password`. O endereço do iframe
// é montado aqui (`srcDaCamera`), sempre com `noaudio` (a voz vem do Discord). Espelho no Rust:
// `ler_url_camera` em `pacote.rs`, com a mesma tabela de casos (`casos-link-camera.json`).
// ficha = um .md do RPG; numeros = até 3 caminhos de campos numéricos dela (`pv`, `arma.carga`),
// mostrados na moldura com as condições do estado (`.hub/estado/`). O resumo vai só na mensagem pra
// live, nunca pro arquivo.
import { numerosDaFicha } from "../ficha/campos.js";
import { valorDe, vazio as estadoVazio } from "../ficha/estado.js";
import { LIMITES } from "../ficha/numeros.js";

const MAX_URL = 2000;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_LIGADAS = 6;
export const MAX_PORTRAITS = 50;
export const MAX_ARRANJOS = 50;
export const MAX_TEXTO = 80;
/** Números e condições da ficha na moldura. */
export const MAX_NUMEROS = 3;
export const MAX_CONDICOES = 3;
/** Menor largura/altura de uma moldura, em %. */
export const MINIMO = 5;
const PADRAO = { l: 16, a: 28 };

/**
 * Link de ver a câmera do VDO.Ninja que pode ser guardado: só `https://vdo.ninja`, sem usuário/senha,
 * sem `#`, sem porta, sem `%` na query, um `view` só (letras, números, `_`, `-`) e `password` opcional
 * com as mesmas letras. Link de convite (`push`) não serve. Devolve `https://vdo.ninja/?view=ID[&password=S]`
 * (o resto é jogado fora) ou null.
 */
export function linkDeCamera(texto) {
  if (typeof texto !== "string") return null;
  const t = texto.trim();
  if (!t || t.length > MAX_URL || /[\s\p{Cc}#]/u.test(t)) return null;
  let url;
  try {
    url = new URL(t);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (url.hostname.replace(/\.$/, "") !== "vdo.ninja" || url.search.includes("%")) return null;
  const p = url.searchParams;
  if (p.has("push")) return null;
  const view = p.getAll("view");
  const senha = p.getAll("password");
  if (view.length !== 1 || !ID.test(view[0]) || senha.length > 1 || senha.some((s) => !ID.test(s))) return null;
  return `https://vdo.ninja/?view=${view[0]}${senha.length ? `&password=${senha[0]}` : ""}`;
}

/** Por que o link não serve, em palavras simples (null = serve ou está vazio). */
export function motivoDoLink(texto) {
  if (!texto?.trim() || linkDeCamera(texto)) return null;
  if (/[?&]push=/.test(texto)) return "Esse é o link de convite. Cole o link de ver a câmera (o que tem “view=”).";
  return "Esse não é um link de ver câmera do VDO.Ninja (https://vdo.ninja/?view=...).";
}

/** Endereço do iframe na live: sem som, sem os botões do VDO.Ninja e, com privacidade, pelo servidor deles. */
export function srcDaCamera(link, privacidade) {
  const base = linkDeCamera(link);
  if (!base) return null;
  const url = new URL(base);
  url.searchParams.set("noaudio", "");
  url.searchParams.set("cleanoutput", "");
  if (privacidade) url.searchParams.set("relay", "");
  return url.href;
}

const LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Texto aleatório de `n` letras e números (sem viés: sorteio fora da faixa é descartado). */
export function sortear(n) {
  let saida = "";
  while (saida.length < n) {
    for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) {
      if (b < 248 && saida.length < n) saida += LETRAS[b % 62];
    }
  }
  return saida;
}

/** O par de links: convite pro jogador (câmera sem microfone) e o de ver, que fica no portrait. */
export function criarLinks(privacidade, sorteio = sortear) {
  const id = sorteio(10);
  const senha = sorteio(12);
  const convite = new URL("https://vdo.ninja/");
  convite.searchParams.set("push", id);
  convite.searchParams.set("password", senha);
  convite.searchParams.set("webcam", "");
  convite.searchParams.set("audiodevice", "0");
  if (privacidade) convite.searchParams.set("relay", "");
  return { convite: convite.href, ver: `https://vdo.ninja/?view=${id}&password=${senha}` };
}

// ---------- molduras ----------

const presa = (n, min, max) => Math.min(max, Math.max(min, n));
const duasCasas = (n) => Math.round(n * 100) / 100;
const numero = (n, padrao) => (typeof n === "number" && Number.isFinite(n) ? n : padrao);

/** Moldura dentro da tela: tamanho entre o mínimo e 100%, sem sair pela borda. NaN vira o padrão. */
export function limparMoldura(m) {
  const l = duasCasas(presa(numero(m?.l, PADRAO.l), MINIMO, 100));
  const a = duasCasas(presa(numero(m?.a, PADRAO.a), MINIMO, 100));
  const x = duasCasas(presa(numero(m?.x, 0), 0, 100 - l));
  const y = duasCasas(presa(numero(m?.y, 0), 0, 100 - a));
  return { x, y, l, a };
}

/** Arrasta a moldura `dx`, `dy` (em %), sem sair da tela. */
export const mover = (m, dx, dy) => limparMoldura({ ...m, x: m.x + numero(dx, 0), y: m.y + numero(dy, 0) });

/** Puxa o canto de baixo à direita: o canto de cima fica parado. */
export function redimensionar(m, dl, da) {
  const l = presa(m.l + numero(dl, 0), MINIMO, 100 - m.x);
  const a = presa(m.a + numero(da, 0), MINIMO, 100 - m.y);
  return limparMoldura({ ...m, l, a });
}

/** Lugar de uma moldura que acabou de ligar: em fila, na parte de baixo da tela. */
export function posicaoNova(quantas) {
  const k = quantas % MAX_LIGADAS;
  return limparMoldura({ x: 1 + k * (PADRAO.l + 0.5), y: 100 - PADRAO.a - 2, ...PADRAO });
}

// ---------- o arquivo ----------

/** Texto de nome: sem caracteres de controle, sem espaço nas pontas, até 80 caracteres. */
export function textoCurto(v) {
  if (typeof v !== "string") return "";
  return Array.from(v.replace(/\p{Cc}/gu, "").trim()).slice(0, MAX_TEXTO).join("").trim();
}

/** Caminho de arquivo do RPG: relativo e sem `..` (o Rust confere de novo ao ler). */
export const caminhoOk = (c) =>
  typeof c === "string" && c.length > 0 && c.length <= 1000 && !/^[\\/]|:|(^|[\\/])\.\.([\\/]|$)/.test(c);

export const vazio = () => ({ versao: 1, privacidade: true, portraits: [], arranjos: [{ nome: "Todos", molduras: {} }], atual: "Todos" });

/** Um portrait limpo, ou null. */
function limparPortrait(p) {
  if (!p || typeof p !== "object" || typeof p.id !== "string" || !ID.test(p.id)) return null;
  const personagem = textoCurto(p.personagem);
  if (!personagem) return null;
  const limpo = { id: p.id, personagem };
  const jogador = textoCurto(p.jogador);
  if (jogador) limpo.jogador = jogador;
  const link = linkDeCamera(p.link);
  if (link) limpo.link = link;
  if (caminhoOk(p.imagem)) limpo.imagem = p.imagem;
  if (ehFicha(p.ficha)) {
    limpo.ficha = p.ficha;
    const numeros = limparNumeros(p.numeros);
    if (numeros.length) limpo.numeros = numeros;
  }
  return limpo;
}

/** Caminho de uma ficha: caminho bom terminado em `.md`. */
export const ehFicha = (c) => caminhoOk(c) && /\.md$/i.test(c);

/** Caminhos de números escolhidos: textos não vazios, sem repetir, até 200 caracteres, no máximo 3. */
export function limparNumeros(v) {
  const saida = [];
  for (const n of Array.isArray(v) ? v : []) {
    if (typeof n !== "string" || !n.trim() || Array.from(n).length > LIMITES.caminho || saida.includes(n)) continue;
    saida.push(n);
    if (saida.length === MAX_NUMEROS) break;
  }
  return saida;
}

const cortar = (t, max) => Array.from(t).slice(0, max).join("");

/**
 * O que a moldura mostra da ficha: `lista` = números da ficha ([{ nome, valor, atual?, max? }], de
 * `numerosDaFicha`; sem `atual`, sai do estado), `estado` = o da ficha (`doDisco`, ou null = sem estado),
 * `escolhidos` = caminhos do portrait. Número que sumiu da ficha sai.
 * → { numeros: [{ nome, atual, original, max? }], condicoes: [até 3], mais }
 */
export function resumoDaFicha(lista, estado, escolhidos) {
  const e = estado && estado.campos ? estado : estadoVazio();
  const numeros = [];
  for (const nome of limparNumeros(escolhidos)) {
    const n = (Array.isArray(lista) ? lista : []).find((x) => x.nome === nome);
    if (!n) continue;
    const atual = n.atual !== undefined ? n.atual : valorDe(e, nome, n.valor).atual;
    const item = { nome, atual: typeof atual === "number" && Number.isFinite(atual) ? atual : n.valor, original: n.valor };
    if (typeof n.max === "number" && Number.isFinite(n.max)) item.max = n.max;
    numeros.push(item);
  }
  const todas = (Array.isArray(e.condicoes) ? e.condicoes : []).filter((c) => typeof c === "string" && c.trim());
  return {
    numeros,
    condicoes: todas.slice(0, MAX_CONDICOES).map((c) => cortar(c, LIMITES.condicao)),
    mais: Math.max(0, todas.length - MAX_CONDICOES),
  };
}

/** Fichas dos portraits ligados no arranjo atual (sem repetir). */
export function fichasLigadas(arq) {
  const ligadas = arranjoAtual(arq).molduras;
  return [...new Set(arq.portraits.filter((p) => p.ficha && Object.hasOwn(ligadas, p.id)).slice(0, MAX_LIGADAS).map((p) => p.ficha))];
}

/**
 * O arquivo como o painel usa: o que não presta sai (id repetido, link repetido perde o link, moldura
 * de portrait que não existe), nunca fica sem arranjo, `atual` sempre existe. Sem arquivo = vazio.
 */
export function normalizar(arq) {
  if (!arq || typeof arq !== "object" || Array.isArray(arq)) return vazio();
  const portraits = [];
  const ids = new Set();
  const links = new Set();
  for (const p of Array.isArray(arq.portraits) ? arq.portraits : []) {
    const q = limparPortrait(p);
    if (!q || ids.has(q.id) || portraits.length >= MAX_PORTRAITS) continue;
    if (q.link && links.has(q.link)) delete q.link;
    if (q.link) links.add(q.link);
    ids.add(q.id);
    portraits.push(q);
  }
  const arranjos = [];
  for (const a of Array.isArray(arq.arranjos) ? arq.arranjos : []) {
    const nome = textoCurto(a?.nome);
    if (!nome || arranjos.some((x) => x.nome === nome) || arranjos.length >= MAX_ARRANJOS) continue;
    const molduras = {};
    const dadas = a.molduras && typeof a.molduras === "object" && !Array.isArray(a.molduras) ? a.molduras : {};
    for (const p of portraits) {
      if (Object.hasOwn(dadas, p.id) && Object.keys(molduras).length < MAX_LIGADAS) molduras[p.id] = limparMoldura(dadas[p.id]);
    }
    arranjos.push({ nome, molduras });
  }
  if (!arranjos.length) arranjos.push({ nome: "Todos", molduras: {} });
  const atual = arranjos.some((a) => a.nome === arq.atual) ? arq.atual : arranjos[0].nome;
  return { versao: 1, privacidade: arq.privacidade !== false, portraits, arranjos, atual };
}

export const arranjoAtual = (arq) => arq.arranjos.find((a) => a.nome === arq.atual) ?? arq.arranjos[0];

const comArranjo = (arq, fn) => ({
  ...arq,
  arranjos: arq.arranjos.map((a) => (a.nome === arranjoAtual(arq).nome ? { ...a, molduras: fn(a.molduras) } : a)),
});

/** Outro portrait (fora `id`) já usa este link? */
export const linkRepetido = (arq, link, id) => Boolean(link) && arq.portraits.some((p) => p.id !== id && p.link === link);

/** Junta um portrait novo (id sorteado) ou muda um que existe. Campos inválidos saem (ver `limparPortrait`). */
export function salvarPortrait(arq, campos, sorteio = sortear) {
  const id = campos.id ?? sorteio(8);
  const limpo = limparPortrait({ ...campos, id });
  if (!limpo || linkRepetido(arq, limpo.link, id)) return arq;
  const existe = arq.portraits.some((p) => p.id === id);
  if (!existe && arq.portraits.length >= MAX_PORTRAITS) return arq;
  return { ...arq, portraits: existe ? arq.portraits.map((p) => (p.id === id ? limpo : p)) : [...arq.portraits, limpo] };
}

/** Tira o portrait e a moldura dele de todos os arranjos. */
export function apagarPortrait(arq, id) {
  return {
    ...arq,
    portraits: arq.portraits.filter((p) => p.id !== id),
    arranjos: arq.arranjos.map((a) => {
      const { [id]: _, ...resto } = a.molduras;
      return { ...a, molduras: resto };
    }),
  };
}

/** Liga (na fila de baixo) ou desliga a moldura no arranjo atual. Acima de 6 ligadas, não liga. */
export function ligar(arq, id, sim) {
  const molduras = arranjoAtual(arq).molduras;
  if (sim === Object.hasOwn(molduras, id) || !arq.portraits.some((p) => p.id === id)) return arq;
  if (sim && Object.keys(molduras).length >= MAX_LIGADAS) return arq;
  return comArranjo(arq, (m) => {
    if (sim) return { ...m, [id]: posicaoNova(Object.keys(m).length) };
    const { [id]: _, ...resto } = m;
    return resto;
  });
}

/** Grava onde a moldura ficou (no arranjo atual). Igual ao que já estava = sem mudança. */
export function moverMoldura(arq, id, moldura) {
  const antes = arranjoAtual(arq).molduras[id];
  if (!antes) return arq;
  const nova = limparMoldura(moldura);
  if (["x", "y", "l", "a"].every((k) => nova[k] === antes[k])) return arq;
  return comArranjo(arq, (m) => ({ ...m, [id]: nova }));
}

/** Guarda o jeito atual com um nome (nome que já existe é trocado) e passa a usar ele. */
export function salvarArranjo(arq, nome) {
  const n = textoCurto(nome);
  if (!n) return arq;
  const molduras = { ...arranjoAtual(arq).molduras };
  const existe = arq.arranjos.some((a) => a.nome === n);
  if (!existe && arq.arranjos.length >= MAX_ARRANJOS) return arq;
  const arranjos = existe ? arq.arranjos.map((a) => (a.nome === n ? { nome: n, molduras } : a)) : [...arq.arranjos, { nome: n, molduras }];
  return { ...arq, arranjos, atual: n };
}

export const trocarArranjo = (arq, nome) => (arq.arranjos.some((a) => a.nome === nome) ? { ...arq, atual: nome } : arq);

/** Apaga um arranjo. O atual apagado passa pro primeiro; nunca fica sem nenhum. */
export function apagarArranjo(arq, nome) {
  let arranjos = arq.arranjos.filter((a) => a.nome !== nome);
  if (arranjos.length === arq.arranjos.length) return arq;
  if (!arranjos.length) arranjos = [{ nome: "Todos", molduras: {} }];
  const atual = arranjos.some((a) => a.nome === arq.atual) ? arq.atual : arranjos[0].nome;
  return { ...arq, arranjos, atual };
}

/**
 * O que a live mostra: só as molduras ligadas no arranjo atual, com o link conferido de novo.
 * `fichas` (opcional) = Map caminho → { campos, estado } (ou { lista, estado }) lido pela mesa: vira o resumo `m.ficha`.
 */
export function moldurasParaLive(arq, rpg, cor, fichas) {
  const ligadas = arranjoAtual(arq).molduras;
  const molduras = arq.portraits
    .filter((p) => Object.hasOwn(ligadas, p.id))
    .slice(0, MAX_LIGADAS)
    .map((p) => {
      const m = { id: p.id, personagem: p.personagem, jogador: p.jogador ?? "", rpg, ...limparMoldura(ligadas[p.id]) };
      const link = linkDeCamera(p.link);
      if (link) m.link = link;
      if (caminhoOk(p.imagem)) m.imagem = p.imagem;
      const f = p.ficha ? fichas?.get(p.ficha) : null;
      if (f?.campos) m.ficha = resumoDaFicha(numerosDaFicha(f.campos, f.estado?.campos ? f.estado : null), f.estado, p.numeros);
      else if (f?.lista) m.ficha = resumoDaFicha(f.lista, f.estado, p.numeros);
      return m;
    });
  return { cor, privacidade: arq.privacidade !== false, molduras };
}

/** Na live: uma moldura sendo arrastada na mesa (`{ id, x, y, l, a }`), sem mexer nas outras. */
export function moverNaLive(portraits, { id, x, y, l, a }) {
  if (!portraits?.molduras.some((m) => m.id === id)) return portraits;
  const nova = limparMoldura({ x, y, l, a });
  return { ...portraits, molduras: portraits.molduras.map((m) => (m.id === id ? { ...m, ...nova } : m)) };
}
