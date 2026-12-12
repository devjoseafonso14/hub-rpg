// Desfazer e refazer (T2 no molde, T3 na ficha): pilhas só na memória, com o valor inteiro de cada
// passo guardado por referência (os valores já são imutáveis). Nada aqui vai pro disco.
import { useRef, useState } from "react";

export const LIMITE_HISTORICO = 100;
export const historicoVazio = () => ({ passado: [], futuro: [], chave: null });

/**
 * Um passo novo: `atual` (o valor antes da mudança) entra no passado e o "refazer" some. Com `chave`
 * igual à do último passo (arrastar a cor, a barra da transparência), junta tudo num passo só.
 */
export function empilhar(h, atual, chave = null, limite = LIMITE_HISTORICO) {
  if (chave && h.chave === chave) return h;
  return { passado: [...h.passado, atual].slice(-limite), futuro: [], chave };
}

/** → { h, valor } com o valor de antes, ou null se não há o que desfazer. */
export function desfazer(h, atual) {
  if (!h.passado.length) return null;
  return { h: { passado: h.passado.slice(0, -1), futuro: [atual, ...h.futuro], chave: null }, valor: h.passado.at(-1) };
}

/** → { h, valor } com o valor desfeito por último, ou null. */
export function refazer(h, atual) {
  if (!h.futuro.length) return null;
  return { h: { passado: [...h.passado, atual], futuro: h.futuro.slice(1), chave: null }, valor: h.futuro[0] };
}

/** Fim de um gesto (soltar o mouse, sair do campo): o próximo passo com a mesma chave não junta. */
export const soltar = (h) => (h.chave ? { ...h, chave: null } : h);

/**
 * O histórico de um valor que mora fora (`valor`/`setValor`). `mudar(novo, chave?)` grava o passo.
 * Tudo fica numa ref (dois Ctrl+Z seguidos antes de redesenhar andam dois passos). Se o valor mudar
 * por fora (outro editor, Cancelar, Salvar), o histórico zera: desfazer nunca volta por cima do que
 * não passou por aqui. Some quando o componente sai.
 */
export function usarHistorico(valor, setValor) {
  const ref = useRef({ h: historicoVazio(), atual: valor });
  const [, redesenhar] = useState(0);
  if (ref.current.atual !== valor) ref.current = { h: historicoVazio(), atual: valor };
  const ir = (r) => {
    if (!r) return;
    ref.current = { h: r.h, atual: r.valor };
    setValor(r.valor);
    redesenhar((n) => n + 1);
  };
  const { h } = ref.current;
  return {
    mudar(novo, chave = null) {
      ref.current = { h: empilhar(ref.current.h, ref.current.atual, chave), atual: novo };
      setValor(novo);
      redesenhar((n) => n + 1);
    },
    desfazer: () => ir(desfazer(ref.current.h, ref.current.atual)),
    refazer: () => ir(refazer(ref.current.h, ref.current.atual)),
    soltar() {
      ref.current = { ...ref.current, h: soltar(ref.current.h) };
    },
    podeDesfazer: h.passado.length > 0,
    podeRefazer: h.futuro.length > 0,
  };
}
