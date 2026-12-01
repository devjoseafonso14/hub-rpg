import { useEffect, useRef, useState } from "react";

/** Janela modal simples. Escape ou clique fora cancelam. */
function Modal({ titulo, aoCancelar, children }) {
  useEffect(() => {
    const tecla = (e) => e.key === "Escape" && aoCancelar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoCancelar]);

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoCancelar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo}>
        <h2 className="modal-titulo">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

/** Pede um nome (ex.: "Salvar layout como"). */
export function PedirNome({ titulo, inicial = "", botao = "Salvar", aoConfirmar, aoCancelar }) {
  const [nome, setNome] = useState(inicial);
  const campo = useRef(null);

  useEffect(() => {
    campo.current?.focus();
    campo.current?.select();
  }, []);

  const valido = nome.trim().length > 0;
  return (
    <Modal titulo={titulo} aoCancelar={aoCancelar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valido) aoConfirmar(nome.trim());
        }}
      >
        <input
          ref={campo}
          className="campo"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={100}
          aria-label="Nome"
        />
        <div className="modal-acoes">
          <button type="button" className="botao" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-principal" disabled={!valido}>
            {botao}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Pergunta com várias saídas: opcoes = [{ rotulo, acao, principal?, perigo? }]. */
export function Perguntar({ titulo, texto, opcoes, aoCancelar }) {
  return (
    <Modal titulo={titulo} aoCancelar={aoCancelar}>
      {texto && <p className="apagado">{texto}</p>}
      <div className="modal-acoes">
        <button className="botao" onClick={aoCancelar}>
          Cancelar
        </button>
        {opcoes.map((o) => (
          <button
            key={o.rotulo}
            className={
              o.principal ? "botao botao-principal" : o.perigo ? "botao botao-perigo" : "botao"
            }
            onClick={o.acao}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
    </Modal>
  );
}
