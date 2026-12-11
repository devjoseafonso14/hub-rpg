import { useEffect, useMemo, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { Perguntar } from "../components/Dialogo";
import { comoNumero, numerosDoCabecalho } from "./numeros.js";
import { definir, manter, mexer, mudarNotas, porCondicao, tirarCondicao, usarDaFicha, valorDe } from "./estado.js";
import { carregarEstado, chaveDe, descarregarEstados, mudarEstado, resetarEstado, useEstados } from "./useEstados.js";

export const formatar = (n) => String(n).replace(".", ",");

/**
 * Faixa "Controlar" em cima de uma ficha .md (etapa 10): os números do cabeçalho com −/+,
 * condições e anotações. O que muda vai pro estado da ficha (`.hub/estado/`); o .md não muda.
 */
export default function PainelFicha({ rpg, ficha, cabecalho, ordem, aoFechar }) {
  const { lista, cortados } = useMemo(() => numerosDoCabecalho(cabecalho, ordem), [cabecalho, ordem]);
  const f = useEstados((s) => s.fichas[chaveDe(rpg, ficha)]);
  const [resetando, setResetando] = useState(false);
  const [condicao, setCondicao] = useState("");

  useEffect(() => {
    carregarEstado(rpg, ficha);
    return () => void descarregarEstados(rpg, ficha);
  }, [rpg, ficha]);

  if (!f) return null;
  const mudar = (fn) => mudarEstado(rpg, ficha, fn);
  const travado = f.situacao !== "ok";
  const situacao =
    f.situacao === "carregando"
      ? "carregando…"
      : f.situacao === "so-leitura"
        ? "só leitura"
        : f.gravacao === "erro"
          ? "não salvou"
          : f.gravacao === "salvo"
            ? "salvo"
            : null;

  function addCondicao(e) {
    e.preventDefault();
    mudar((d) => porCondicao(d, condicao));
    setCondicao("");
  }

  return (
    <section className="ficha-faixa" aria-label="Controlar a ficha">
      <div className="ficha-topo">
        <span className="secao">Em jogo</span>
        {situacao && (
          <span
            className={f.gravacao === "erro" || travado ? "ficha-situacao ficha-situacao-erro" : "ficha-situacao"}
            role="status"
            title={f.gravacao === "erro" ? f.erroGravar : "O arquivo da ficha não muda; o que muda em jogo fica guardado à parte"}
          >
            {situacao}
          </span>
        )}
        <button className="botao botao-pequeno" onClick={() => setResetando(true)} disabled={f.situacao === "carregando"}>
          Resetar
        </button>
        <BotaoIcone icone="fechar" rotulo="Fechar a faixa" onClick={aoFechar} />
      </div>

      {f.situacao === "so-leitura" && (
        <p className="aviso-erro">
          O que estava guardado desta ficha não pôde ser lido ({f.erro}). Nada vai ser gravado até você usar "Resetar".
        </p>
      )}
      {cortados && <p className="apagado">A ficha tem números demais: aparecem só os 50 primeiros.</p>}

      <div className="ficha-numeros">
        {lista.map(({ nome, valor }) => {
          const v = valorDe(f.dados, nome, valor);
          return (
            <div key={nome} className="ficha-numero">
              <span className="ficha-nome" title={nome}>
                {nome}
              </span>
              <BotaoIcone icone="menos" rotulo={`Menos 1 em ${nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, nome, valor, -1))} />
              <CampoNumero
                valor={v.atual}
                nome={nome}
                desabilitado={travado}
                aoMudar={(n) => mudar((d) => definir(d, nome, valor, n))}
              />
              <BotaoIcone icone="mais" rotulo={`Mais 1 em ${nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, nome, valor, 1))} />
              <span className="apagado ficha-original" title="O valor escrito na ficha">
                / {formatar(valor)}
              </span>
              {v.mudou && (
                <span className="ficha-mudou">
                  a ficha mudou: era {formatar(v.base)}, agora {formatar(valor)}
                  <button className="botao botao-pequeno" disabled={travado} onClick={() => mudar((d) => usarDaFicha(d, nome, valor))}>
                    Usar o da ficha
                  </button>
                  <button className="botao botao-pequeno" disabled={travado} onClick={() => mudar((d) => manter(d, nome, valor))}>
                    Manter
                  </button>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="ficha-condicoes">
        {f.dados.condicoes.map((c, i) => (
          <span key={`${c}-${i}`} className="ficha-condicao">
            {c}
            <BotaoIcone icone="fechar" rotulo={`Tirar ${c}`} disabled={travado} onClick={() => mudar((d) => tirarCondicao(d, i))} />
          </span>
        ))}
        <form onSubmit={addCondicao}>
          <input
            className="campo campo-pequeno"
            placeholder="+ condição"
            aria-label="Nova condição"
            value={condicao}
            maxLength={60}
            disabled={travado}
            onChange={(e) => setCondicao(e.target.value)}
          />
        </form>
      </div>

      <textarea
        className="campo ficha-notas"
        rows={2}
        placeholder="Anotações"
        aria-label="Anotações"
        maxLength={4000}
        disabled={travado}
        value={f.dados.notas}
        onChange={(e) => mudar((d) => mudarNotas(d, e.target.value))}
      />

      {resetando && (
        <Perguntar
          titulo="Resetar a ficha?"
          texto="Os números voltam aos da ficha e as condições e anotações são apagadas. O arquivo da ficha não muda."
          opcoes={[{ rotulo: "Resetar", perigo: true, acao: () => (setResetando(false), resetarEstado(rpg, ficha)) }]}
          aoCancelar={() => setResetando(false)}
        />
      )}
    </section>
  );
}

/** Número digitável: vale ao sair do campo ou no Enter; texto que não é número volta ao anterior. */
export function CampoNumero({ valor, nome, desabilitado, aoMudar }) {
  const [texto, setTexto] = useState(null); // null = mostrando o valor
  const confirmar = () => {
    if (texto !== null) {
      const n = comoNumero(texto.replace(",", "."));
      if (n !== null && n !== valor) aoMudar(n);
    }
    setTexto(null);
  };
  return (
    <input
      className="campo ficha-valor"
      inputMode="decimal"
      aria-label={nome}
      disabled={desabilitado}
      value={texto ?? formatar(valor)}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={(e) => {
        if (e.currentTarget.dataset.cancelar) {
          delete e.currentTarget.dataset.cancelar;
          setTexto(null);
        } else confirmar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.dataset.cancelar = "1";
          e.currentTarget.blur();
        }
      }}
    />
  );
}
