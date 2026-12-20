// Portraits com câmera na live (VDO.Ninja). Só contas, sem React: testável com `node --test`.
// O arquivo fica em `.hub/portraits.json`:
// { versao: 2, privacidade, encaixe?: false,
//   portraits: [{ id, personagem, jogador?, link?, imagem?, ficha?, numeros?,
//                 token?: { imagem, x, y, l }, borda?: "#rrggbb" | "nenhuma", semNome?: true }],
//   arranjos: [{ nome, molduras: { [id]: { x, y, l, a } },
//                arte?: { imagem, fundo?, vagaCor?, tolerancia, vagas? } }], atual }
// (x, y, l = largura, a = altura, em % da tela da live; moldura no arranjo = ligada)
// Versão 1 é lida igual (as chaves novas são opcionais) e vira 2 só quando o painel grava uma mudança.
// Espelho no Rust: `limpar_portraits` em `pacote.rs`, com a mesma tabela (`casos-portraits.json`).
// Valor ruim: objeto com campo obrigatório ruim (token/arte sem imagem boa) sai inteiro; campo
// opcional ruim sai sozinho; número fora da faixa é preso na faixa.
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
/** Molduras ligadas ao mesmo tempo (era 6 até a fase 3 dos portraits 2; um HUB antigo corta pra 6). */
export const MAX_LIGADAS = 8;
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
 * Link de ver a câmera do VDO.Ninja que pode ser guardado: só `https://vdo.ninja` ou o servidor reserva
 * `https://backup.vdo.ninja` (quando o principal cai), sem usuário/senha,
 * sem `#`, sem porta, sem `%` na query, um `view` só (letras, números, `_`, `-`) e `password` opcional
 * com as mesmas letras, e `room` opcional (câmera de quem está numa sala só abre com ele; vai com `solo`).
 * Link de convite (`push`) não serve. Devolve `https://HOST/?view=ID[&room=R&solo=1][&password=S]`
 * (o resto é jogado fora) ou null.
 */
/** Servidores do VDO.Ninja aceitos (os mesmos em `ler_url_camera` e no `frame-src` da live). */
export const HOSTS_CAMERA = ["vdo.ninja", "backup.vdo.ninja"];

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
  const host = url.hostname.replace(/\.$/, "");
  if (!HOSTS_CAMERA.includes(host) || url.search.includes("%")) return null;
  const p = url.searchParams;
  if (p.has("push")) return null;
  const view = p.getAll("view");
  const senha = p.getAll("password");
  const sala = p.getAll("room");
  const ruim = (lista) => lista.length > 1 || lista.some((s) => !ID.test(s));
  if (view.length !== 1 || !ID.test(view[0]) || ruim(senha) || ruim(sala)) return null;
  return `https://${host}/?view=${view[0]}${sala.length ? `&room=${sala[0]}&solo=1` : ""}${senha.length ? `&password=${senha[0]}` : ""}`;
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

// ---------- encaixe ----------

/** Passo da grade, em % da tela. */
export const GRADE = 2.5;

/** Liga (sem a chave) ou desliga (`encaixe: false`) o encaixe. */
export function comEncaixe(arq, sim) {
  const { encaixe: _, ...resto } = arq;
  return sim ? resto : { ...resto, encaixe: false };
}

/**
 * Linhas onde uma moldura pode grudar: bordas da tela, lados e meios das `outras` molduras
 * (`[{ x, y, l, a }]`, sem a que arrasta) e lados das `vagas`. → { v: [x...], h: [y...] }
 */
export function linhasDeEncaixe(outras, vagas = []) {
  const v = [0, 100];
  const h = [0, 100];
  for (const o of outras) v.push(o.x, o.x + o.l / 2, o.x + o.l), h.push(o.y, o.y + o.a / 2, o.y + o.a);
  for (const o of vagas) v.push(o.x, o.x + o.l), h.push(o.y, o.y + o.a);
  return { v, h };
}

/**
 * A linha mais perto (≤ tol) de algum dos `pontos`: { linha, desvio } ou null. Empate fica com a
 * primeira; a grade só vale se nenhuma linha de verdade estiver perto (e não vira guia).
 */
function perto(pontos, linhas, tol) {
  let melhor = null;
  for (const linha of linhas) {
    for (const [i, p] of pontos.entries()) {
      const d = Math.abs(linha - p);
      if (d <= tol && (!melhor || d < melhor.d)) melhor = { linha, d, i, guia: true };
    }
  }
  if (melhor) return melhor;
  for (const [i, p] of pontos.entries()) {
    const linha = Math.round(p / GRADE) * GRADE;
    const d = Math.abs(linha - p);
    if (d <= tol && (!melhor || d < melhor.d)) melhor = { linha, d, i, guia: false };
  }
  return melhor;
}

/**
 * Gruda a moldura `m` nas `linhas` (de `linhasDeEncaixe`) ou na grade. `modo` "mover": x/y andam
 * (lado esquerdo, meio ou direito), o tamanho fica; "tamanho": só o lado direito e o de baixo.
 * `tolX`/`tolY` em % (0 = sem encaixe). → { m, guias: { x?, y? } } (guias = linhas usadas, sem a grade).
 */
export function encaixar(m, modo, linhas, tolX, tolY = tolX) {
  const guias = {};
  if (!(tolX > 0 || tolY > 0)) return { m, guias };
  const novo = { ...m };
  if (modo === "mover") {
    const px = perto([m.x, m.x + m.l / 2, m.x + m.l], linhas.v, tolX);
    if (px) novo.x = px.linha - [0, m.l / 2, m.l][px.i];
    const py = perto([m.y, m.y + m.a / 2, m.y + m.a], linhas.h, tolY);
    if (py) novo.y = py.linha - [0, m.a / 2, m.a][py.i];
    const limpo = limparMoldura(novo);
    // guia só se a moldura ficou mesmo na linha (a borda da tela pode ter prendido antes)
    if (px?.guia && limpo.x === duasCasas(novo.x)) guias.x = px.linha;
    if (py?.guia && limpo.y === duasCasas(novo.y)) guias.y = py.linha;
    return { m: limpo, guias };
  }
  const px = perto([m.x + m.l], linhas.v, tolX);
  if (px && px.linha - m.x >= MINIMO) {
    novo.l = px.linha - m.x;
    if (px.guia) guias.x = px.linha;
  }
  const py = perto([m.y + m.a], linhas.h, tolY);
  if (py && py.linha - m.y >= MINIMO) {
    novo.a = py.linha - m.y;
    if (py.guia) guias.y = py.linha;
  }
  return { m: limparMoldura(novo), guias };
}

/**
 * Gruda o token (`{ x, y, l }`, em % do quadro) nos cantos, nos meios e nas bordas do quadro. `h` =
 * altura do token em % do quadro (vem da proporção da imagem). "mover": lado esquerdo, meio ou
 * direito em 0/50/100 (e o mesmo em cima/embaixo); "tamanho": o lado direito em 50 ou 100 (a altura
 * segue a imagem). → { t, guias: { x?, y? } }; tol 0 = solto.
 */
export function encaixarToken(t, h, modo, tolX, tolY = tolX) {
  const guias = {};
  const linhas = [0, 50, 100];
  const achar = (pontos, tol) => {
    let melhor = null;
    for (const linha of linhas)
      for (const [i, p] of pontos.entries()) {
        const d = Math.abs(linha - p);
        if (d <= tol && (!melhor || d < melhor.d)) melhor = { linha, d, i };
      }
    return melhor;
  };
  const novo = { ...t };
  if (tolX > 0 || tolY > 0) {
    if (modo === "mover") {
      const px = achar([t.x, t.x + t.l / 2, t.x + t.l], tolX);
      if (px) (novo.x = px.linha - [0, t.l / 2, t.l][px.i]), (guias.x = px.linha);
      const py = achar([t.y, t.y + h / 2, t.y + h], tolY);
      if (py) (novo.y = py.linha - [0, h / 2, h][py.i]), (guias.y = py.linha);
    } else {
      const px = achar([t.x + t.l], tolX);
      if (px && px.linha - t.x >= 5) (novo.l = px.linha - t.x), (guias.x = px.linha);
    }
  }
  const limpo = limparToken(novo) ?? t;
  // guia só se o token ficou mesmo na linha (a faixa 0..100 pode ter prendido)
  if (guias.x !== undefined && limpo.x !== duasCasas(novo.x)) delete guias.x;
  if (guias.y !== undefined && limpo.y !== duasCasas(novo.y)) delete guias.y;
  return { t: limpo, guias };
}

/** Extensões que o token e a arte aceitam (a mesma lista do `imagemOk`). */
export const EXTENSOES_TOKEN = ["png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"];

/** Token novo: no canto de baixo à direita do quadro. */
export const tokenNovo = (imagem) => limparToken({ imagem, x: 70, y: 50, l: 30 });

/** Largura ÷ altura do quadro do portrait na tela 16:9 (a moldura no arranjo atual, ou o tamanho padrão). */
export function proporcaoDoQuadro(arq, id) {
  const m = limparMoldura((id && arranjoAtual(arq).molduras[id]) || PADRAO);
  return (m.l * 16) / (m.a * 9);
}

/** Lugar de uma moldura que acabou de ligar: em fila, na parte de baixo da tela (duas filas a partir da 7ª). */
export function posicaoNova(quantas) {
  // 6 cabem numa fila; a 7ª e a 8ª vão pra fila de cima
  const k = quantas % MAX_LIGADAS;
  return limparMoldura({ x: 1 + (k % 6) * (PADRAO.l + 0.5), y: 100 - PADRAO.a - 2 - Math.floor(k / 6) * (PADRAO.a + 1), ...PADRAO });
}

// ---------- o arquivo ----------

/** Texto de nome: sem caracteres de controle, sem espaço nas pontas, até 80 caracteres. */
export function textoCurto(v) {
  if (typeof v !== "string") return "";
  return Array.from(v.replace(/\p{Cc}/gu, "").trim()).slice(0, MAX_TEXTO).join("").trim();
}

/**
 * Caminho de arquivo do RPG, como o Rust (`paths::partes`): relativo com `/`, cada parte não vazia
 * (nada de `/` no começo nem `//`), sem começar com `.` (nem `..`, nem pasta oculta), sem `\\`, `:`
 * nem controle; até 1000 caracteres. O Rust confere de novo ao ler.
 */
export const caminhoOk = (c) =>
  typeof c === "string" &&
  Array.from(c).length <= 1000 &&
  c.split("/").every((p) => p && !p.startsWith(".") && !/[\\:\p{Cc}]/u.test(p));

/** Imagem do token e da arte: caminho bom e PNG, JPG, WEBP, GIF, AVIF ou BMP (sem SVG: a arte passa por um canvas). */
export const imagemOk = (c) => caminhoOk(c) && /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(c);

/** Cor `#rrggbb` (maiúscula vira minúscula), ou null. */
export const corOk = (c) => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null);

/**
 * Token do personagem: imagem boa e lugar em % do quadro (x, y 0..95, pra nunca sumir do quadro;
 * l 5..100). Sem imagem boa = null.
 */
export function limparToken(t) {
  if (!t || typeof t !== "object" || !imagemOk(t.imagem)) return null;
  return {
    imagem: t.imagem,
    x: duasCasas(presa(numero(t.x, 70), 0, 95)),
    y: duasCasas(presa(numero(t.y, 50), 0, 95)),
    l: duasCasas(presa(numero(t.l, 30), 5, 100)),
  };
}

export const MAX_VAGAS = 12;
export const TOLERANCIA = 12;

/** Arte da tela de um arranjo. Sem imagem boa = null; cores ruins saem; vagas ruins saem (até 12). */
export function limparArte(a) {
  if (!a || typeof a !== "object" || !imagemOk(a.imagem)) return null;
  const arte = { imagem: a.imagem, tolerancia: duasCasas(presa(numero(a.tolerancia, TOLERANCIA), 0, 60)) };
  const fundo = corOk(a.fundo);
  if (fundo) arte.fundo = fundo;
  const vagaCor = corOk(a.vagaCor);
  if (vagaCor) arte.vagaCor = vagaCor;
  const fin = (n) => typeof n === "number" && Number.isFinite(n);
  const vagas = (Array.isArray(a.vagas) ? a.vagas : [])
    .filter((v) => v && typeof v === "object" && fin(v.x) && fin(v.y) && fin(v.l) && fin(v.a) && v.l > 0 && v.a > 0)
    .slice(0, MAX_VAGAS)
    .map(limparMoldura);
  if (vagas.length) arte.vagas = vagas;
  return arte;
}

export const vazio = () => ({ versao: 2, privacidade: true, portraits: [], arranjos: [{ nome: "Todos", molduras: {} }], atual: "Todos" });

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
  const token = limparToken(p.token);
  if (token) limpo.token = token;
  const borda = p.borda === "nenhuma" ? "nenhuma" : corOk(p.borda);
  if (borda) limpo.borda = borda;
  if (p.semNome === true) limpo.semNome = true;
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
    const arte = limparArte(a.arte);
    arranjos.push(arte ? { nome, molduras, arte } : { nome, molduras });
  }
  if (!arranjos.length) arranjos.push({ nome: "Todos", molduras: {} });
  const atual = arranjos.some((a) => a.nome === arq.atual) ? arq.atual : arranjos[0].nome;
  const saida = { versao: 2, privacidade: arq.privacidade !== false, portraits, arranjos, atual };
  if (arq.encaixe === false) saida.encaixe = false;
  return saida;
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

/** Põe (ou tira, com null) a arte da tela no arranjo atual. Igual = sem mudança. */
export function mudarArte(arq, arte) {
  const atual = arranjoAtual(arq);
  const limpa = limparArte(arte);
  if (JSON.stringify(limpa) === JSON.stringify(atual.arte ?? null)) return arq;
  return {
    ...arq,
    arranjos: arq.arranjos.map((a) => {
      if (a.nome !== atual.nome) return a;
      const { arte: _, ...resto } = a;
      return limpa ? { ...resto, arte: limpa } : resto;
    }),
  };
}

/**
 * Soltou a moldura: se o meio dela caiu dentro de um espaço da arte, ela vira o espaço (o menor, se
 * houver dois). → a moldura nova, ou null (fica onde está).
 */
export function vagaDoSoltar(m, vagas) {
  const cx = m.x + m.l / 2;
  const cy = m.y + m.a / 2;
  let melhor = null;
  for (const v of Array.isArray(vagas) ? vagas : []) {
    if (cx < v.x || cx > v.x + v.l || cy < v.y || cy > v.y + v.a) continue;
    if (!melhor || v.l * v.a < melhor.l * melhor.a) melhor = v;
  }
  return melhor ? limparMoldura(melhor) : null;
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
  const { arte } = arranjoAtual(arq);
  const novo = arte ? { nome: n, molduras: { ...arranjoAtual(arq).molduras }, arte } : { nome: n, molduras: { ...arranjoAtual(arq).molduras } };
  const existe = arq.arranjos.some((a) => a.nome === n);
  if (!existe && arq.arranjos.length >= MAX_ARRANJOS) return arq;
  const arranjos = existe ? arq.arranjos.map((a) => (a.nome === n ? novo : a)) : [...arq.arranjos, novo];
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
      if (p.borda) m.borda = p.borda;
      const token = limparToken(p.token);
      if (token) m.token = token;
      if (p.semNome) m.semNome = true;
      const f = p.ficha ? fichas?.get(p.ficha) : null;
      if (f?.campos) m.ficha = resumoDaFicha(numerosDaFicha(f.campos, f.estado?.campos ? f.estado : null), f.estado, p.numeros);
      else if (f?.lista) m.ficha = resumoDaFicha(f.lista, f.estado, p.numeros);
      return m;
    });
  const saida = { cor, privacidade: arq.privacidade !== false, molduras };
  const arte = limparArte(arranjoAtual(arq).arte);
  if (arte) saida.arte = { ...arte, rpg };
  return saida;
}

/** Na live: uma moldura sendo arrastada na mesa (`{ id, x, y, l, a }`), sem mexer nas outras. */
export function moverNaLive(portraits, { id, x, y, l, a }) {
  if (!portraits?.molduras.some((m) => m.id === id)) return portraits;
  const nova = limparMoldura({ x, y, l, a });
  return { ...portraits, molduras: portraits.molduras.map((m) => (m.id === id ? { ...m, ...nova } : m)) };
}
