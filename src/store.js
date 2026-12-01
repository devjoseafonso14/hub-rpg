// Estado de interface (zustand).
import { create } from "zustand";

/**
 * Telas: "inicio" (lista de RPGs) → "layouts" (layouts de um RPG) → "workspace" (layout aberto).
 * rpg: { pasta, nome, descricao? }
 * layout: { arquivo, nome } (salvo) ou { nome } sem arquivo (novo, ainda não salvo)
 */
export const useNav = create((set) => ({
  tela: "inicio",
  rpg: null,
  layout: null,
  /** Sidebar do layout aberto visível? Vale pra todos os layouts da sessão. */
  sidebarAberta: true,

  irInicio: () => set({ tela: "inicio", rpg: null, layout: null }),
  abrirRpg: (rpg) => set({ tela: "layouts", rpg, layout: null }),
  abrirLayout: (layout) => set({ tela: "workspace", layout }),
  voltarLayouts: () => set({ tela: "layouts", layout: null }),
  alternarSidebar: () => set((s) => ({ sidebarAberta: !s.sidebarAberta })),
}));
