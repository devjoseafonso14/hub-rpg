/** Barra no topo do painel aberto pela busca: termo, "2 de 5", anterior/próximo e fechar. */
export default function BarraBusca({ termo, posicao, aoAnterior, aoProximo, aoFechar, podeNavegar = true }) {
  return (
    <div className="busca-barra" role="search">
      <span className="busca-barra-termo" title={termo}>
        Busca: <strong>{termo}</strong>
      </span>
      {posicao && <span className="apagado">{posicao}</span>}
      <button onClick={aoAnterior} disabled={!podeNavegar} aria-label="Anterior" title="Anterior">
        ▲
      </button>
      <button onClick={aoProximo} disabled={!podeNavegar} aria-label="Próximo" title="Próximo">
        ▼
      </button>
      <button onClick={aoFechar} aria-label="Tirar o destaque" title="Tirar o destaque">
        ×
      </button>
    </div>
  );
}
