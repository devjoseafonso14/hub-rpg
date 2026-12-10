import { Suspense, lazy, useEffect, useRef, useState } from "react";
import BarraBusca from "../busca/BarraBusca";
import BotaoIcone from "../components/BotaoIcone";
import { useDestaqueNoElemento, useDestaques } from "../busca/destaque";
import { useRascunho } from "../rascunhos";
import { useBytes } from "./arquivos";
import { ErroArquivo } from "./MarkdownViewer";

/**
 * Leitor de .docx: desenha o documento quase como no Word (fontes, tabelas,
 * imagens, cores), usando o docx-preview. "Editar" troca pro editor (EditorDocx).
 * A biblioteca só carrega quando o primeiro .docx abre (registry.js).
 */
const EditorDocx = lazy(() => import("./EditorDocx"));

export default function DocxViewer(props) {
  const { rpg, caminho } = props;
  const { bytes, erro } = useBytes(rpg, caminho);
  const rascunho = useRascunho(rpg, caminho);
  // reabrir um arquivo que tem rascunho já volta editando
  const [editando, setEditando] = useState(() => !!rascunho);
  const [previa, setPrevia] = useState(null);

  // "Ver" com edição não salva mostra como o documento vai ficar
  useEffect(() => {
    if (editando || !rascunho) return setPrevia(null);
    let vivo = true;
    import("../docx/modelo")
      .then((m) => m.gerarDocx(rascunho.base, rascunho.texto))
      .then((r) => vivo && setPrevia(r.bytes))
      .catch((e) => console.warn("[docx] sem prévia do rascunho", e));
    return () => {
      vivo = false;
    };
  }, [editando, rascunho]);

  if (erro && !rascunho) return <ErroArquivo erro={erro} caminho={caminho} />;
  if (editando && bytes) {
    return (
      <div className="md">
        <Suspense fallback={<p className="viewer-aviso">Abrindo o editor…</p>}>
          <EditorDocx key={caminho} rpg={rpg} caminho={caminho} bytes={bytes} aoVer={() => setEditando(false)} />
        </Suspense>
      </div>
    );
  }
  return (
    <div className="md">
      <div className="md-barra">
        <span className="md-barra-estado">
          {rascunho && (
            <span className="etiqueta" title="Este texto ainda não foi salvo no arquivo">
              rascunho não salvo
            </span>
          )}
        </span>
        <BotaoIcone icone="editar" rotulo="Editar" onClick={() => setEditando(true)} disabled={!bytes} />
      </div>
      <Leitor {...props} bytes={previa ?? bytes} />
    </div>
  );
}

function Leitor({ caminho, painel, bytes }) {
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
