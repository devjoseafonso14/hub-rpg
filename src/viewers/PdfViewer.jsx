import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Document, Page } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import BarraBusca from "../busca/BarraBusca";
import { acharNoElemento, desmarcar, marcar, rolarAte, useDestaques } from "../busca/destaque";
import { useBytes } from "./arquivos";
import { ErroArquivo } from "./MarkdownViewer";
import { OPCOES_PDF as OPCOES } from "./pdfjs";

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;

/**
 * Viewer de PDF: páginas em coluna, na largura do painel, com zoom.
 * Só desenha as páginas perto da tela (livros grandes continuam leves).
 */
export default function PdfViewer({ rpg, caminho, painel }) {
  const { bytes, erro } = useBytes(rpg, caminho);
  const rolagem = useRef(null);
  const [largura, setLargura] = useState(600);
  const [zoom, setZoom] = useState(1);
  const [paginas, setPaginas] = useState(0);
  const [proporcao, setProporcao] = useState(1.414); // altura/largura da 1ª página
  const [erroPdf, setErroPdf] = useState(null);

  // destaque pedido pela busca: vai pra página e marca o termo; ▲▼ andam entre as páginas com ele
  const destaque = useDestaques((s) => s.porPainel[painel]);
  const limparDestaque = useDestaques((s) => s.limpar);
  const [alvo, setAlvo] = useState(null);
  const elementos = useRef(new Map()); // número da página → div
  const termo = destaque?.termo ?? null;
  const paginasComTermo = destaque?.paginas ?? [];
  useEffect(() => setAlvo(destaque?.pagina ?? null), [destaque?.vez]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (alvo && paginas) elementos.current.get(alvo)?.scrollIntoView({ block: "start" });
  }, [alvo, paginas, destaque?.vez]);
  const posAlvo = paginasComTermo.indexOf(alvo);
  const irPagina = (passo) => {
    if (!paginasComTermo.length) return;
    const i = (Math.max(0, posAlvo) + passo + paginasComTermo.length) % paginasComTermo.length;
    setAlvo(paginasComTermo[i]);
  };

  // o pdf.js "consome" o buffer que recebe: passa uma cópia, e só muda quando os bytes mudam
  const arquivo = useMemo(() => (bytes ? { data: bytes.slice() } : null), [bytes]);

  // largura do painel → largura das páginas
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const observador = new ResizeObserver(([entrada]) => {
      setLargura(Math.max(200, Math.floor(entrada.contentRect.width) - 32));
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);

  if (erro) return <ErroArquivo erro={erro} caminho={caminho} />;

  const larguraPagina = Math.round(largura * zoom);
  const mudarZoom = (fator) =>
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * fator * 100) / 100)));

  return (
    <div className="pdf">
      <div className="pdf-barra">
        <span className="apagado">{paginas ? `${paginas} página${paginas > 1 ? "s" : ""}` : ""}</span>
        <div className="pdf-zoom">
          <button className="botao botao-pequeno" onClick={() => mudarZoom(1 / 1.2)} aria-label="Diminuir">
            −
          </button>
          <button className="botao botao-pequeno" onClick={() => setZoom(1)} title="Caber na largura">
            {Math.round(zoom * 100)}%
          </button>
          <button className="botao botao-pequeno" onClick={() => mudarZoom(1.2)} aria-label="Aumentar">
            +
          </button>
        </div>
      </div>
      {termo && (
        <BarraBusca
          termo={termo}
          posicao={
            alvo
              ? `página ${alvo}${paginasComTermo.length > 1 ? ` (${posAlvo + 1} de ${paginasComTermo.length} páginas)` : ""}`
              : null
          }
          podeNavegar={paginasComTermo.length > 1}
          aoAnterior={() => irPagina(-1)}
          aoProximo={() => irPagina(1)}
          aoFechar={() => limparDestaque(painel)}
        />
      )}
      <div className="pdf-paginas" ref={rolagem}>
        {erroPdf ? (
          <ErroArquivo erro={`não é um PDF válido (${erroPdf})`} caminho={caminho} />
        ) : !arquivo ? (
          <p className="viewer-aviso">Carregando…</p>
        ) : (
          <Document
            // sem Suspense: com ele, o carregamento "suspende" o painel, o viewer remonta,
            // relê o arquivo e entra em loop. Usa as mensagens próprias (loading/onLoadError).
            suspense={false}
            file={arquivo}
            options={OPCOES}
            loading={<p className="viewer-aviso">Abrindo o PDF…</p>}
            onLoadSuccess={async (pdf) => {
              setErroPdf(null);
              setPaginas(pdf.numPages);
              const primeira = await pdf.getPage(1);
              const vp = primeira.getViewport({ scale: 1 });
              setProporcao(vp.height / vp.width);
            }}
            onLoadError={(e) => setErroPdf(e?.message ?? String(e))}
          >
            {Array.from({ length: paginas }, (_, i) => (
              <PaginaPreguicosa
                key={i}
                numero={i + 1}
                largura={larguraPagina}
                altura={Math.round(larguraPagina * proporcao)}
                raiz={rolagem}
                elementos={elementos}
                dono={`${painel ?? caminho}#${i + 1}`}
                termo={termo}
                eAlvo={alvo === i + 1}
                vez={destaque?.vez}
              />
            ))}
          </Document>
        )}
      </div>
    </div>
  );
}

/** Desenha a página só quando ela chega perto da área visível. */
function PaginaPreguicosa({ numero, largura, altura, raiz, elementos, dono, termo, eAlvo, vez }) {
  const ref = useRef(null);
  const [visivel, setVisivel] = useState(false);
  const [textoPronto, setTextoPronto] = useState(0); // sobe a cada vez que a camada de texto é desenhada
  // função fixa: o react-pdf redesenha a camada de texto se a função mudar (viraria um laço)
  const aoDesenharTexto = useCallback(() => setTextoPronto((n) => n + 1), []);

  useEffect(() => {
    const mapa = elementos.current;
    mapa.set(numero, ref.current);
    return () => mapa.delete(numero);
  }, [numero, elementos]);

  // marca o termo na camada de texto desta página (e rola até ele, se é a página procurada)
  useEffect(() => {
    if (!termo || !visivel || !textoPronto) {
      desmarcar(dono);
      return;
    }
    const camada = ref.current?.querySelector(".react-pdf__Page__textContent");
    const trechos = acharNoElemento(camada, termo);
    marcar(dono, trechos, eAlvo ? trechos[0] ?? null : null);
    if (eAlvo && trechos[0]) rolarAte(trechos[0]);
  }, [termo, visivel, textoPronto, eAlvo, vez, dono]);
  useEffect(() => () => desmarcar(dono), [dono]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observador = new IntersectionObserver(
      ([entrada]) => setVisivel(entrada.isIntersecting),
      { root: raiz.current, rootMargin: "1200px 0px" },
    );
    observador.observe(el);
    return () => observador.disconnect();
  }, [raiz]);

  return (
    <div ref={ref} className="pdf-pagina" style={{ width: largura, minHeight: altura }}>
      {visivel && (
        <Page
          pageNumber={numero}
          width={largura}
          renderAnnotationLayer={false}
          renderTextLayer
          onRenderTextLayerSuccess={aoDesenharTexto}
          loading={null}
        />
      )}
    </div>
  );
}
