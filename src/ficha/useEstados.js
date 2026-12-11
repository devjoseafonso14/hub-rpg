// Store do estado das fichas (etapa 10): um lugar só por ficha, então dois painéis da mesma
// ficha (e o combate) mostram sempre o mesmo valor. Grava sozinho em `.hub/estado/`, um pouco
// depois do último clique (`criarGravador`); sem mudança, não há timer nenhum.
import { create } from "zustand";
import { loadEstado, saveEstado } from "../api";
import { avisarEstado } from "./canalEstado.js";
import { criarGravador, doDisco, praDisco, vazio } from "./estado.js";

export const chaveDe = (rpg, ficha) => `${rpg}\u0000${ficha}`;

/**
 * fichas: chave → { rpg, ficha, dados, situacao, erro, gravacao }
 * situacao: "carregando" | "ok" | "so-leitura" (estado no disco estragado ou de versão nova: nada
 * grava até "Resetar"). gravacao: null | "pendente" | "salvo" | "erro".
 */
export const useEstados = create(() => ({ fichas: {} }));

const mudarFicha = (chave, campos) =>
  useEstados.setState((s) => (s.fichas[chave] ? { fichas: { ...s.fichas, [chave]: { ...s.fichas[chave], ...campos } } } : s));

const gravador = criarGravador({
  salvar: async (chave, valor) => {
    const f = useEstados.getState().fichas[chave];
    try {
      await saveEstado(f.rpg, f.ficha, valor);
      if (!gravador.temPendente(chave)) mudarFicha(chave, { gravacao: "salvo" });
    } catch (e) {
      mudarFicha(chave, { gravacao: "erro", erroGravar: String(e?.message ?? e) });
      throw e;
    }
  },
  aoPular: (chave) => mudarFicha(chave, { gravacao: "salvo" }),
});

/** Carrega uma vez (de novo só se estava só leitura, pra pegar um arquivo consertado por fora). */
export async function carregarEstado(rpg, ficha) {
  const chave = chaveDe(rpg, ficha);
  const atual = useEstados.getState().fichas[chave];
  if (atual && atual.situacao !== "so-leitura") return;
  useEstados.setState((s) => ({
    fichas: { ...s.fichas, [chave]: { rpg, ficha, dados: vazio(), situacao: "carregando", erro: null, gravacao: null } },
  }));
  try {
    const dados = doDisco(await loadEstado(rpg, ficha));
    gravador.conhecer(chave, praDisco(dados));
    mudarFicha(chave, { dados, situacao: "ok" });
  } catch (e) {
    mudarFicha(chave, { situacao: "so-leitura", erro: String(e?.message ?? e) });
  }
}

/** Aplica `fn(dados)` e agenda a gravação. Só leitura ou carregando: não faz nada. */
export function mudarEstado(rpg, ficha, fn) {
  const chave = chaveDe(rpg, ficha);
  const f = useEstados.getState().fichas[chave];
  if (!f || f.situacao !== "ok") return;
  const dados = fn(f.dados);
  if (dados === f.dados) return;
  mudarFicha(chave, { dados, gravacao: "pendente" });
  avisarEstado(rpg, ficha, praDisco(dados)); // a moldura do portrait na live acompanha
  gravador.agendar(chave, () => praDisco(useEstados.getState().fichas[chave].dados));
}

/** Volta ao original: grava o estado vazio na hora (vale também pra sair do só leitura). */
export function resetarEstado(rpg, ficha) {
  const chave = chaveDe(rpg, ficha);
  if (!useEstados.getState().fichas[chave]) return Promise.resolve();
  const dados = vazio();
  mudarFicha(chave, { dados, situacao: "ok", erro: null, gravacao: "pendente" });
  avisarEstado(rpg, ficha, praDisco(dados));
  gravador.conhecer(chave, null); // força gravar, mesmo que o vazio pareça igual
  gravador.agendar(chave, () => praDisco(useEstados.getState().fichas[chave].dados));
  return gravador.descarregar(chave).catch(() => {});
}

/** Grava já o que está esperando (de uma ficha, ou de todas sem argumentos). Nunca rejeita. */
export function descarregarEstados(rpg, ficha) {
  return gravador.descarregar(rpg === undefined ? undefined : chaveDe(rpg, ficha)).catch(() => {});
}

/** Tem gravação esperando ou que falhou? (pra segurar o X da janela) */
export function useEstadoPendente() {
  return useEstados((s) => Object.values(s.fichas).some((f) => f.gravacao === "pendente" || f.gravacao === "erro"));
}

/** Alguma ficha não conseguiu gravar? (o X pergunta antes de fechar) */
export const temErroDeGravacao = () => Object.values(useEstados.getState().fichas).some((f) => f.gravacao === "erro");
export const useErroDeGravacao = () => useEstados((s) => Object.values(s.fichas).some((f) => f.gravacao === "erro"));
