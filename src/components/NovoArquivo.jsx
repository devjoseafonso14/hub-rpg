import { useEffect, useMemo, useRef, useState } from "react";
import { createFile, listTemplates } from "../api";

/** Todas as pastas da árvore, com o caminho mostrado "reinos › reino-norte". */
export function listarPastas(arvore, pai = []) {
  const out = [];
  for (const no of arvore ?? []) {
    if (no.tipo !== "pasta") continue;
    const rotulo = [...pai, no.nome];
    out.push({ caminho: no.caminho, rotulo: rotulo.join(" › ") });
    out.push(...listarPastas(no.filhos, rotulo));
  }
  return out;
}

/**
 * Diálogo "Novo arquivo": cria um .md numa pasta do RPG (nunca sobrescreve).
 * Modelos vêm de <rpg>/.hub/modelos/*.md.
 */
export default function NovoArquivo({ rpg, arvore, pastaInicial = "", aoCriar, aoCancelar }) {
  const pastas = useMemo(
    () => [{ caminho: "", rotulo: "(pasta do RPG)" }, ...listarPastas(arvore)],
    [arvore],
  );
  const [nome, setNome] = useState("");
  const [pasta, setPasta] = useState(pastaInicial);
  const [modelos, setModelos] = useState([]);
  const [modelo, setModelo] = useState("");
  const [erro, setErro] = useState(null);
  const [criando, setCriando] = useState(false);
  const campo = useRef(null);

  useEffect(() => {
    campo.current?.focus();
    listTemplates(rpg).then(setModelos).catch(() => setModelos([]));
  }, [rpg]);

  useEffect(() => {
    const tecla = (e) => e.key === "Escape" && aoCancelar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoCancelar]);

  async function criar(e) {
    e.preventDefault();
    if (!nome.trim() || criando) return;
    setCriando(true);
    setErro(null);
    try {
      const caminho = await createFile(rpg, pasta, nome.trim(), modelo || null);
      aoCriar(caminho);
    } catch (e) {
      const texto = String(e);
      setErro(
        texto.startsWith("já existe")
          ? "Já existe um arquivo com esse nome nessa pasta. O HUB não sobrescreve arquivos; escolha outro nome."
          : texto,
      );
      setCriando(false);
    }
  }

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoCancelar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Novo arquivo">
        <h2 className="modal-titulo">Novo arquivo</h2>
        <form onSubmit={criar} className="formulario">
          <label>
            <span>Nome</span>
            <input
              ref={campo}
              className="campo"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Emboscada na ponte"
              maxLength={100}
            />
          </label>
          <label>
            <span>Pasta</span>
            <select className="campo" value={pasta} onChange={(e) => setPasta(e.target.value)}>
              {pastas.map((p) => (
                <option key={p.caminho} value={p.caminho}>
                  {p.rotulo}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Modelo</span>
            <select className="campo" value={modelo} onChange={(e) => setModelo(e.target.value)}>
              <option value="">Em branco</option>
              {modelos.map((m) => (
                <option key={m.arquivo} value={m.arquivo}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
          {modelos.length === 0 && (
            <p className="dica apagado">
              Dica: arquivos <code>.md</code> em <code>.hub/modelos/</code> deste RPG viram modelos.
            </p>
          )}
          {erro && <p className="aviso-erro">{erro}</p>}
          <div className="modal-acoes">
            <button type="button" className="botao" onClick={aoCancelar}>
              Cancelar
            </button>
            <button type="submit" className="botao botao-principal" disabled={!nome.trim() || criando}>
              {criando ? "Criando…" : "Criar"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
