// Mudanças no disco (etapa 7): o Rust vigia a pasta de RPGs e manda o evento "hub://mudou"
// com { mudancas: [{ rpg, caminhos: ["sistemas/magia.md", ...] }], tudo }.
// `tudo: true` = eventos se perderam; quem escuta recarrega o que mostra.
import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";

export const EVENTO = "hub://mudou";

const ouvintes = new Set();
let escutando = null;

function comecar() {
  if (escutando) return;
  escutando = listen(EVENTO, (evento) => {
    for (const ouvinte of ouvintes) ouvinte(evento.payload);
  }).catch(() => {
    escutando = null; // tenta de novo no próximo componente que escutar
  });
}

/** Chama `fn(aviso)` a cada lote de mudanças. Devolve a função que para de escutar. */
export function escutarMudancas(fn) {
  comecar();
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

/** O aviso mexe no RPG `rpg` (num caminho que passa no `filtro`, se tiver)? */
export function afeta(aviso, rpg, filtro = () => true) {
  if (aviso.tudo) return true;
  return aviso.mudancas.some((m) => m.rpg === rpg && m.caminhos.some(filtro));
}

/**
 * Número que sobe sempre que chega um aviso em que `teste(aviso)` é verdadeiro.
 * Use como dependência de um useEffect pra recarregar o que a tela mostra.
 */
export function useVersao(teste) {
  const [versao, setVersao] = useState(0);
  const testeAtual = useRef(teste);
  testeAtual.current = teste;
  useEffect(
    () =>
      escutarMudancas((aviso) => {
        if (testeAtual.current(aviso)) setVersao((v) => v + 1);
      }),
    [],
  );
  return versao;
}

/** Versão de um arquivo: sobe quando ele muda no disco. */
export function useVersaoArquivo(rpg, caminho) {
  return useVersao((aviso) => afeta(aviso, rpg, (c) => c === caminho));
}
