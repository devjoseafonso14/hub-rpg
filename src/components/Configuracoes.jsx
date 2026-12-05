import { useState } from "react";
import { setSitesDark, sitesEscuros } from "../api";
import { Modal } from "./Dialogo";
import Icone from "./Icone";
import { introLigada, ligarIntro } from "./Intro";

const OPCOES = [
  {
    nome: "Modo escuro nos sites",
    texto: "Escurece os sites abertos dentro do HUB, mesmo os que só têm tema claro.",
    ler: sitesEscuros,
    mudar: setSitesDark,
  },
  { nome: "Introdução", texto: "Mostra a animação ao abrir o HUB.", ler: introLigada, mudar: ligarIntro },
];

function Opcao({ nome, texto, ler, mudar }) {
  const [ligada, setLigada] = useState(ler);
  return (
    <label className="config-opcao">
      <input
        type="checkbox"
        checked={ligada}
        onChange={(e) => {
          setLigada(e.target.checked);
          mudar(e.target.checked);
        }}
      />
      <span>
        {nome}
        <span className="apagado">{texto}</span>
      </span>
    </label>
  );
}

/** Botão e janela de configurações do app. Vale pra todos os RPGs e fica só neste PC. */
export default function BotaoConfig({ className = "botao" }) {
  const [aberto, setAberto] = useState(false);
  const fechar = () => setAberto(false);
  return (
    <>
      <button className={`${className} botao-icone`} onClick={() => setAberto(true)} aria-label="Configurações" title="Configurações">
        <Icone nome="config" />
      </button>
      {aberto && (
        <Modal titulo="Configurações" aoCancelar={fechar}>
          {OPCOES.map((o) => (
            <Opcao key={o.nome} {...o} />
          ))}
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
