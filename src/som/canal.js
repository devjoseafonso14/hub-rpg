// Conversa entre as janelas: a mesa de som manda, a tela da live toca e responde o que está tocando.
// (o som sai da tela da live de propósito: quem transmite essa janela transmite o som junto)
//
// mesa → live: { t: "oi" } | { t: "tocar", som } | { t: "ajustar", som } | { t: "parar", id }
//              | { t: "passarAgora", id } (mistura já com a próxima música livre da lista, de onde ela está)
//              | { t: "pararTudo" } | { t: "fundo", fundo: { rpg, arquivo | url, troca } | null } (url = link https)
//              (troca = { tipo: "misturar" | "escurecer" | "corte", tempo, esperar }: como este fundo entra; ver fila.js)
//              | { t: "filas", filas: [[som, ...], ...] } (as listas da mesa, quando mudam)
//              | { t: "abertura", fundo: { ...fundo, vez: true, comSom }, som: som | null, depois: fundo | null,
//                  fim: "video" | "som" | "tempo", segundos } (vez = o vídeo toca uma vez; acaba no fim do vídeo,
//                  da música ou nos segundos, e a live passa pro `depois`) | { t: "pularAbertura" }
//              ("pararTudo" e um "fundo" novo também acabam a abertura)
// live → mesa: { t: "pronta" } (acabou de abrir) | { t: "estado", tocando, bloqueado }
//              | { t: "erro", texto } | { t: "tchau" } | { t: "aberturaAcabou" }
//              | { t: "esperando", arquivo: chave | null } (arquivo ou url do fundo guardado até o vídeo da tela terminar a volta)
// som: { id, rpg, arquivo, nome, volume (0–100), loop, inicio, fim, duracao, natural?, pausa?, passa?, entra?, mistura?, de?, efeitos? }
// (tempos em segundos ou null; natural = cada repetição muda um pouco, com até `pausa` s de silêncio antes;
// passa = no `fim` se mistura sozinha, por `mistura` s, com a próxima música da lista, que entra no segundo `entra`
// (`entra` e `mistura` valem também pro "Passar agora"; a próxima que já toca é pulada);
// de = começa deste segundo, só desta vez; efeitos = { reverso?, abafado?, chiado?, eco? }, ligados pelo mestre)
import { openWindow } from "../api";

export function abrirCanal(aoReceber) {
  const canal = new BroadcastChannel("hub-som");
  canal.onmessage = (e) => aoReceber(e.data);
  return canal;
}

// Qual RPG a mesa mostra: a janela principal grava, a mesa lê (e troca na hora, se já estiver aberta).
const CHAVE_RPG = "hub.mesaRpg";

const guardarRpg = ({ pasta, nome, cor }) => localStorage.setItem(CHAVE_RPG, JSON.stringify({ pasta, nome, cor }));

/** O RPG mudou (cor): a mesa dele, se estiver aberta, acompanha. */
export function atualizarMesa(rpg) {
  if (rpgDaMesa()?.pasta === rpg.pasta) guardarRpg(rpg);
}

// As listas mudaram no disco por fora da mesa (importação): se ela estiver aberta, relê.
const CANAL_MESA = "hub-mesa";

export function recarregarMesa(pasta) {
  const canal = new BroadcastChannel(CANAL_MESA);
  canal.postMessage(pasta);
  canal.close();
}

export function escutarRecarga(pasta, fn) {
  const canal = new BroadcastChannel(CANAL_MESA);
  canal.onmessage = (e) => e.data === pasta && fn();
  return () => canal.close();
}

/** "Parar tudo" de fora da mesa (busca de ações): a mesma mensagem do botão; sem live aberta, se perde. */
export function pararTudoNaLive() {
  const canal = new BroadcastChannel("hub-som");
  canal.postMessage({ t: "pararTudo" });
  canal.close();
}

export function abrirMesa(rpg) {
  guardarRpg(rpg);
  return openWindow("mesa");
}

export function rpgDaMesa() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_RPG));
  } catch {
    return null;
  }
}

export function escutarRpgDaMesa(fn) {
  const ouvir = (e) => e.key === CHAVE_RPG && fn(rpgDaMesa());
  window.addEventListener("storage", ouvir);
  return () => window.removeEventListener("storage", ouvir);
}
