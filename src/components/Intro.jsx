// Introdução: ao abrir o app, o escudo se desenha, as letras de "HUB de RPG" sobem uma a uma e,
// no fim, escudo e nome voam pro topo da tela inicial (uns 2,3 s). Tudo em CSS, uma vez; depois
// some da tela e não sobra nada rodando. Clique ou tecla pula; as configurações desligam de vez.
// A janela abre escondida: a animação só começa depois que o Rust a mostrou (avisarPronta).
import { useEffect, useRef, useState } from "react";
import { janelaPronta } from "../api";
import { voo } from "../introVoo";
import { Escudo } from "./Icone";

const CHAVE = "hub.intro"; // "nao" = desligada
const NOME = "HUB de RPG";
const SAI_EM = 1750; // ms depois de começar
const RESERVA_SAIDA = 700; // se o fim da transição não chegar, desmonta assim mesmo

export const introLigada = () => localStorage.getItem(CHAVE) !== "nao";
export const ligarIntro = (sim) => (sim ? localStorage.removeItem(CHAVE) : localStorage.setItem(CHAVE, "nao"));

let aviso = null;
/** Avisa o Rust (uma vez) que a primeira tela está desenhada: fontes prontas, no máximo 1,5 s. Nunca rejeita. */
export function avisarPronta() {
  aviso ||= Promise.race([document.fonts?.ready, new Promise((ok) => setTimeout(ok, 1500))])
    .then(() => janelaPronta())
    .catch(() => {});
  return aviso;
}

/** Uma vez por abertura do app (recarregar a tela não repete). */
function deveMostrar() {
  if (sessionStorage.getItem("hub.introVista")) return false;
  return introLigada() && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Retângulo do texto (não da caixa, que no título da tela inicial ocupa a linha toda). */
function retanguloDoTexto(el) {
  const faixa = document.createRange();
  faixa.selectNodeContents(el);
  return faixa.getBoundingClientRect();
}

const variaveis = (v) => (v ? { "--x": `${v.x}px`, "--y": `${v.y}px`, "--s": v.escala } : undefined);

export default function Intro() {
  const [fase, setFase] = useState(() => (deveMostrar() ? "esperando" : null)); // esperando → rodando → saindo → null
  const [voos, setVoos] = useState(null);
  const [rapida, setRapida] = useState(false);
  const escudo = useRef(null);
  const nome = useRef(null);
  const faseAtual = useRef(fase);
  faseAtual.current = fase;

  // começa só com a janela na tela: depois do aviso ao Rust (que a mostra) e de dois quadros
  useEffect(() => {
    if (fase !== "esperando") return;
    sessionStorage.setItem("hub.introVista", "1");
    let vivo = true;
    let quadro = 0;
    avisarPronta().finally(() => {
      if (!vivo) return;
      quadro = requestAnimationFrame(() => {
        quadro = requestAnimationFrame(() => vivo && setFase("rodando"));
      });
    });
    return () => {
      vivo = false;
      cancelAnimationFrame(quadro);
    };
  }, [fase]);

  // saída: mede a intro (sem transform) e o cabeçalho da tela inicial, e voa até lá
  const sair = (pulando) => {
    if (faseAtual.current !== "esperando" && faseAtual.current !== "rodando") return;
    faseAtual.current = "saindo";
    const medir = () => {
      const alvoEscudo = document.querySelector(".cabecalho .escudo");
      const alvoNome = document.querySelector(".cabecalho .titulo");
      if (!alvoEscudo || !alvoNome || !escudo.current || !nome.current) return null;
      return {
        escudo: voo(escudo.current.getBoundingClientRect(), alvoEscudo.getBoundingClientRect()),
        // a caixa do nome da intro tem a largura do texto (o transform das letras não conta nela)
        nome: voo(nome.current.getBoundingClientRect(), retanguloDoTexto(alvoNome)),
      };
    };
    const comecar = (medidas) => {
      setVoos(medidas);
      setRapida(pulando);
      setFase("saindo");
    };
    const medidas = medir();
    if (medidas) comecar(medidas);
    else requestAnimationFrame(() => comecar(medir())); // uma nova tentativa; sem cabeçalho, só apaga
  };
  const sairRef = useRef(sair);
  sairRef.current = sair;

  // tecla pula e não faz mais nada por baixo (ex.: Ctrl+K); hora de sair sozinha
  useEffect(() => {
    if (fase !== "esperando" && fase !== "rodando") return;
    const tecla = (e) => {
      e.preventDefault();
      e.stopPropagation();
      sairRef.current(true);
    };
    window.addEventListener("keydown", tecla, true);
    const fim = fase === "rodando" ? setTimeout(() => sairRef.current(false), SAI_EM) : 0;
    return () => {
      window.removeEventListener("keydown", tecla, true);
      clearTimeout(fim);
    };
  }, [fase]);

  useEffect(() => {
    if (fase !== "saindo") return;
    const t = setTimeout(() => setFase(null), RESERVA_SAIDA);
    return () => clearTimeout(t);
  }, [fase]);

  if (!fase) return null;
  const fimDaTransicao = (e) => {
    if (e.target === e.currentTarget && e.propertyName === "opacity") setFase(null);
  };
  return (
    <div
      className={`intro intro-${fase}${rapida ? " intro-rapida" : ""}${fase === "saindo" && !voos ? " intro-sem-alvo" : ""}`}
      onMouseDown={() => sair(true)}
      onTransitionEnd={fase === "saindo" ? fimDaTransicao : undefined}
      aria-hidden="true"
    >
      <span className="intro-escudo" ref={escudo} style={variaveis(voos?.escudo)}>
        <Escudo desenho />
      </span>
      <span className="intro-nome" ref={nome} style={variaveis(voos?.nome)}>
        {[...NOME].map((letra, i) => (
          <span key={i} className="intro-letra" style={{ "--i": i }}>
            {letra}
          </span>
        ))}
      </span>
    </div>
  );
}
