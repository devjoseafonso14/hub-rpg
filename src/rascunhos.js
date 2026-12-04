// Edições ainda não salvas dos .md e .docx (rascunhos).
//
// Ficam aqui, fora do painel: fechar a aba e abrir o arquivo de novo traz o rascunho de volta,
// e dois painéis do mesmo arquivo mostram o mesmo texto. Só somem ao salvar ou descartar.
import { create } from "zustand";

const chave = (rpg, caminho) => `${rpg}\u0000${caminho}`;

/** rascunhos: chave → { rpg, caminho, texto, original } (original = o que estava no disco ao abrir).
   * No .docx, texto e original são documentos do editor, e `base` guarda o arquivo aberto. */
export const useRascunhos = create((set) => ({
  rascunhos: {},

  /** Guarda o texto editado. Voltou a ser igual ao original? Aí não é mais rascunho. */
  guardar: (rpg, caminho, texto, original, base) =>
    set((s) => {
      const rascunhos = { ...s.rascunhos };
      if (texto === original) delete rascunhos[chave(rpg, caminho)];
      else rascunhos[chave(rpg, caminho)] = { rpg, caminho, texto, original, base };
      return { rascunhos };
    }),

  descartar: (rpg, caminho) =>
    set((s) => {
      const rascunhos = { ...s.rascunhos };
      delete rascunhos[chave(rpg, caminho)];
      return { rascunhos };
    }),

  /** Descarta todos os rascunhos de um RPG. */
  descartarDoRpg: (rpg) =>
    set((s) => ({
      rascunhos: Object.fromEntries(Object.entries(s.rascunhos).filter(([, r]) => r.rpg !== rpg)),
    })),
}));

/** O rascunho de um arquivo, ou undefined. */
export function useRascunho(rpg, caminho) {
  return useRascunhos((s) => s.rascunhos[chave(rpg, caminho)]);
}

/** Caminhos com rascunho num RPG. */
export function caminhosComRascunho(rascunhos, rpg) {
  return Object.values(rascunhos)
    .filter((r) => r.rpg === rpg)
    .map((r) => r.caminho);
}

/** [cabeçalho (--- ... ---, com a quebra de linha), resto]. Sem cabeçalho: ["", texto]. */
export function separarCabecalho(texto) {
  const m = texto.match(/^---[ \t]*\n[\s\S]*?\n---[ \t]*(\n|$)/);
  return m ? [m[0], texto.slice(m[0].length)] : ["", texto];
}

/** Tira o cabeçalho do começo do texto, pra mostrar o rascunho formatado. */
export function semCabecalho(texto) {
  return separarCabecalho(texto)[1];
}

/** O rascunho mais recente de um arquivo, fora do React (ex.: na hora de salvar). */
export function lerRascunho(rpg, caminho) {
  return useRascunhos.getState().rascunhos[chave(rpg, caminho)];
}
