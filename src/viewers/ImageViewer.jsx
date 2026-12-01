import { useState } from "react";
import { useUrlArquivo } from "./arquivos";
import { ErroArquivo } from "./MarkdownViewer";
import { extensao, nomeBase } from "./caminhos";

/** Viewer de imagem: cabe no painel; clicar alterna pro tamanho real (com rolagem). */
export default function ImageViewer({ rpg, caminho }) {
  const { url, erro, carregando } = useUrlArquivo(rpg, caminho, extensao(caminho));
  const [real, setReal] = useState(false);

  if (erro) return <ErroArquivo erro={erro} caminho={caminho} />;
  if (carregando || !url) return <p className="viewer-aviso">Carregando…</p>;

  return (
    <div
      className={real ? "imagem imagem-real" : "imagem"}
      onClick={() => setReal((r) => !r)}
      title={real ? "Clique pra caber no painel" : "Clique pra ver no tamanho real"}
    >
      <img src={url} alt={nomeBase(caminho)} draggable={false} />
    </div>
  );
}
