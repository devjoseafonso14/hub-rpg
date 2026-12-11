// Monta o rascunho da prova cruzada (usado pelo teste e pra refazer `cabecalho-gerado.md`).
import { addCampo, addGrupo, addLista, criarRascunho, mudarItens, acharNo } from "../editarCabecalho.js";

export const VALORES = [
  ["dois pontos", "a: b"],
  ["hash", "a #b"],
  ["aspas", "\"x\" e 'y'"],
  ["barra", "c:\\pasta"],
  ["acento", "Ação"],
  ["espacos", "  x  "],
  ["vazio", ""],
  ["sim", "yes"],
  ["numero texto", "1e3"],
  ["hex", "0x1F"],
  ["hora", "12:30"],
  ["conta", "3+base"],
  ["recurso", "9/10+base"],
  ["dado", "1d4+base"],
  ["menos", "-x"],
  ["num", "6"],
  ["neg", "-2"],
  ["a: b", "chave com dois pontos"],
  ["#k", "chave com cerquilha"],
  ["1", "chave número"],
  ["it's", "apóstrofo"],
];

export function rascunhoGerado() {
  let r = criarRascunho("---\nbase: 1\n---\n# Corpo\n", { base: 1 }, ["base"]);
  for (const [k, v] of VALORES) r = addCampo(r, null, k, v);
  r = addGrupo(r, null, "g");
  const g = r.raiz.at(-1).id;
  r = addCampo(r, g, "x", "1");
  r = addGrupo(r, g, "sub");
  r = addCampo(r, acharNo(r, r.raiz.at(-1).id).no.filhos.at(-1).id, "y", "1d6");
  r = addLista(r, null, "l");
  r = mudarItens(r, r.raiz.at(-1).id, ["a", "b: c", "#d", "7"]);
  r = addLista(r, null, "lv");
  r = addGrupo(r, null, "gv");
  return r;
}
