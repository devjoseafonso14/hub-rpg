// Desenhos do guia e das telas vazias: painéis em miniatura.
const PARTES = {
  arrastar: (
    <>
      <rect x="4" y="4" width="34" height="68" rx="4" />
      <path d="M10 14h20M10 22h16M10 46h20M10 54h14" />
      <rect x="44" y="4" width="72" height="68" rx="4" />
      <g className="aceso">
        <rect x="8" y="29" width="26" height="10" rx="3" />
        <path className="seta-desenho" d="M38 34h36M67 27l7 7-7 7" />
      </g>
    </>
  ),
  dividir: (
    <>
      <rect x="4" y="4" width="112" height="68" rx="4" />
      <path d="M12 16h34M12 24h40M12 32h28" />
      <g className="aceso">
        <rect x="62" y="8" width="50" height="60" rx="4" strokeDasharray="4 3" />
        <path className="seta-desenho" d="M87 30v16M79 38h16" />
      </g>
    </>
  ),
  tamanho: (
    <>
      <rect x="4" y="4" width="46" height="68" rx="4" />
      <rect x="70" y="4" width="46" height="68" rx="4" />
      <path className="aceso seta-desenho" d="M60 10v56M56 38H42M48 32l-6 6 6 6M64 38h14M72 32l6 6-6 6" />
    </>
  ),
  som: (
    <>
      <rect x="4" y="4" width="54" height="68" rx="4" />
      <path d="M12 18h38M12 38h38M12 58h38" />
      <g className="aceso">
        <path d="M26 14v8M40 34v8M20 54v8" strokeWidth="4" />
        <path className="seta-desenho" d="M62 38h14M71 32l6 6-6 6" />
      </g>
      <rect x="80" y="20" width="36" height="28" rx="3" />
      <path d="M90 56h16" />
    </>
  ),
};

export default function Desenho({ nome }) {
  return (
    <svg className="desenho" viewBox="0 0 120 76" aria-hidden="true">
      {PARTES[nome]}
    </svg>
  );
}
