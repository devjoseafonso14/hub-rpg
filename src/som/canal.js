// Conversa entre as janelas: a mesa de som manda, a tela da live toca e responde o que está tocando.
// (o som sai da tela da live de propósito: quem transmite essa janela transmite o som junto)
//
// mesa → live: { t: "oi" } | { t: "tocar", som } | { t: "ajustar", som } | { t: "parar", id }
//              | { t: "passarAgora", id } (mistura já com a próxima música livre da lista, de onde ela está)
//              | { t: "pararTudo" } | { t: "fundo", fundo: { rpg, arquivo, transicao } | null }
//              | { t: "filas", filas: [[som, ...], ...] } (as listas da mesa, quando mudam)
// live → mesa: { t: "pronta" } (acabou de abrir) | { t: "estado", tocando, bloqueado }
//              | { t: "erro", texto } | { t: "tchau" }
// som: { id, rpg, arquivo, nome, volume (0–100), loop, inicio, fim, duracao, natural?, pausa?, passa?, entra?, mistura?, de? }
// (tempos em segundos ou null; natural = cada repetição muda um pouco, com até `pausa` s de silêncio antes;
// passa = no `fim` se mistura sozinha, por `mistura` s, com a próxima música da lista, que entra no segundo `entra`
// (`entra` e `mistura` valem também pro "Passar agora"; a próxima que já toca é pulada);
// de = começa deste segundo, só desta vez)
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
