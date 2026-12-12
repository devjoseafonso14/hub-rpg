import { useEffect, useRef, useState } from "react";
import { fileInfo, readFileBytes } from "../api";
import { useBytes } from "../viewers/arquivos";
import { pdfGrandeDemais, rotulosDosItens, textoDoErroPdf } from "./moldes.js";

/** Largura máxima do desenho da página (px); a escala também não passa de 2x. */
const LARGURA_PDF = 1400;

/** Confere o tamanho do PDF antes de ler (50 MB). Erro = motivo curto. */
async function medirPdf(rpg, arquivo) {
  const [info] = await fileInfo(rpg, [arquivo]);
  const motivo = pdfGrandeDemais(info);
  if (motivo) throw new Error(motivo);
}

/** Quantas páginas o PDF tem (pro "Página" do editor): mede, lê, abre, conta e solta. */
export async function contarPaginas(rpg, arquivo) {
  await medirPdf(rpg, arquivo);
  const buffer = await readFileBytes(rpg, arquivo);
  const { pdfjs, OPCOES_PDF } = await import("../viewers/pdfjs.js"); // só carrega o pdf.js quando precisa
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(buffer), ...OPCOES_PDF });
  try {
    return (await tarefa.promise).numPages;
  } catch (e) {
    throw new Error(textoDoErroPdf(e));
  } finally {
    tarefa.destroy(); // no pdf.js 5 quem solta o worker é a tarefa
  }
}

/**
 * Uma página de PDF como fundo de folha (fase C). Mede o arquivo antes de ler; só então lê e desenha
 * a página uma vez num canvas (até 1400 px), sem redesenhar no resize (as caixas são em %).
 * `aoRazao("l / a")` dá a proporção; `aoFalha(motivo)` faz a faixa cair nos cartões.
 */
export default function PaginaPdf({ rpg, folha, aoRazao, aoFalha, aoTexto }) {
  const [medido, setMedido] = useState(false);
  useEffect(() => {
    let vivo = true;
    medirPdf(rpg, folha.arquivo).then(
      () => vivo && setMedido(true),
      (e) => vivo && aoFalha(String(e?.message ?? e)),
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rpg, folha.arquivo]);
  if (!medido) return <p className="apagado">carregando…</p>;
  return <DesenhoPdf rpg={rpg} folha={folha} aoRazao={aoRazao} aoFalha={aoFalha} aoTexto={aoTexto} />;
}

function DesenhoPdf({ rpg, folha, aoRazao, aoFalha, aoTexto }) {
  const { bytes, erro } = useBytes(rpg, folha.arquivo);
  const canvas = useRef(null);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    if (erro) aoFalha(String(erro));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro]);

  useEffect(() => {
    const c = canvas.current;
    if (!bytes || !c) return;
    let vivo = true;
    let tarefa = null;
    let desenho = null;
    setPronto(false);
    (async () => {
      try {
        const { pdfjs, OPCOES_PDF } = await import("../viewers/pdfjs.js");
        if (!vivo) return;
        // cópia: o worker fica com o buffer, e o efeito pode rodar de novo com os mesmos bytes
        tarefa = pdfjs.getDocument({ data: bytes.slice(), ...OPCOES_PDF });
        const doc = await tarefa.promise;
        if (!vivo) return;
        if (folha.pagina > doc.numPages) throw new Error(`o PDF tem ${doc.numPages} página(s), não ${folha.pagina}`);
        const pagina = await doc.getPage(folha.pagina);
        if (!vivo) return;
        const base = pagina.getViewport({ scale: 1 });
        const viewport = pagina.getViewport({ scale: Math.min(LARGURA_PDF / base.width, 2) });
        c.width = Math.floor(viewport.width);
        c.height = Math.floor(viewport.height);
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; // PDF sem fundo vira transparente
        ctx.fillRect(0, 0, c.width, c.height);
        desenho = pagina.render({ canvas: c, canvasContext: ctx, viewport });
        await desenho.promise;
        if (!vivo) return;
        aoRazao(`${base.width} / ${base.height}`);
        setPronto(true);
        // fase E2: o texto da página (só no editor do molde, que passa aoTexto); falhar aqui não é erro
        if (aoTexto) {
          try {
            const conteudo = await pagina.getTextContent();
            if (vivo) aoTexto(rotulosDosItens(conteudo.items, (m) => pdfjs.Util.transform(viewport.transform, m), viewport.width, viewport.height));
          } catch {
            if (vivo) aoTexto([]);
          }
        }
      } catch (e) {
        if (vivo && e?.name !== "RenderingCancelledException") aoFalha(textoDoErroPdf(e));
      } finally {
        // desenhado (ou falhou): o documento sai da memória; o canvas fica
        if (vivo) {
          tarefa?.destroy();
          tarefa = null;
        }
      }
    })();
    return () => {
      vivo = false;
      desenho?.cancel();
      tarefa?.destroy();
      c.width = 0; // solta a memória do desenho
      c.height = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, folha.pagina]);

  return (
    <>
      {!pronto && <p className="apagado">carregando…</p>}
      <canvas ref={canvas} className="molde-pdf" hidden={!pronto} />
    </>
  );
}

