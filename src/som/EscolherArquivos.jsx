import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Dialogo";
import { normalizar } from "../busca/texto";
import { extensao } from "../viewers/caminhos";

/** Arquivos da árvore com uma das extensões: [{ caminho, nome }]. */
function arquivosCom(arvore, extensoes, out = []) {
  for (const no of arvore) {
    if (no.tipo === "pasta") arquivosCom(no.filhos, extensoes, out);
    else if (extensoes.includes(extensao(no.caminho))) out.push({ caminho: no.caminho, nome: no.nome });
  }
  return out;
}

/**
 * Escolhe arquivos do RPG. `varios`: marca vários e confirma; senão, um clique escolhe.
 * `extra` (opcional): algo a mais mostrado antes dos botões (ex.: "Baixar por link…").
 */
export default function EscolherArquivos({ titulo, arvore, extensoes, varios, vazio, extra, aoConfirmar, aoCancelar }) {
  const [busca, setBusca] = useState("");
  const [marcados, setMarcados] = useState([]);
  const campo = useRef(null);
  useEffect(() => campo.current?.focus(), []);

  const arquivos = arquivosCom(arvore ?? [], extensoes);
  const termo = normalizar(busca.trim());
  const achados = arquivos.filter((a) => normalizar(a.caminho).includes(termo));
  const alternar = (a) =>
    setMarcados((m) => (m.some((x) => x.caminho === a.caminho) ? m.filter((x) => x.caminho !== a.caminho) : [...m, a]));

  return (
    <Modal titulo={titulo} aoCancelar={aoCancelar}>
      {arquivos.length > 0 && (
        <input
          ref={campo}
          className="campo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar pelo nome…"
          aria-label="Procurar arquivo"
        />
      )}
      <ul className="lista-escolha">
        {arvore && achados.length === 0 && (
          <li className="apagado">{arquivos.length ? "Nenhum arquivo com esse nome." : vazio}</li>
        )}
        {achados.map((a) => {
          const marcado = marcados.some((x) => x.caminho === a.caminho);
          return (
            <li key={a.caminho}>
              <button
                type="button"
                className={marcado ? "escolhido" : undefined}
                aria-pressed={varios ? marcado : undefined}
                onClick={() => (varios ? alternar(a) : aoConfirmar([a]))}
              >
                <span>
                  {marcado && "✓ "}
                  {a.nome}
                </span>
                <span className="apagado">{a.caminho}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {extra}
      <div className="modal-acoes">
        <button className="botao" onClick={aoCancelar}>
          Cancelar
        </button>
        {varios && (
          <button className="botao botao-principal" disabled={!marcados.length} onClick={() => aoConfirmar(marcados)}>
            {marcados.length > 1 ? `Adicionar ${marcados.length}` : "Adicionar"}
          </button>
        )}
      </div>
    </Modal>
  );
}
