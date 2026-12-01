import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import { useBytes } from "./arquivos";
import { ErroArquivo } from "./MarkdownViewer";

// O worker do pdf.js vai junto no app (nada da internet).
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

// Fontes padrão, mapas de caracteres e decodificadores: servidos em /pdfjs/ (ver vite.config.js).
const OPCOES = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
  iccUrl: "/pdfjs/iccs/",
  isEvalSupported: false,
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;

/**
 * Viewer de PDF: páginas em coluna, na largura do painel, com zoom.
 * Só desenha as páginas perto da tela (livros grandes continuam leves).
 */
export default function PdfViewer({ rpg, caminho }) {
  const { bytes, erro } = useBytes(rpg, caminho);
  const rolagem = useRef(null);
  const [largura, setLargura] = useState(600);
  const [zoom, setZoom] = useState(1);
  const [paginas, setPaginas] = useState(0);
  const [proporcao, setProporcao] = useState(1.414); // altura/largura da 1ª página
  const [erroPdf, setErroPdf] = useState(null);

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
              />
            ))}
          </Document>
        )}
      </div>
    </div>
  );
}

/** Desenha a página só quando ela chega perto da área visível. */
function PaginaPreguicosa({ numero, largura, altura, raiz }) {
  const ref = useRef(null);
  const [visivel, setVisivel] = useState(false);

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
          loading={null}
        />
      )}
    </div>
  );
}
