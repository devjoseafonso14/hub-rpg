// Introdução: ao abrir o app, símbolos vão virando "HUB de RPG" ao lado do escudo (uns 2 segundos).
// Só texto e opacidade, e some da tela quando acaba. Clique ou tecla pula; as configurações desligam de vez.
import { useEffect, useRef, useState } from "react";
import { Escudo } from "./Icone";

const CHAVE = "hub.intro"; // "nao" = desligada
const NOME = "HUB de RPG";
const SIMBOLOS = "ᚠᚱᛟᛞᛉᛒᛗ#%&?/<>01*+=";

const COMECA = 350; // ms até a primeira letra aparecer certa
const POR_LETRA = 95;
const FIM = 1850;
const SAIDA = 250;

export const introLigada = () => localStorage.getItem(CHAVE) !== "nao";
export const ligarIntro = (sim) => (sim ? localStorage.removeItem(CHAVE) : localStorage.setItem(CHAVE, "nao"));

/** Uma vez por abertura do app (recarregar a tela não repete). */
function deveMostrar() {
  if (sessionStorage.getItem("hub.introVista")) return false;
  return introLigada() && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}

const sorteio = () => SIMBOLOS[Math.floor(Math.random() * SIMBOLOS.length)];

export default function Intro() {
  const [fase, setFase] = useState(() => (deveMostrar() ? "letras" : null)); // "letras" → "saindo" → null
  const [certas, setCertas] = useState(0);
  const inicio = useRef(0);

  useEffect(() => {
    if (fase !== "letras") return;
    sessionStorage.setItem("hub.introVista", "1");
    inicio.current ||= performance.now();
    const relogio = setInterval(() => {
      const t = performance.now() - inicio.current;
      setCertas((t - COMECA) / POR_LETRA); // muda sempre: cada passo sorteia os símbolos que faltam
      if (t > COMECA + NOME.length * POR_LETRA) clearInterval(relogio);
    }, 50);
    const fim = setTimeout(() => setFase("saindo"), FIM);
    const pular = () => setFase("saindo");
    window.addEventListener("keydown", pular);
    return () => {
      clearInterval(relogio);
      clearTimeout(fim);
      window.removeEventListener("keydown", pular);
    };
  }, [fase]);

  useEffect(() => {
    if (fase !== "saindo") return;
    const t = setTimeout(() => setFase(null), SAIDA);
    return () => clearTimeout(t);
  }, [fase]);

  if (!fase) return null;
  return (
    <div className={`intro${fase === "saindo" ? " intro-saindo" : ""}`} onMouseDown={() => setFase("saindo")} aria-hidden="true">
      <Escudo />
      <span className="intro-nome">
        {[...NOME].map((letra, i) => (
          // a letra certa sempre ocupa o lugar dela, então nada se mexe enquanto os símbolos trocam
          <span key={i} className={i < certas || letra === " " ? "" : "intro-sorteio"} data-simbolo={i < certas ? undefined : sorteio()}>
            {letra}
          </span>
        ))}
      </span>
    </div>
  );
}
