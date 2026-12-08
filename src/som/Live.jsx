import { useEffect, useRef, useState } from "react";
import { toggleFullscreen } from "../api";
import { escutarMudancas } from "../mudancas";
import { abrirCanal } from "./canal";
import Fundo from "./Fundo";
import { CamadaPortraits } from "./PainelPortraits";
import { moverNaLive } from "./portraits";
import { criarMotor } from "./motor";
import { proximaLivre } from "./tempo";
import "./som.css";

/**
 * Tela da live: só o fundo escolhido na mesa de som. É ela que toca os sons, pra sair junto
 * na transmissão. Dois cliques ou F11 = tela cheia.
 */
export default function Live() {
  const [fundo, setFundo] = useState(null);
  const [portraits, setPortraits] = useState(null); // molduras com câmera, por cima do fundo
  const conversa = useRef(null);
  const fimDoVideo = useRef(null); // o vídeo da abertura acabou (ou ela não abriu)

  useEffect(() => {
    // links da internet: o site não fica sabendo de onde veio o pedido (o <video> não tem referrerPolicy próprio)
    const semReferer = Object.assign(document.createElement("meta"), { name: "referrer", content: "no-referrer" });
    document.head.append(semReferer);
    let canal;
    let relogio;
    let filas = []; // as listas da mesa, pra saber que música vem depois
    // abertura em curso: { fundo, depois, fim: "video" | "som" | "tempo", jaTocou, relogio }
    let abertura = null;
    /** Acaba a abertura (uma vez só). `mostrarDepois`: passa pro primeiro fundo da fila; `avisar`: conta pra mesa. */
    const acabarAbertura = (mostrarDepois, avisar = true) => {
      const a = abertura;
      if (!a) return;
      abertura = null;
      clearTimeout(a.relogio);
      if (mostrarDepois) setFundo(a.depois);
      if (avisar) canal?.postMessage({ t: "aberturaAcabou" });
    };
    fimDoVideo.current = (f) => abertura?.fundo === f && acabarAbertura(true);
    const contar = () => {
      const tocando = motor.tocando();
      // imagem com música: acaba quando a música da abertura, depois de ter entrado, some (acabou ou deu erro)
      if (abertura?.fim === "som") {
        if (tocando.some((s) => s.id === "abertura")) abertura.jaTocou = true;
        else if (abertura.jaTocou) acabarAbertura(true);
      }
      canal?.postMessage({ t: "estado", tocando, bloqueado: motor.bloqueado() });
      clearTimeout(relogio);
      if (tocando.length) relogio = setTimeout(contar, 500); // posição de cada som
    };
    function comecarAbertura({ fundo, som, depois, fim, segundos }) {
      acabarAbertura(false, false); // outra ainda rodando (mesa reaberta): a nova manda, e a mesa segue "em abertura"
      motor.parar("abertura");
      abertura = { fundo, depois, fim, jaTocou: false, relogio: null };
      setFundo(fundo);
      if (som) motor.tocar(som);
      if (fim === "tempo") abertura.relogio = setTimeout(() => acabarAbertura(true), segundos * 1000);
    }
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
      else if (m.t === "fundo") {
        // clicou numa imagem durante a abertura: ela acaba, a música dela sai, e fica a imagem clicada
        if (abertura) {
          motor.parar("abertura");
          acabarAbertura(false);
        }
        setFundo(m.fundo);
      } else if (m.t === "abertura") comecarAbertura(m);
      else if (m.t === "pularAbertura") {
        if (abertura) motor.parar("abertura");
        acabarAbertura(true);
      }
      else if (m.t === "filas") filas = m.filas;
      else if (m.t === "portraits") setPortraits(m.portraits);
      else if (m.t === "portraitMove") setPortraits((p) => moverNaLive(p, m));
      else if (["tocar", "ajustar"].includes(m.t)) motor[m.t](m.som);
      else if (m.t === "parar") motor.parar(m.id);
      else if (m.t === "passarAgora") motor.passarAgora(m.id);
      else if (m.t === "pararTudo") {
        motor.pararTudo();
        acabarAbertura(true);
      }
    });
    conversa.current = canal;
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
      conversa.current = null;
      clearTimeout(abertura?.relogio);
      abertura = null;
      motor.fechar();
      clearTimeout(relogio);
      semReferer.remove();
    };
  }, []);

  return (
    <div className="live" onDoubleClick={() => toggleFullscreen()}>
      <Fundo
        fundo={fundo}
        aoEsperar={(arquivo) => conversa.current?.postMessage({ t: "esperando", arquivo })}
        aoErro={(texto) => conversa.current?.postMessage({ t: "erro", texto })}
        aoAcabar={(f) => fimDoVideo.current?.(f)}
      />
      <CamadaPortraits portraits={portraits} />
    </div>
  );
}
