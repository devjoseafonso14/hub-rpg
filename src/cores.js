// Cor de cada RPG (campo `cor` do .hub/rpg.json): o nome de uma destas. Todas têm contraste com o
// fundo escuro e com o texto escuro dos botões. Sem cor, ou com um nome que não existe: dourado.
import { loadData, saveData } from "./api";

export const CORES = {
  dourado: "#d9a75a",
  laranja: "#e8935c",
  vermelho: "#e87c74",
  rosa: "#e58fb8",
  roxo: "#b49af0",
  azul: "#7caee8",
  turquesa: "#62c4b9",
  verde: "#8ac27e",
  prata: "#b9bec9",
};

export const corDe = (rpg) => CORES[rpg?.cor] ?? CORES.dourado;

/** Pinta a janela: o resto do CSS deriva de --destaque. */
export function pintar(rpg) {
  document.documentElement.style.setProperty("--destaque", corDe(rpg));
}

/** Grava a cor sem mexer no resto do rpg.json. */
export async function salvarCor(pasta, cor) {
  const atual = await loadData(pasta, "rpg");
  await saveData(pasta, "rpg", { ...atual, cor });
}
