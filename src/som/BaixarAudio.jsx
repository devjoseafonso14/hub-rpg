import { useEffect, useMemo, useRef, useState } from "react";
import { baixarAudio, cancelarDownload } from "../api";
import { Modal } from "../components/Dialogo";
import { listarPastas } from "../components/NovoArquivo";

/**
 * Baixar áudio por link com o yt-dlp do computador. O arquivo vai pra pasta escolhida do RPG
 * (nunca substitui) e entra na lista. Fechar a janela no meio cancela o download.
 */
export default function BaixarAudio({ rpg, arvore, aoBaixar, aoCancelar }) {
  const pastas = useMemo(() => [{ caminho: "", rotulo: "(pasta do RPG)" }, ...listarPastas(arvore)], [arvore]);
  const [link, setLink] = useState("");
  const [nome, setNome] = useState("");
  const [pasta, setPasta] = useState("");
  const [erro, setErro] = useState(null);
  const [baixando, setBaixando] = useState(false);
  const ocupado = useRef(false); // trava no primeiro clique, antes de o React redesenhar
  const vivo = useRef(true);
  const campo = useRef(null);

  useEffect(() => {
    campo.current?.focus();
    vivo.current = true;
    return () => {
      vivo.current = false;
      if (ocupado.current) cancelarDownload().catch(() => {});
    };
  }, []);

  async function baixar(e) {
    e.preventDefault();
    if (ocupado.current || !link.trim() || !nome.trim()) return;
    ocupado.current = true;
    setBaixando(true);
    setErro(null);
    try {
      const caminho = await baixarAudio(rpg, link.trim(), pasta, nome.trim());
      ocupado.current = false;
      if (vivo.current) aoBaixar(caminho);
    } catch (e) {
      ocupado.current = false;
      if (!vivo.current) return;
      const texto = String(e);
      setErro(
        texto.startsWith("já existe")
          ? "Já existe um arquivo com esse nome nessa pasta. O HUB não substitui arquivos; escolha outro nome."
          : texto.startsWith("caminho inválido")
            ? "Esse nome não serve pra arquivo. Evite \\ / : * ? \" < > | e ponto ou espaço no fim."
            : texto,
      );
      setBaixando(false);
    }
  }

  return (
    <Modal titulo="Baixar áudio por link" aoCancelar={aoCancelar}>
      <form onSubmit={baixar} className="formulario">
        <label>
          <span>Link</span>
          <input
            ref={campo}
            className="campo"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://…"
            maxLength={2000}
            disabled={baixando}
          />
        </label>
        <label>
          <span>Nome do arquivo</span>
          <input
            className="campo"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Taverna cheia"
            maxLength={100}
            disabled={baixando}
          />
        </label>
        <label>
          <span>Pasta</span>
          <select className="campo" value={pasta} onChange={(e) => setPasta(e.target.value)} disabled={baixando}>
            {pastas.map((p) => (
              <option key={p.caminho} value={p.caminho}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </label>
        <p className="dica apagado">
          Use com áudio seu ou de licença livre. Só o áudio, até 300 MB e 10 minutos de download. Usa o yt-dlp
          instalado no seu computador e a internet.
        </p>
        {baixando && <p>Baixando…</p>}
        {erro && <p className="aviso-erro">{erro}</p>}
        <div className="modal-acoes">
          <button
            type="button"
            className="botao"
            onClick={() => (ocupado.current ? cancelarDownload().catch(() => {}) : aoCancelar())}
          >
            Cancelar
          </button>
          <button type="submit" className="botao botao-principal" disabled={baixando || !link.trim() || !nome.trim()}>
            Baixar e guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
