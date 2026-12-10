// Ícones do app: traços simples, desenhados aqui mesmo (nada baixado). Cor e tamanho vêm do texto.
const DESENHOS = {
  // arquivos
  pasta: "M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z",
  texto: "M6 3h8l5 5v13H6zM14 3v5h5M9 12.5h7M9 16.5h7",
  pdf: "M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14c-3.5 0-6.5.5-8.5 2zM12 6.5v14",
  imagem: "M4 5h16v14H4zM4 16l4.5-4.5 4 4 2.5-2.5 5 4.5M15.5 9.5h.01",
  musica: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  video: "M3.5 6h12v12h-12zM15.5 10.5l5-3v9l-5-3",
  arquivo: "M6 3h8l5 5v13H6zM14 3v5h5",
  // ações
  mais: "M12 5v14M5 12h14",
  menos: "M5 12h14",
  certo: "M5 12.5l4.5 4.5L19 7.5",
  subir: "M12 19V5M6 11l6-6 6 6",
  descer: "M12 5v14M6 13l6 6 6-6",
  lupa: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20",
  voltar: "M19 12H5M11 6l-6 6 6 6",
  anterior: "M14.5 6l-6 6 6 6",
  proxima: "M9.5 6l6 6-6 6",
  lateral: "M4 5h16v14H4zM9.5 5v14",
  globo: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18",
  mesa: "M6 4v9M6 17v3M12 4v3M12 11v9M18 4v11M18 19v1M3.5 15h5M9.5 9h5M15.5 17h5",
  salvar: "M5 4h11l3.5 3.5V20H5zM8.5 4v5h6V4M8.5 20v-6.5h7V20",
  lixeira: "M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5",
  editar: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19z",
  ajuda: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 16.8h.01",
  layout: "M4 5h16v14H4zM12 5v14M12 12h8",
  live: "M4 5h16v11H4zM9 20h6M12 16v4",
  tocar: "M8 5.5v13l10.5-6.5z",
  parar: "M7 7h10v10H7z",
  repetir: "M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4",
  efeitos: "M3 12h3l2.5-6 4 12 3-9 2 3h3.5",
  ajustes: "M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  config: "M10 3h4l.5 2.6 2 1.1 2.5-.9 2 3.4-2 1.7v2.2l2 1.7-2 3.4-2.5-.9-2 1.1L14 21h-4l-.5-2.6-2-1.1-2.5.9-2-3.4 2-1.7v-2.2l-2-1.7 2-3.4 2.5.9 2-1.1zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  fora: "M13 5h6v6M19 5l-9 9M17 14v5H5V7h5",
  fechar: "M6 6l12 12M18 6L6 18",
  // só pro campo `icone:` do cabeçalho de um .md
  espada: "M20 4l-1 5-9 9-4-4 9-9zM5 13l6 6M8 16l-4 4",
  escudo: "M12 3l7.5 2.5V12c0 4.5-3.3 7.5-7.5 9-4.2-1.5-7.5-4.5-7.5-9V5.5z",
  pocao: "M9.5 3h5M10.5 3v5.5L5.5 17a2.5 2.5 0 0 0 2.2 4h8.6a2.5 2.5 0 0 0 2.2-4l-5-8.5V3M7.5 14.5h9",
  caveira: "M12 3a8 8 0 0 0-5 14v3.5h10V17a8 8 0 0 0-5-14zM9 12h.01M15 12h.01M10.5 20.5V18M13.5 20.5V18",
  coroa: "M4 18.5h16M4.5 15.5L3.5 7l5 3.5L12 5l3.5 5.5 5-3.5-1 8.5z",
  mapa: "M9 5L3.5 7v13L9 18l6 2 5.5-2V5L15 7zM9 5v13M15 7v13",
  pessoa: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5c.5-4 3.5-6 7.5-6s7 2 7.5 6",
  estrela: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
};

const POR_EXTENSAO = {
  md: "texto", docx: "texto", pdf: "pdf",
  png: "imagem", jpg: "imagem", jpeg: "imagem", gif: "imagem", webp: "imagem", avif: "imagem", bmp: "imagem", svg: "imagem",
  mp3: "musica", ogg: "musica", oga: "musica", opus: "musica", wav: "musica", m4a: "musica", aac: "musica", flac: "musica",
  mp4: "video", m4v: "video", webm: "video",
};

export const iconePara = (extensao) => POR_EXTENSAO[String(extensao ?? "").toLowerCase()] ?? "arquivo";

export default function Icone({ nome, className = "" }) {
  return (
    <svg className={`icone ${className}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={DESENHOS[nome] ?? DESENHOS.arquivo} />
    </svg>
  );
}

/** Ícone de um item da árvore. O `icone:` do cabeçalho manda: um nome daqui ou um emoji. */
export function IconeItem({ icone, padrao }) {
  if (icone && !DESENHOS[icone] && /\p{Extended_Pictographic}/u.test(icone)) {
    return <span className="icone icone-emoji" aria-hidden="true">{icone}</span>;
  }
  return <Icone nome={DESENHOS[icone] ? icone : padrao} />;
}

const CONTORNO_ESCUDO = "M512 150L812 250V520C812 700 680 820 512 890 344 820 212 700 212 520V250z";

/** Escudo do app (o mesmo desenho de src-tauri/app-icon.svg). `desenho`: com o contorno à parte, pra introdução desenhar. */
export function Escudo({ desenho = false }) {
  return (
    <svg className="escudo" viewBox="190 130 644 780" aria-hidden="true">
      <g className="escudo-cheio">
        <path fill="currentColor" d={CONTORNO_ESCUDO} />
        <path fill="var(--fundo)" d="M512 215L752 295V520C752 665 650 765 512 825 374 765 272 665 272 520V295z" />
        <path fill="currentColor" d="M402 380h64v118h92V380h64v300h-64V560h-92v120h-64z" />
      </g>
      {desenho && (
        <path className="escudo-contorno" fill="none" stroke="currentColor" strokeWidth="14" strokeLinejoin="round" pathLength="1" d={CONTORNO_ESCUDO} />
      )}
    </svg>
  );
}
