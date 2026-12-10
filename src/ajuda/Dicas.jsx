import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";

// Telas que já mostraram as dicas.
const CHAVE = "hub.dicasVistas";
function vistas() {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const usePedido = create(() => ({ vez: 0 }));
/** Mostra as dicas desta tela agora e as das outras quando elas abrirem. */
export function reverDicas() {
  localStorage.removeItem(CHAVE);
  usePedido.setState((s) => ({ vez: s.vez + 1 }));
}

const alvoDe = (passo) => document.querySelector(`[data-dica="${passo.alvo}"]`);

/**
 * Balões que apontam pras partes da tela, só na primeira vez (ou quando o guia pede).
 * passos: [{ alvo, texto }], onde `alvo` é o data-dica de um elemento. Os que não estão na tela são pulados.
 */
export default function Dicas({ tela, passos }) {
  const vez = usePedido((s) => s.vez);
  const vezInicial = useRef(vez);
  const [fila, setFila] = useState([]);

  useEffect(() => {
    if (vez === vezInicial.current && vistas().includes(tela)) return;
    let vivo = true;
    let t2;
    const naTela = () => passos.filter((p) => alvoDe(p)?.getClientRects().length);
    // depois da animação de entrada, com tudo no lugar
    const t = setTimeout(async () => {
      await Promise.allSettled(document.getAnimations().map((a) => a.finished));
      if (!vivo) return;
      const achados = naTela();
      if (achados.length === passos.length) return setFila(achados);
      // falta algum (ex.: as listas da mesa ainda chegando): olha de novo uma vez só
      t2 = setTimeout(() => vivo && setFila(naTela()), 1000);
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [vez, tela]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!fila.length) return null;
  const acabar = () => {
    localStorage.setItem(CHAVE, JSON.stringify([...new Set([...vistas(), tela])]));
    setFila([]);
  };
  return (
    <Balao
      key={fila[0].alvo}
      passo={fila[0]}
      ultimo={fila.length === 1}
      aoSeguir={() => (fila.length > 1 ? setFila(fila.slice(1)) : acabar())}
      aoPular={acabar}
    />
  );
}

function Balao({ passo, ultimo, aoSeguir, aoPular }) {
  const balao = useRef(null);
  const [lugar, setLugar] = useState(null); // { foco, balao }

  useLayoutEffect(() => {
    const medir = () => {
      const r = alvoDe(passo)?.getBoundingClientRect();
      if (!r) return aoSeguir();
      const { offsetWidth: l, offsetHeight: a } = balao.current;
      const caber = (v, max) => Math.max(12, Math.min(v, max - 12));
      let x = caber(r.left + r.width / 2 - l / 2, innerWidth - l);
      let y = r.bottom + 14;
      if (y + a > innerHeight - 12) y = r.top - a - 14; // não cabe embaixo: em cima
      if (y < 12) {
        // alvo alto, como a lista de arquivos: do lado
        x = caber(r.right + 14, innerWidth - l);
        y = caber(r.top + 40, innerHeight - a);
      }
      setLugar({
        foco: { left: r.left - 5, top: r.top - 5, width: r.width + 10, height: r.height + 10 },
        balao: { left: x, top: y },
      });
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [passo]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    balao.current.querySelector(".botao-principal").focus({ preventScroll: true });
    const tecla = (e) => e.key === "Escape" && aoPular();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="dicas">
      <div className="dica-foco" style={lugar?.foco} />
      <div
        ref={balao}
        className="dica-balao"
        role="dialog"
        aria-label="Dica"
        style={lugar?.balao ?? { visibility: "hidden" }}
      >
        <p>{passo.texto}</p>
        <div className="modal-acoes">
          {!ultimo && (
            <button className="botao botao-pequeno" onClick={aoPular}>
              Pular
            </button>
          )}
          <button className="botao botao-pequeno botao-principal" onClick={aoSeguir}>
            {ultimo ? "Entendi" : "Próxima"}
          </button>
        </div>
      </div>
    </div>
  );
}
