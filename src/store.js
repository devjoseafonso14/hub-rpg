// Estado de interface (zustand).
import { create } from "zustand";

// Último layout aberto, pro "Continuar" da tela inicial.
const ULTIMO = "hub.ultimo";
const guardarUltimo = (ultimo) => localStorage.setItem(ULTIMO, JSON.stringify(ultimo));
export function lerUltimo() {
  try {
    return JSON.parse(localStorage.getItem(ULTIMO));
  } catch {
    return null;
  }
}

/** Arquivo do painel em foco. Separado do resto: mudar de painel só redesenha a linha dele na sidebar. */
export const useAtivo = create(() => ({ caminho: null }));

/**
 * Telas: "inicio" (lista de RPGs) → "layouts" (layouts de um RPG) → "workspace" (layout aberto).
 * rpg: { pasta, nome, descricao?, capa?, cor?, sistema?, mestre?, jogadores? }
 * layout: { arquivo, nome } (salvo) ou { nome } sem arquivo (novo, ainda não salvo)
 */
export const useNav = create((set) => ({
  tela: "inicio",
  rpg: null,
  layout: null,
  /** Sidebar do layout aberto visível? Vale pra todos os layouts da sessão. */
  sidebarAberta: true,

  mudarRpg: (campos) => set((s) => ({ rpg: { ...s.rpg, ...campos } })),
  irInicio: () => set({ tela: "inicio", rpg: null, layout: null }),
  abrirRpg: (rpg) => set({ tela: "layouts", rpg, layout: null }),
  abrirLayout: (layout) =>
    set((s) => {
      if (layout.arquivo) guardarUltimo({ pasta: s.rpg.pasta, arquivo: layout.arquivo, nome: layout.nome });
      return { tela: "workspace", layout };
    }),
  continuar: (rpg, layout) => set({ tela: "workspace", rpg, layout }),
  voltarLayouts: () => set({ tela: "layouts", layout: null }),
  alternarSidebar: () => set((s) => ({ sidebarAberta: !s.sidebarAberta })),
}));
