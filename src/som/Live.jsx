import { useEffect, useState } from "react";
import { toggleFullscreen } from "../api";
import { escutarMudancas } from "../mudancas";
import { abrirCanal } from "./canal";
import Fundo from "./Fundo";
import { criarMotor } from "./motor";
import { proximaLivre } from "./tempo";
import "./som.css";

/**
 * Tela da live: só o fundo escolhido na mesa de som. É ela que toca os sons, pra sair junto
 * na transmissão. Dois cliques ou F11 = tela cheia.
 */
export default function Live() {
  const [fundo, setFundo] = useState(null);

  useEffect(() => {
    let canal;
    let relogio;
    let filas = []; // as listas da mesa, pra saber que música vem depois
    const contar = () => {
      const tocando = motor.tocando();
      canal?.postMessage({ t: "estado", tocando, bloqueado: motor.bloqueado() });
      clearTimeout(relogio);
      if (tocando.length) relogio = setTimeout(contar, 500); // posição de cada som
    };
    const motor = criarMotor({
      aoMudar: contar,
      aoErro: (texto) => canal?.postMessage({ t: "erro", texto }),
      // a próxima da lista que não está tocando (uma chuva no meio fica tocando e é pulada)
      proxima(som) {
        const lista = filas.find((sons) => sons.some((s) => s.id === som.id));
        return lista && proximaLivre(lista, som.id, new Set(motor.tocando().map((t) => t.id)));
      },
    });
    canal = abrirCanal((m) => {
      if (m.t === "oi") contar();
      else if (m.t === "fundo") setFundo(m.fundo);
      else if (m.t === "filas") filas = m.filas;
      else if (["tocar", "ajustar"].includes(m.t)) motor[m.t](m.som);
      else if (m.t === "parar") motor.parar(m.id);
      else if (m.t === "passarAgora") motor.passarAgora(m.id);
      else if (m.t === "pararTudo") motor.pararTudo();
    });
    canal.postMessage({ t: "pronta" });
    contar();

    const pararDeEscutar = escutarMudancas(motor.esquecerArquivos);
    const tchau = () => canal.postMessage({ t: "tchau" });
    const tecla = (e) => {
      if (e.key !== "F11") return;
      e.preventDefault();
      toggleFullscreen();
    };
    window.addEventListener("pagehide", tchau);
    window.addEventListener("pointerdown", motor.liberar);
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("pagehide", tchau);
      window.removeEventListener("pointerdown", motor.liberar);
      window.removeEventListener("keydown", tecla);
      pararDeEscutar();
      clearTimeout(relogio);
      canal.close();
      canal = null;
      motor.fechar();
      clearTimeout(relogio);
    };
  }, []);

  return (
    <div className="live" onDoubleClick={() => toggleFullscreen()}>
      <Fundo fundo={fundo} />
    </div>
  );
}
