import { useEffect, useRef, useState } from "react";
import BarraBusca from "../busca/BarraBusca";
import { useDestaqueNoElemento, useDestaques } from "../busca/destaque";
import { useBytes } from "./arquivos";
import { ErroArquivo } from "./MarkdownViewer";

/**
 * Leitor de .docx (só leitura): desenha o documento quase como no Word (fontes, tabelas,
 * imagens, cores), usando o docx-preview. O arquivo não é alterado; quem quiser editar
 * usa o Word. A biblioteca só carrega quando o primeiro .docx abre (registry.js).
 */
export default function DocxViewer({ rpg, caminho, painel }) {
  const { bytes, erro } = useBytes(rpg, caminho);
  const corpo = useRef(null);
  const [estado, setEstado] = useState({ desenhando: true });
  const [desenhos, setDesenhos] = useState(0);

  // destaque pedido pela busca
  const destaque = useDestaques((s) => s.porPainel[painel]);
  const limparDestaque = useDestaques((s) => s.limpar);
  const termo = !estado.desenhando && destaque ? destaque.termo : null;
  const achados = useDestaqueNoElemento(painel ?? caminho, corpo, termo, `${destaque?.vez}:${desenhos}`);

  useEffect(() => {
    if (!bytes || !corpo.current) return;
    let vivo = true;
    const alvo = corpo.current;
    setEstado({ desenhando: true });
    import("docx-preview")
      .then(({ renderAsync }) =>
        renderAsync(bytes, alvo, alvo, {
          className: "docx",
          inWrapper: true,
          breakPages: true,
          ignoreLastRenderedPageBreak: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          renderComments: false,
          renderChanges: false,
          renderAltChunks: false, // trecho de HTML embutido: não roda nada de fora do Word
          useBase64URL: false,
        }),
      )
      .then(() => {
        if (!vivo) return;
        setEstado({});
        setDesenhos((n) => n + 1);
      })
      .catch((e) => vivo && setEstado({ erro: e?.message ?? String(e) }));
    return () => {
      vivo = false;
      alvo.replaceChildren(); // apaga o documento desenhado
    };
  }, [bytes]);

  if (erro) return <ErroArquivo erro={erro} caminho={caminho} />;

  return (
    <div className="docx-viewer">
      {termo && (
        <BarraBusca
          termo={termo}
          posicao={achados.total ? `${achados.atual + 1} de ${achados.total}` : "não encontrado na página"}
          podeNavegar={achados.total > 1}
          aoAnterior={() => achados.ir(-1)}
          aoProximo={() => achados.ir(1)}
          aoFechar={() => limparDestaque(painel)}
        />
      )}
      {estado.erro && <ErroArquivo erro={`não é um .docx válido (${estado.erro})`} caminho={caminho} />}
      {estado.desenhando && !estado.erro && <p className="viewer-aviso">Abrindo o documento…</p>}
      {/* links do Word não saem do app: o HUB nunca navega pra fora */}
      <div
        className="docx-corpo"
        ref={corpo}
        hidden={!!estado.erro}
        onClickCapture={(e) => {
          const link = e.target.closest?.("a");
          if (!link) return;
          const href = link.getAttribute("href") ?? "";
          e.preventDefault();
          // link interno do documento (#marcador): rola até ele
          if (href.startsWith("#")) {
            corpo.current?.querySelector(`[id="${CSS.escape(href.slice(1))}"]`)?.scrollIntoView({ block: "start" });
          }
        }}
      />
    </div>
  );
}
