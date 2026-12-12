import { useEffect, useRef, useState } from "react";
import { fileInfo, readFileBytes } from "../api";
import { useVersaoArquivo } from "../mudancas";
import { pdfGrandeDemais, rotulosDosItens, textoDoErroPdf } from "./moldes.js";
import { CANCELADO, criarAbridor, criarFila, pertoDaTela } from "./pdfAberto.js";

/** Largura máxima do desenho da página (px); a escala também não passa de 2x. */
const LARGURA_PDF = 1400;

/**
 * Um documento do pdf.js por arquivo (PDF inteiro no molde): mede (50 MB) antes de ler, lê os bytes
 * uma vez e abre. As folhas do mesmo PDF dividem o documento; o último a soltar fecha. Os bytes não
 * ficam no React (o worker fica com eles).
 */
const pdfs = criarAbridor(async (rpg, arquivo) => {
  const [info] = await fileInfo(rpg, [arquivo]);
  const motivo = pdfGrandeDemais(info);
  if (motivo) throw new Error(motivo);
  const buffer = await readFileBytes(rpg, arquivo);
  const { pdfjs, OPCOES_PDF } = await import("../viewers/pdfjs.js"); // só carrega o pdf.js quando precisa
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(buffer), ...OPCOES_PDF });
  let pdf;
  try {
    pdf = await tarefa.promise;
  } catch (e) {
    tarefa.destroy(); // no pdf.js 5 quem solta o worker é a tarefa
    throw new Error(textoDoErroPdf(e));
  }
  const fila = criarFila(); // uma página desenhada por vez
  const doc = {
    paginas: pdf.numPages,
    /** "l / a" da página, sem desenhar (pra reservar o lugar certo antes de chegar nela). */
    async razao(n) {
      const pagina = await pdf.getPage(n);
      const base = pagina.getViewport({ scale: 1 });
      pagina.cleanup();
      return `${base.width} / ${base.height}`;
    },
    /** Desenha a página `n` no canvas (na vez dela). → { promessa (rótulos ou null), cancelar }. */
    desenhar(n, canvas, querTexto) {
      let desenho = null;
      const vez = fila.vez(async (cancelado) => {
        const pagina = await pdf.getPage(n);
        try {
          if (cancelado()) throw new Error(CANCELADO);
          const base = pagina.getViewport({ scale: 1 });
          const viewport = pagina.getViewport({ scale: Math.min(LARGURA_PDF / base.width, 2) });
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          const ctx = canvas.getContext("2d");
          ctx.fillStyle = "#fff"; // PDF sem fundo vira transparente
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          desenho = pagina.render({ canvas, canvasContext: ctx, viewport });
          await desenho.promise;
          if (cancelado()) throw new Error(CANCELADO);
          // fase E2: o texto da página (só no editor do molde); falhar aqui não é erro
          if (!querTexto) return null;
          try {
            const conteudo = await pagina.getTextContent();
            return rotulosDosItens(conteudo.items, (m) => pdfjs.Util.transform(viewport.transform, m), viewport.width, viewport.height);
          } catch {
            return [];
          }
        } finally {
          pagina.cleanup();
        }
      });
      return {
        promessa: vez.promessa,
        cancelar() {
          vez.cancelar();
          desenho?.cancel();
        },
      };
    },
  };
  return { doc, fechar: () => tarefa.destroy() };
});

/** Quantas páginas o PDF tem (pro "Página" do editor). Usa o documento já aberto, se houver. */
export async function contarPaginas(rpg, arquivo, versao) {
  const uso = pdfs.usar(rpg, arquivo, versao);
  try {
    return (await uso.promessa).paginas;
  } finally {
    uso.soltar();
  }
}

/** O ancestral que rola (pra medir "perto da tela" dentro dele), ou null. */
function painelQueRola(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if (o === "auto" || o === "scroll") return p;
  }
  return null;
}

const foiCancelado = (e) => e?.name === "RenderingCancelledException" || e?.message === CANCELADO;

/**
 * Uma página de PDF como fundo de folha (fase C; PDF inteiro). Abre o documento dividido, dá a
 * proporção logo (o lugar da página fica certo antes de desenhar) e só desenha quando a folha chega
 * perto da tela (uma tela de folga); passou de duas telas, cancela e solta o desenho. Escondida, não
 * trabalha. `aoRazao("l / a")` dá a proporção; `aoFalha(motivo)` faz a faixa cair nos cartões.
 */
export default function PaginaPdf({ rpg, folha, aoRazao, aoFalha, aoTexto }) {
  const versao = useVersaoArquivo(rpg, folha.arquivo);
  const canvas = useRef(null);
  const [doc, setDoc] = useState(null);
  const [razaoPronta, setRazaoPronta] = useState(false);
  const [perto, setPerto] = useState(false);
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    let vivo = true;
    setDoc(null);
    const uso = pdfs.usar(rpg, folha.arquivo, versao);
    uso.promessa.then(
      (d) => vivo && setDoc(d),
      (e) => vivo && aoFalha(String(e?.message ?? e)),
    );
    return () => {
      vivo = false;
      uso.soltar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rpg, folha.arquivo, versao]);

  useEffect(() => {
    setRazaoPronta(false);
    if (!doc) return;
    if (folha.pagina > doc.paginas) {
      aoFalha(`o PDF tem ${doc.paginas} página(s), não ${folha.pagina}`);
      return;
    }
    let vivo = true;
    doc.razao(folha.pagina).then(
      (r) => {
        if (!vivo) return;
        aoRazao(r);
        setRazaoPronta(true);
      },
      (e) => vivo && aoFalha(textoDoErroPdf(e)),
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, folha.pagina]);

  // perto da tela: entra a uma tela de distância e sai a duas (sem desenhar e soltar sem parar)
  useEffect(() => {
    const el = canvas.current?.parentElement;
    if (!razaoPronta || !el) return;
    const achado = painelQueRola(el);
    const root = achado?.isConnected ? achado : null; // painel que saiu da página: mede pela janela
    const dentro = { perto: false, longe: false };
    const observadores = [
      ["perto", 100],
      ["longe", 200],
    ].map(([qual, margem]) => {
      const o = new IntersectionObserver(
        (entradas) => {
          dentro[qual] = entradas[entradas.length - 1].isIntersecting;
          setPerto((atual) => pertoDaTela(atual, dentro.perto, dentro.longe));
        },
        { root, rootMargin: root ? `${margem}% 0px` : "0px" },
      );
      o.observe(el);
      return o;
    });
    return () => observadores.forEach((o) => o.disconnect());
  }, [razaoPronta]);

  useEffect(() => {
    const c = canvas.current;
    if (!doc || !razaoPronta || !perto || !c) return;
    let vivo = true;
    const d = doc.desenhar(folha.pagina, c, !!aoTexto);
    d.promessa.then(
      (texto) => {
        if (!vivo) return;
        setPronto(true);
        if (texto) aoTexto?.(texto);
      },
      (e) => vivo && !foiCancelado(e) && aoFalha(textoDoErroPdf(e)),
    );
    return () => {
      vivo = false;
      d.cancelar();
      setPronto(false);
      c.width = 0; // solta a memória do desenho
      c.height = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, razaoPronta, perto, folha.pagina]);

  return (
    <>
      {(!razaoPronta || (perto && !pronto)) && <p className="apagado">carregando…</p>}
      <canvas ref={canvas} className="molde-pdf" hidden={!pronto} />
    </>
  );
}
