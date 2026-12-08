// Fila de imagens da live e o jeito de trocar entre elas (sem React, pra dar pra testar com node --test).
//
// mesa.json: { versao, fundo, fila: [item, ...], troca, listas, dock }
// item = { arquivo | url, troca?, pasta? } (url = link https de imagem/vídeo; troca = ajuste próprio pra entrar nesta imagem); item só { pasta } = pasta vazia
// troca = { tipo: "misturar" | "escurecer" | "corte", tempo: segundos (0–10), esperar: bool }
// fundo = a chave do item na tela (o `arquivo` ou o `url`)
// abertura = null | { fundo: item ({ arquivo | url, troca? }), som: arquivo | null, volume (0–100), somDoVideo, segundos }
// (entra no "Começar a live" e passa pro primeiro fundo da fila quando acaba; só na memória da mesa, não vai no exportar)

import { pastasDe } from "../pastas.js";

export const TIPOS = ["misturar", "escurecer", "corte"];
export const NOMES_TIPO = { misturar: "misturar", escurecer: "escurecer e clarear", corte: "corte seco" };
export const TROCA_PADRAO = { tipo: "misturar", tempo: 1, esperar: false };
export const TEMPO_MAX = 10;
export const NOVA = { versao: 1, fundo: null, fila: [], troca: TROCA_PADRAO, listas: [], dock: null, abertura: null };

/** O que identifica um item na fila (e o que vai no `fundo`). */
export const chave = (item) => item?.arquivo ?? item?.url ?? null;

const ehObjeto = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Sempre uma troca válida: tipo desconhecido vira o padrão, tempo preso entre 0 e 10. */
export function normalizarTroca(t) {
  if (!ehObjeto(t)) return { ...TROCA_PADRAO };
  const tipo = TIPOS.includes(t.tipo) ? t.tipo : TROCA_PADRAO.tipo;
  const tempo = Number.isFinite(t.tempo) ? Math.min(TEMPO_MAX, Math.max(0, t.tempo)) : TROCA_PADRAO.tempo;
  return { tipo, tempo, esperar: t.esperar === true };
}

/** Mesa de antes: `transicao` 0 = direta, 1 = suave, 3 = bem lenta (ausente = suave). */
function deTransicao(transicao) {
  const t = Number.isFinite(transicao) ? transicao : 1;
  return t <= 0 ? { tipo: "corte", tempo: 0, esperar: false } : { tipo: "misturar", tempo: t, esperar: false };
}

/** Item como objeto, com `arquivo`/`url` nulos tirados (igual ao Rust), ou null se for lixo. */
function lerItem(i) {
  if (typeof i === "string") return { arquivo: i };
  if (!ehObjeto(i)) return null;
  const { arquivo, url, ...resto } = i;
  const item = { ...resto };
  if (arquivo != null) item.arquivo = arquivo;
  if (url != null) item.url = url;
  const ok =
    typeof item.arquivo === "string" ||
    typeof item.url === "string" ||
    (item.arquivo === undefined && item.url === undefined && typeof item.pasta === "string");
  return ok ? item : null;
}

/** Mesa lida do disco no formato de hoje. Entende a mesa antiga e não quebra com item estranho. Não grava nada. */
export function completar(m) {
  const base = ehObjeto(m) ? m : {};
  const { transicao, ...resto } = base;
  // mesa de antes da fila de imagens: o fundo dela é a primeira da fila
  const crua = base.fila ?? (base.fundo ? [base.fundo] : []);
  const vistas = new Set();
  const fila = [];
  for (const i of Array.isArray(crua) ? crua : []) {
    const item = lerItem(i);
    const k = chave(item);
    // chave repetida (mesa editada à mão): fica a primeira
    if (!item || (k !== null && vistas.has(k))) continue;
    if (k !== null) vistas.add(k);
    fila.push(item);
  }
  return {
    ...NOVA,
    ...resto,
    fila,
    troca: normalizarTroca(base.troca ?? deTransicao(transicao)),
    abertura: normalizarAbertura(base.abertura),
  };
}

// ---------- abertura da live ----------

export const VIDEOS = ["mp4", "m4v", "webm"];
const preso = (v, min, max, padrao) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : padrao);

/** Abertura válida ou null (sem imagem/vídeo não há abertura). Não quebra com campo estranho. */
export function normalizarAbertura(a) {
  if (!ehObjeto(a)) return null;
  const item = lerItem(a.fundo);
  if (chave(item) === null) return null;
  const fundo = item.arquivo !== undefined ? { arquivo: item.arquivo } : { url: item.url };
  if (ehObjeto(item.troca)) fundo.troca = item.troca;
  return {
    fundo,
    som: typeof a.som === "string" && a.som ? a.som : null,
    volume: preso(a.volume, 0, 100, 70),
    somDoVideo: a.somDoVideo === true,
    segundos: preso(a.segundos, 1, 600, 10),
  };
}

/** A chave (arquivo ou link) é de um vídeo? Link sem extensão conhecida conta como imagem. */
export function ehVideoChave(k) {
  if (typeof k !== "string") return false;
  if (ehLink(k)) return VIDEOS.includes(extensaoDoLink(k));
  const nome = k.split(/[\\/]/).pop();
  const ponto = nome.lastIndexOf(".");
  return ponto > 0 && VIDEOS.includes(nome.slice(ponto + 1).toLowerCase());
}

/** O que encerra a abertura: o fim do vídeo, o fim da música (imagem com música) ou os segundos (imagem sem música). */
export const fimDaAbertura = (a) => (ehVideoChave(chave(a?.fundo)) ? "video" : a?.som ? "som" : "tempo");

/** Como se entra neste item: o ajuste próprio dele, ou o padrão da mesa (ajuste estragado também cai no padrão). */
export const trocaDoItem = (item, padrao) => normalizarTroca(ehObjeto(item?.troca) ? item.troca : padrao);

/** Só as imagens e vídeos da fila (sem os marcadores de pasta vazia). */
export const imagensDa = (fila) => fila.filter((i) => chave(i) !== null);

const pastaDe = (item) => item?.pasta || null;

/** O primeiro fundo depois da abertura: a primeira imagem fora das pastas, senão a primeira da primeira pasta com imagem. */
export function primeiroFundo(fila) {
  const imagens = imagensDa(fila);
  return imagens.find((i) => !pastaDe(i)) ?? pastasDe(fila).map((p) => imagens.find((i) => i.pasta === p)).find(Boolean) ?? null;
}

/**
 * As imagens que "Anterior" e "Próxima" percorrem: as da mesma pasta da que está na tela (ou as soltas,
 * se ela está fora das pastas). Se o fundo não está na fila, o grupo é o das soltas, ou a primeira pasta
 * da lista se não houver soltas.
 */
export function grupoDe(fila, fundo) {
  const imagens = imagensDa(fila);
  const atual = imagens.find((i) => chave(i) === fundo);
  if (atual) return imagens.filter((i) => pastaDe(i) === pastaDe(atual));
  const soltas = imagens.filter((i) => !pastaDe(i));
  if (soltas.length) return soltas;
  for (const p of pastasDe(fila)) {
    const dentro = imagens.filter((i) => i.pasta === p);
    if (dentro.length) return dentro;
  }
  return [];
}

/** Chave da imagem `passo` (+1 / -1) depois do fundo, dando a volta dentro do grupo. null = nada a fazer. */
export function vizinha(fila, fundo, passo) {
  const chaves = grupoDe(fila, fundo).map(chave);
  if (!chaves.length) return null;
  const i = chaves.indexOf(fundo);
  if (i < 0) return chaves[0];
  if (chaves.length < 2) return null;
  return chaves[(i + passo + chaves.length) % chaves.length];
}

/** A troca nova espera o vídeo de cima terminar a volta? */
export const deveEsperar = (trocaNova, topoEhVideo) => Boolean(trocaNova?.esperar) && Boolean(topoEhVideo);

/** Classe CSS e duração (s) da animação de entrada. Corte seco = 0. */
export function classeDaTroca(troca) {
  const t = normalizarTroca(troca);
  return { classe: t.tipo === "escurecer" ? "live-escurece" : "live-pronta", duracao: t.tipo === "corte" ? 0 : t.tempo };
}

/** "misturar, 1 s" / "corte seco" (pro botão do painel). */
export function textoDaTroca(troca) {
  const t = normalizarTroca(troca);
  if (t.tipo === "corte") return NOMES_TIPO.corte;
  return `${NOMES_TIPO[t.tipo]}, ${String(t.tempo).replace(".", ",")} s`;
}

// ---------- links da internet (espelho de `ler_url_midia` em src-tauri/src/commands/pacote.rs) ----------

const MAX_URL = 2000;

/** Fim de nome que só existe na rede de casa (mesma lista de `SUFIXOS_DE_CASA` em pacote.rs). */
const SUFIXOS_DE_CASA = [".localhost", ".local", ".lan", ".home.arpa", ".internal"];

/** IPv4 da rede de casa ou do próprio PC: loopback, privado, link-local, sem endereço, broadcast. */
function ipv4DeCasa(texto) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(texto);
  if (!m) return null; // não é IPv4
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) ||
    texto === "0.0.0.0" || texto === "255.255.255.255"
  );
}

/** IPv6 (sem colchetes, já normalizado pelo `URL`) da rede de casa: ::1, ::, fc00::/7, fe80::/10, IPv4 mapeado. */
function ipv6DeCasa(ip) {
  if (ip === "::1" || ip === "::") return true;
  const mapeado = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(ip);
  if (mapeado) {
    const [x, y] = [parseInt(mapeado[1], 16), parseInt(mapeado[2], 16)];
    return ipv4DeCasa(`${x >> 8}.${x & 255}.${y >> 8}.${y & 255}`);
  }
  const s = ip.startsWith("::") ? 0 : parseInt(ip.split(":")[0], 16);
  return (s & 0xfe00) === 0xfc00 || (s & 0xffc0) === 0xfe80;
}

/**
 * Endereço de imagem ou vídeo da internet que pode ir pra fila: só `https`, sem usuário/senha, até 2000
 * caracteres, sem espaço, e nunca a rede de casa (`localhost`, `192.168...`). Devolve o endereço
 * normalizado (acento no domínio vira punycode) ou null.
 */
export function linkDeMidia(texto) {
  if (typeof texto !== "string" || !texto || texto.length > MAX_URL || /[\s\p{Cc}]/u.test(texto)) return null;
  let url;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.replace(/\.$/, "");
  let deCasa;
  if (host.startsWith("[")) deCasa = ipv6DeCasa(host.slice(1, -1));
  // nome sem ponto (`nas`) e sufixos de rede de casa; nome público que aponta pra IP de casa não dá pra pegar sem resolver
  else deCasa = ipv4DeCasa(host) ?? (!host.includes(".") || SUFIXOS_DE_CASA.some((s) => host.endsWith(s)));
  return !deCasa && url.href.length <= MAX_URL ? url.href : null;
}

/** Nome do link pra mostrar: o último pedaço do caminho (sem a query), ou o domínio. */
export function nomeDoLink(texto) {
  try {
    const url = new URL(texto);
    const ultimo = url.pathname.split("/").pop();
    let nome = ultimo;
    try {
      nome = decodeURIComponent(ultimo);
    } catch {
      // fica como veio
    }
    return nome || url.hostname;
  } catch {
    return String(texto);
  }
}

/** Domínio do link (sem `www.`). */
export function dominioDoLink(texto) {
  try {
    return new URL(texto).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** Extensão do arquivo no fim do caminho do link (minúscula, sem ponto), ou "". */
export function extensaoDoLink(texto) {
  try {
    const ultimo = new URL(texto).pathname.split("/").pop();
    const ponto = ultimo.lastIndexOf(".");
    return ponto > 0 ? ultimo.slice(ponto + 1).toLowerCase() : "";
  } catch {
    return "";
  }
}

/** A chave é de um link (e não de um arquivo do RPG, que nunca começa assim)? */
export const ehLink = (k) => typeof k === "string" && k.startsWith("https://");

/** Nome curto pra mostrar um item pela chave. `nomeArquivo` = como mostrar um arquivo do RPG. */
export const nomeDaChave = (k, nomeArquivo) => (ehLink(k) ? nomeDoLink(k) : nomeArquivo(k));
