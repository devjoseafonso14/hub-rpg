import { Suspense, lazy, useEffect, useState } from "react";
import { Modal } from "../components/Dialogo";
import Icone from "../components/Icone";
import "./ajuda.css";

// só carrega quando alguém abre
const Guia = lazy(() => import("./Guia"));

/** Botão "?" (e F1). Com `aoAbrir`, quem usa decide onde o guia abre; sem, abre numa janelinha. */
export default function BotaoAjuda({ className = "botao", tema, aoAbrir }) {
  const [aberto, setAberto] = useState(false);
  const abrir = aoAbrir ?? (() => setAberto(true));
  useEffect(() => {
    const tecla = (e) => {
      if (e.key !== "F1") return;
      e.preventDefault();
      abrir();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });
  const fechar = () => setAberto(false);
  return (
    <>
      <button className={`${className} botao-icone`} onClick={abrir} data-dica="ajuda" aria-label="Guia de uso" title="Como usar (F1)">
        <Icone nome="ajuda" />
      </button>
      {aberto && (
        <Modal titulo="Como usar o HUB" largo aoCancelar={fechar}>
          <Suspense fallback={null}>
            <Guia tema={tema} aoRever={fechar} />
          </Suspense>
          <div className="modal-acoes">
            <button className="botao" onClick={fechar}>
              Fechar
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Guia num painel (component "guia"). */
export function PainelGuia({ params }) {
  return (
    <div className="painel-rolagem">
      <Suspense fallback={null}>
        <Guia tema={params.tema} />
      </Suspense>
    </div>
  );
}

export function abrirGuia(api, tema) {
  const painel = api.getPanel("guia");
  if (painel) return painel.api.setActive();
  api.addPanel({
    id: "guia",
    component: "guia",
    title: "Guia",
    params: { tema },
    position: api.panels.length ? { direction: "right" } : undefined,
  });
}
