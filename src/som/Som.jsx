import { useEffect, useState } from "react";
import Icone from "../components/Icone";
import { CURTO, formatarTempo, lerTempo } from "./tempo";

/** Campo de tempo ("1:23"). Vazio = começo/fim do arquivo. `agora` = onde o som está tocando. */
function CampoTempo({ rotulo, valor, dica, agora, aoMudar }) {
  const [texto, setTexto] = useState(formatarTempo(valor));
  useEffect(() => setTexto(formatarTempo(valor)), [valor]);

  function confirmar() {
    const lido = lerTempo(texto);
    if (lido === undefined) setTexto(formatarTempo(valor));
    else if (lido !== valor) aoMudar(lido);
  }
  return (
    <label className="som-tempo">
      {rotulo}
      <input
        className="campo"
        value={texto}
        placeholder={dica}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => e.key === "Enter" && confirmar()}
      />
      <button
        type="button"
        className="botao botao-pequeno"
        disabled={agora === undefined}
        onClick={() => aoMudar(Math.round(agora * 10) / 10)}
        title="Marca o momento em que o som está agora"
      >
        Aqui
      </button>
    </label>
  );
}

/** Quanto do trecho já tocou. Sem animação de propósito: ela sozinha gastava mais que tocar os sons. */
function Progresso({ som, posicao }) {
  const inicio = som.inicio ?? 0;
  const fim = som.fim > inicio ? som.fim : som.duracao;
  const parte = fim ? Math.min(1, Math.max(0, (posicao - inicio) / (fim - inicio))) : 0;
  return <span className="som-progresso" style={{ transform: `scaleX(${parte})` }} />;
}

/** Uma linha da lista: tocar/parar, loop, volume e ajustes do trecho. */
export default function Som({ som, posicao, aoTocar, aoParar, aoMudar, aoRemover }) {
  const [ajustes, setAjustes] = useState(false);
  const tocando = posicao !== undefined;
  // efeito curto sem loop toca de novo a cada clique; o resto liga e desliga
  const curto = som.duracao != null && som.duracao <= CURTO;
  const natural = som.loop && !!som.natural;
  const repete = !som.loop && som.duracao != null && som.duracao <= 10;

  return (
    <li className={tocando ? "som som-tocando" : "som"}>
      <div className="som-linha">
        <button
          className="som-tocar"
          onClick={tocando && !repete ? aoParar : aoTocar}
          aria-pressed={repete ? undefined : tocando}
          title={som.arquivo}
        >
          <span className="som-botao">
            <Icone nome={tocando && !repete ? "parar" : "tocar"} />
          </span>
          <span className="som-nome">{som.nome}</span>
          {tocando && !repete && <span className="som-posicao">{formatarTempo(Math.floor(posicao))}</span>}
        </button>
        <button
          className="som-opcao"
          aria-pressed={som.loop}
          onClick={() => aoMudar({ loop: !som.loop })}
          aria-label="Loop"
          title={som.loop ? "Loop ligado: repete até você parar" : "Loop desligado: toca uma vez"}
        >
          <Icone nome="repetir" />
        </button>
        <button
          className="som-opcao"
          aria-expanded={ajustes}
          onClick={() => setAjustes(!ajustes)}
          aria-label={`Ajustes de ${som.nome}`}
          title="Início, fim e remover"
        >
          <Icone nome="ajustes" />
        </button>
      </div>
      <label className="som-volume">
        <input
          type="range"
          min="0"
          max="100"
          value={som.volume}
          onChange={(e) => aoMudar({ volume: Number(e.target.value) })}
          aria-label={`Volume de ${som.nome}`}
        />
        <span>{som.volume}%</span>
      </label>
      {tocando && <Progresso som={som} posicao={posicao} />}
      {ajustes && (
        <div className="som-ajustes">
          <CampoTempo rotulo="Início" valor={som.inicio} dica="0:00" agora={posicao} aoMudar={(inicio) => aoMudar({ inicio })} />
          <CampoTempo
            rotulo="Fim"
            valor={som.fim}
            dica={som.duracao ? formatarTempo(Math.floor(som.duracao)) : "até o fim"}
            agora={posicao}
            aoMudar={(fim) => aoMudar({ fim })}
          />
          {som.inicio != null && som.fim != null && som.fim <= som.inicio && (
            <p className="som-aviso">O fim está antes do início, então toca até o final do arquivo.</p>
          )}
          {curto && (
            <label className="som-natural">
              <input
                type="checkbox"
                checked={natural}
                onChange={(e) =>
                  aoMudar(
                    e.target.checked
                      ? { natural: true, loop: true, pausa: som.pausa ?? Math.max(1, Math.round(som.duracao)) }
                      : { natural: false },
                  )
                }
              />
              Natural: cada repetição sai um pouco diferente
            </label>
          )}
          {curto && natural && (
            <label className="som-tempo">
              Pausa
              <input
                className="campo"
                type="number"
                min="0"
                max="600"
                step="any"
                value={som.pausa}
                onChange={(e) => e.target.value !== "" && aoMudar({ pausa: Math.min(600, Math.max(0, Number(e.target.value))) })}
              />
              <span className="apagado">segundos, no máximo</span>
            </label>
          )}
          <button className="botao botao-pequeno" onClick={aoRemover}>
            Tirar da lista
          </button>
        </div>
      )}
    </li>
  );
}
