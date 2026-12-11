import { useState } from "react";
import { formatar } from "./campos.js";
import { comoNumero } from "./numeros.js";

/** Número digitável: vale ao sair do campo ou no Enter; texto que não é número volta ao anterior. */
export function CampoNumero({ valor, nome, desabilitado, aoMudar }) {
  const [texto, setTexto] = useState(null); // null = mostrando o valor
  const confirmar = () => {
    if (texto !== null) {
      const n = comoNumero(texto.replace(",", "."));
      if (n !== null && n !== valor) aoMudar(n);
    }
    setTexto(null);
  };
  return (
    <input
      className="campo ficha-valor"
      inputMode="decimal"
      aria-label={nome}
      disabled={desabilitado}
      value={texto ?? formatar(valor)}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancelar) {
          delete e.currentTarget.dataset.cancelar;
          setTexto(null);
        } else confirmar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.dataset.cancelar = "1";
          e.currentTarget.blur();
        }
      }}
    />
  );
}
