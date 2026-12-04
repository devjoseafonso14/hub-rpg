import { useState } from "react";
import { CORES, corDe } from "../cores";
import { Modal } from "./Dialogo";

/** Bolinha com a cor do RPG; clicar abre a paleta. */
export default function BotaoCor({ rpg, aoEscolher }) {
  const [aberto, setAberto] = useState(false);
  const atual = corDe(rpg);
  return (
    <>
      <button className="botao botao-icone" onClick={() => setAberto(true)} aria-label="Cor deste RPG" title="Cor deste RPG">
        <span className="cor" style={{ background: atual }} />
      </button>
      {aberto && (
        <Modal titulo="Cor deste RPG" aoCancelar={() => setAberto(false)}>
          <div className="cores">
            {Object.entries(CORES).map(([nome, valor]) => (
              <button
                key={nome}
                aria-pressed={valor === atual}
                onClick={() => {
                  setAberto(false);
                  aoEscolher(nome);
                }}
              >
                <span className="cor" style={{ background: valor }} />
                {nome}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
