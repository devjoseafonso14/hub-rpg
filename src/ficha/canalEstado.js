// Aviso entre janelas: o estado de uma ficha mudou (a mesa mostra os números na moldura dos portraits).
// Mensagem: { rpg, ficha, dados } (dados = `praDisco`, objeto simples). Quem escuta confere tudo.
const NOME = "hub-estado";
let canal = null;

/** Um postMessage por mudança; sem ninguém escutando, se perde. */
export function avisarEstado(rpg, ficha, dados) {
  if (typeof BroadcastChannel === "undefined") return;
  canal ??= new BroadcastChannel(NOME);
  canal.postMessage({ rpg, ficha, dados });
}

/** A mensagem tem a forma certa? (vem de outra janela: não confia) */
export const avisoValido = (m) =>
  !!m &&
  typeof m.rpg === "string" &&
  typeof m.ficha === "string" &&
  !!m.dados &&
  typeof m.dados === "object" &&
  !Array.isArray(m.dados) &&
  (m.dados.numeros === undefined || (typeof m.dados.numeros === "object" && !Array.isArray(m.dados.numeros))) &&
  (m.dados.campos === undefined || (!!m.dados.campos && typeof m.dados.campos === "object" && !Array.isArray(m.dados.campos))) &&
  (m.dados.condicoes === undefined || Array.isArray(m.dados.condicoes));

/** Chama `fn({ rpg, ficha, dados })` a cada aviso válido. Devolve a função que para de escutar. */
export function escutarEstado(fn) {
  const c = new BroadcastChannel(NOME);
  c.onmessage = (e) => avisoValido(e.data) && fn(e.data);
  return () => c.close();
}
