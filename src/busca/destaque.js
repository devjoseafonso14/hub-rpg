// Destacar o termo buscado dentro de um painel (markdown ou camada de texto do PDF).
//
// Usa a CSS Custom Highlight API: marca trechos com Range, sem mexer no HTML que o React
// desenhou. As cores ficam em styles.css (::highlight(busca) e ::highlight(busca-atual)).
// Vários painéis podem destacar ao mesmo tempo: cada um registra os seus trechos aqui.
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { normalizar, normalizarComMapa, posicoes } from "./texto";

const registros = new Map(); // dono → { trechos: Range[], atual: Range | null }

function aplicar() {
  if (!window.CSS?.highlights || typeof Highlight === "undefined") return;
  const todos = [];
  const atuais = [];
  for (const r of registros.values()) {
    todos.push(...r.trechos);
    if (r.atual) atuais.push(r.atual);
  }
  CSS.highlights.set("busca", new Highlight(...todos));
  CSS.highlights.set("busca-atual", new Highlight(...atuais));
}

export function marcar(dono, trechos, atual = null) {
  registros.set(dono, { trechos, atual });
  aplicar();
}

export function desmarcar(dono) {
  if (registros.delete(dono)) aplicar();
}

/**
 * Trechos (Range) onde `termo` aparece no texto visível de `el`, sem acento/maiúscula.
 * Acha também quando o termo atravessa elementos (ex.: "Lobo **Sombrio**").
 */
export function acharNoElemento(el, termo) {
  const q = normalizar(termo);
  if (!el || !q) return [];
  const nos = [];
  const andar = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let texto = "";
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    nos.push({ no: n, inicio: texto.length });
    texto += n.nodeValue;
  }
  if (!texto) return [];
  const { norm, mapa } = normalizarComMapa(texto);

  // posição no texto juntado → (nó, deslocamento)
  const ponto = (pos) => {
    let lo = 0;
    let hi = nos.length - 1;
    while (lo < hi) {
      const meio = (lo + hi + 1) >> 1;
      if (nos[meio].inicio <= pos) lo = meio;
      else hi = meio - 1;
    }
    return [nos[lo].no, pos - nos[lo].inicio];
  };

  return posicoes(norm, q, 500).map((p) => {
    const r = document.createRange();
    const [noIni, offIni] = ponto(mapa[p]);
    const [noFim, offFim] = ponto(mapa[p + q.length - 1]);
    r.setStart(noIni, offIni);
    r.setEnd(noFim, offFim + 1);
    return r;
  });
}

/** Rola até o trecho, centralizado. */
export function rolarAte(trecho) {
  const el = trecho?.startContainer?.parentElement;
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/**
 * Pedidos de destaque por painel: a busca abre um arquivo e pede pra destacar `termo`
 * (e, no PDF, ir pra `pagina`). Fica fora dos parâmetros do painel pra não entrar no layout salvo.
 */
export const useDestaques = create((set) => ({
  porPainel: {},
  pedir: (painel, destaque) =>
    set((s) => ({ porPainel: { ...s.porPainel, [painel]: { ...destaque, vez: Date.now() } } })),
  limpar: (painel) =>
    set((s) => {
      const porPainel = { ...s.porPainel };
      delete porPainel[painel];
      return { porPainel };
    }),
}));

/**
 * Destaque num elemento já desenhado (markdown): acha o termo, marca tudo e vai no 1º.
 * `chave` muda quando o conteúdo muda (aí acha de novo). Devolve { total, atual, ir(±1) }.
 */
export function useDestaqueNoElemento(dono, elRef, termo, chave) {
  const [estado, setEstado] = useState({ total: 0, atual: 0 });
  const trechos = useRef([]);

  useEffect(() => {
    if (!termo) {
      desmarcar(dono);
      setEstado({ total: 0, atual: 0 });
      return;
    }
    // espera o React desenhar
    const quadro = requestAnimationFrame(() => {
      trechos.current = acharNoElemento(elRef.current, termo);
      const primeiro = trechos.current[0] ?? null;
      marcar(dono, trechos.current, primeiro);
      rolarAte(primeiro);
      setEstado({ total: trechos.current.length, atual: 0 });
    });
    return () => cancelAnimationFrame(quadro);
  }, [dono, termo, chave]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => desmarcar(dono), [dono]);

  const ir = (passo) =>
    setEstado((e) => {
      if (!e.total) return e;
      const atual = (e.atual + passo + e.total) % e.total;
      marcar(dono, trechos.current, trechos.current[atual]);
      rolarAte(trechos.current[atual]);
      return { ...e, atual };
    });

  return { ...estado, ir };
}
