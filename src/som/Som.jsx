import { useEffect, useState } from "react";
import Icone from "../components/Icone";
import { MISTURA, ehCurto, formatarTempo, lerTempo } from "./tempo";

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
export default function Som({ som, posicao, proxima, posicaoDaProxima, aoTocar, aoParar, aoMudar, aoOuvir, aoMover, aoRemover }) {
  const [ajustes, setAjustes] = useState(false);
  const tocando = posicao !== undefined;
  // efeito curto sem loop toca de novo a cada clique; o resto liga e desliga
  const curto = ehCurto(som);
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
          onClick={() => aoMudar({ loop: !som.loop, passa: false })}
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
          title="Início, fim, passagem e ordem"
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
      {som.passa && (
        <p className="som-passa">
          <Icone nome="proxima" />
          Passa pra {proxima.id === som.id ? "ela mesma" : proxima.nome}
          {som.fim != null && ` em ${formatarTempo(som.fim)}`}
        </p>
      )}
      {tocando && <Progresso som={som} posicao={posicao} />}
      {ajustes && (
        <div className="som-ajustes">
          <CampoTempo rotulo="Início" valor={som.inicio} dica="0:00" agora={posicao} aoMudar={(inicio) => aoMudar({ inicio })} />
          <CampoTempo
            rotulo={som.passa ? "Passa em" : "Fim"}
            valor={som.fim}
            dica={som.duracao ? formatarTempo(Math.floor(som.duracao)) : "até o fim"}
            agora={posicao}
            aoMudar={(fim) => aoMudar({ fim })}
          />
          {som.inicio != null && som.fim != null && som.fim <= som.inicio && (
            <p className="som-aviso">O fim está antes do início, então toca até o final do arquivo.</p>
          )}
          {!curto && (
            <label className="som-natural">
              <input
                type="checkbox"
                checked={!!som.passa}
                onChange={(e) => aoMudar(e.target.checked ? { passa: true, loop: false } : { passa: false })}
              />
              Passar pra próxima música da lista, misturando as duas
            </label>
          )}
          {som.passa && (
            <>
              <CampoTempo
                rotulo="Próxima entra em"
                valor={som.entra}
                dica={formatarTempo(proxima.inicio ?? 0)}
                agora={posicaoDaProxima}
                aoMudar={(entra) => aoMudar({ entra })}
              />
              <label className="som-tempo">
                Mistura
                <input
                  className="campo"
                  type="number"
                  min="0"
                  max="30"
                  step="any"
                  value={som.mistura ?? MISTURA}
                  onChange={(e) => e.target.value !== "" && aoMudar({ mistura: Math.min(30, Math.max(0, Number(e.target.value))) })}
                />
                <span className="apagado">segundos</span>
              </label>
              <button className="botao botao-pequeno" onClick={aoOuvir}>
                <Icone nome="tocar" />
                Ouvir a passagem
              </button>
            </>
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
          <div className="som-acoes">
            <button className="botao botao-pequeno" onClick={() => aoMover(-1)}>
              Subir
            </button>
            <button className="botao botao-pequeno" onClick={() => aoMover(1)}>
              Descer
            </button>
            <button className="botao botao-pequeno" onClick={aoRemover}>
              Tirar da lista
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
