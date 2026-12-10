import Icone from "./Icone";

/** Aviso de vazio: uma linha e um botão. `botao` = { rotulo, icone?, dica?, aoClicar, principal? }. */
export default function Vazio({ texto, botao }) {
  return (
    <p className="vazio-linha">
      <span>{texto}</span>
      {botao && (
        <button
          type="button"
          className={botao.principal ? "botao botao-pequeno botao-principal" : "botao botao-pequeno"}
          title={botao.dica}
          onClick={botao.aoClicar}
        >
          {botao.icone && <Icone nome={botao.icone} />}
          {botao.rotulo}
        </button>
      )}
    </p>
  );
}
