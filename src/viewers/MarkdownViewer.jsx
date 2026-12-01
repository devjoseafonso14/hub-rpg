import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { readFile } from "../api";
import { useVersaoArquivo } from "../mudancas";
import { EXTENSOES_IMAGEM, useUrlArquivo } from "./arquivos";
import { extensao, nomeBase, resolverLink } from "./caminhos";

/**
 * Viewer de markdown (com tabelas, via remark-gfm). Relê sozinho quando o arquivo muda.
 * Links pra outros arquivos do RPG abrem num painel novo; links externos não navegam
 * (o HUB não usa a internet e a janela nunca sai do app).
 * Imagens com caminho relativo (`![mapa](../midia/mapa.png)`) vêm do próprio RPG.
 */
export default function MarkdownViewer({ rpg, caminho, abrir }) {
  const versao = useVersaoArquivo(rpg, caminho);
  const [estado, setEstado] = useState({ carregando: true });

  useEffect(() => {
    let vivo = true;
    readFile(rpg, caminho)
      .then((a) => vivo && setEstado({ conteudo: a.conteudo }))
      .catch((e) => vivo && setEstado({ erro: String(e) }));
    return () => {
      vivo = false;
    };
  }, [rpg, caminho, versao]);

  if (estado.erro) return <ErroArquivo erro={estado.erro} caminho={caminho} />;
  if (estado.carregando) return <p className="viewer-aviso">Carregando…</p>;

  const componentes = {
    a({ href, children }) {
      const alvo = resolverLink(caminho, href);
      if (!alvo) {
        return (
          <span className="link-externo" title={href}>
            {children}
          </span>
        );
      }
      return (
        <a
          href="#"
          title={alvo}
          onClick={(e) => {
            e.preventDefault();
            abrir?.({ caminho: alvo, nome: nomeBase(alvo), extensao: extensao(alvo) });
          }}
        >
          {children}
        </a>
      );
    },
    img({ src, alt }) {
      return <ImagemMarkdown rpg={rpg} atual={caminho} src={src} alt={alt} />;
    },
  };

  return (
    <article className="markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={componentes}>
        {estado.conteudo}
      </ReactMarkdown>
    </article>
  );
}

/** Imagem dentro do markdown: só do próprio RPG (nada da internet). */
function ImagemMarkdown({ rpg, atual, src, alt }) {
  const alvo = resolverLink(atual, src);
  const ext = alvo ? extensao(alvo) : "";
  const valida = alvo && EXTENSOES_IMAGEM.includes(ext);
  const { url, erro } = useUrlArquivo(rpg, valida ? alvo : null, ext);

  if (!valida || erro) {
    return (
      <span className="imagem-pendente" title={erro ?? src}>
        [imagem{alt ? `: ${alt}` : ""}{erro ? " não encontrada" : ""}]
      </span>
    );
  }
  if (!url) return <span className="imagem-pendente">[carregando imagem…]</span>;
  return <img className="markdown-imagem" src={url} alt={alt ?? ""} />;
}

export function ErroArquivo({ erro, caminho }) {
  const sumiu = erro.startsWith("não encontrado");
  return (
    <div className="viewer-aviso">
      <p className="viewer-aviso-titulo">
        {sumiu ? "Arquivo não encontrado" : "Não deu pra abrir este arquivo"}
      </p>
      <p>
        <code>{caminho}</code>
      </p>
      {sumiu ? (
        <p className="apagado">Ele foi movido, renomeado ou apagado. Feche este painel ou arraste outro.</p>
      ) : (
        <p className="apagado">{erro}</p>
      )}
    </div>
  );
}
