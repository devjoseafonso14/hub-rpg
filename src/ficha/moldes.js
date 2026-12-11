// Moldes de ficha (ficha modular, fase B): `.hub/moldes/<arquivo>.json` com as caixas de cada campo
// em % da folha. A mesma regra do Rust (`commands/moldes.rs`), pra avisar antes de mandar. Nada aqui
// sabe de um RPG.
import { normalizar } from "./campos.js";

export const LIM = { folhas: 8, caixas: 300, nome: 60, campo: 200, arquivo: 500, pagina: 9999, lado: 1, pdfBytes: 50 * 1024 * 1024 };
const FUNDO = /\.(png|jpe?g|webp|pdf)$/i;

/** O fundo da folha é uma página de PDF? (fase C) */
export const ehPdf = (arquivo) => /\.pdf$/i.test(String(arquivo ?? ""));

/** O arquivo serve de fundo de folha? (caminho relativo do RPG, fora da `.hub`, png/jpg/jpeg/webp/pdf) */
export function fundoServe(arquivo) {
  if (typeof arquivo !== "string" || !arquivo || arquivo.length > LIM.arquivo) return false;
  if (/^[/\\]|^[a-z]:/i.test(arquivo)) return false;
  const partes = arquivo.split(/[/\\]/);
  if (partes.some((p) => p === "" || p === "." || p === "..")) return false;
  if (partes[0].toLowerCase() === ".hub") return false;
  return FUNDO.test(arquivo);
}

/** Motivo de não abrir um PDF como molde pelo tamanho (`fileInfo`), ou null. Medido antes de ler. */
export function pdfGrandeDemais(info) {
  if (!info) return "o arquivo não foi achado";
  return info.tamanho > LIM.pdfBytes ? "o PDF passa de 50 MB" : null;
}

/** Texto curto pra um erro do pdf.js (senha, PDF quebrado...). */
export function textoDoErroPdf(e) {
  if (e?.name === "PasswordException") return "o PDF tem senha";
  if (e?.name === "InvalidPDFException" || e?.name === "FormatError") return "não é um PDF que dá pra abrir";
  return String(e?.message ?? e);
}

const finito = (n) => typeof n === "number" && Number.isFinite(n);
const cabe = (p, t) => p >= 0 && t >= LIM.lado && p + t <= 100 + 1e-6;

/** Motivo de o molde não servir, ou null. */
export function validarMolde(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return "não é um molde";
  if (m.versao !== 1) return m.versao > 1 ? "feito por uma versão mais nova do HUB" : "versão inválida";
  const nome = typeof m.nome === "string" ? m.nome.trim() : "";
  if (!nome || Array.from(nome).length > LIM.nome) return "nome vazio ou longo demais";
  if (!Array.isArray(m.folhas) || m.folhas.length < 1 || m.folhas.length > LIM.folhas) return `precisa de 1 a ${LIM.folhas} folhas`;
  for (const f of m.folhas) {
    if (!fundoServe(f?.arquivo)) return `o fundo "${f?.arquivo ?? ""}" não serve`;
    if (!Number.isInteger(f.pagina) || f.pagina < 1 || f.pagina > LIM.pagina) return "página inválida";
    if (!Array.isArray(f.caixas)) return "folha sem caixas";
    if (f.caixas.length > LIM.caixas) return "caixas demais";
    for (const c of f.caixas) {
      if (typeof c?.campo !== "string" || !c.campo.trim() || Array.from(c.campo).length > LIM.campo) return "caixa sem campo";
      if (![c.x, c.y, c.l, c.a].every(finito)) return "caixa com número inválido";
      if (!cabe(c.x, c.l) || !cabe(c.y, c.a)) return "caixa fora da folha ou pequena demais";
    }
  }
  return null;
}

export const moldeNovo = (nome, arquivo, pagina = 1) => ({ versao: 1, nome: String(nome).trim(), folhas: [{ arquivo, pagina, caixas: [] }] });

const arred = (n) => Math.round(n * 100) / 100;
const limitar = (n, min, max) => Math.min(max, Math.max(min, n));

/** Ponto de um evento de ponteiro em % do retângulo da folha (sem sair dela). */
export function emPorcento(clientX, clientY, rect) {
  return {
    x: limitar(((clientX - rect.left) / rect.width) * 100, 0, 100),
    y: limitar(((clientY - rect.top) / rect.height) * 100, 0, 100),
  };
}

/** Caixa de um arrasto (dois pontos em %), arredondada; null se ficou menor que 1% num lado. */
export function caixaDoArrasto(a, b) {
  const x = arred(limitar(Math.min(a.x, b.x), 0, 100));
  const y = arred(limitar(Math.min(a.y, b.y), 0, 100));
  const l = arred(limitar(Math.max(a.x, b.x), 0, 100) - x);
  const al = arred(limitar(Math.max(a.y, b.y), 0, 100) - y);
  if (l < LIM.lado || al < LIM.lado) return null;
  return { x, y, l, a: al };
}

/** A caixa andou (dx, dy em %), sem sair da folha. */
export function moverCaixa(c, dx, dy) {
  return { ...c, x: arred(limitar(c.x + dx, 0, 100 - c.l)), y: arred(limitar(c.y + dy, 0, 100 - c.a)) };
}

/** A caixa com o canto de baixo à direita em (x, y) %, com lado mínimo e sem sair da folha. */
export function redimensionar(c, x, y) {
  return { ...c, l: arred(limitar(x - c.x, LIM.lado, 100 - c.x)), a: arred(limitar(y - c.y, LIM.lado, 100 - c.y)) };
}

/**
 * O molde que a ficha pede (`molde:`): pelo nome, sem acento nem maiúscula; senão pelo nome do
 * arquivo. Dois com o mesmo nome: vale o primeiro, com aviso.
 */
export function acharMolde(lista, nome) {
  const alvo = normalizar(String(nome ?? ""));
  if (!alvo) return { molde: null, aviso: null };
  const pelo = (f) => (lista ?? []).filter((m) => normalizar(f(m)) === alvo);
  const achados = pelo((m) => m.nome);
  const lista2 = achados.length ? achados : pelo((m) => m.arquivo.replace(/\.json$/i, ""));
  if (!lista2.length) return { molde: null, aviso: `O molde "${nome}" não existe neste RPG.` };
  return { molde: lista2[0], aviso: lista2.length > 1 ? `Há ${lista2.length} moldes chamados "${nome}": vale o "${lista2[0].arquivo}".` : null };
}

/** Quantas caixas apontam pra campos que esta ficha não tem. */
export const caixasOrfas = (molde, campos) =>
  (molde?.folhas ?? []).reduce((n, f) => n + f.caixas.filter((c) => !campos.porCaminho.has(c.campo)).length, 0);

/**
 * O rascunho do editor depois do "Salvar o molde": o molde que acabou de ir pro arquivo, sem mudança
 * (não espera a releitura, que chega depois: semear com o molde velho perderia o que foi salvo).
 * Molde novo (sem arquivo ainda): null, a faixa vai pro Editar pôr o `molde:`.
 */
export const rascunhoDepoisDeSalvar = (r, feito) => (r.arquivo ? { arquivo: feito.arquivo, original: r.molde, molde: r.molde } : null);

/** Os dois moldes são iguais? (pra saber se o rascunho do editor tem mudança) */
export const mesmoMolde = (a, b) => JSON.stringify(a) === JSON.stringify(b);
