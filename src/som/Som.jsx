import { useEffect, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import Icone from "../components/Icone";
import Menu from "../components/Menu";
import { MISTURA, ehCurto, formatarTempo, lerTempo, podePassarAgora } from "./tempo";

/** Campo de tempo ("1:23"). Vazio = começo/fim do arquivo. `agora` = onde o som está tocando. */
function CampoTempo({ rotulo, titulo, valor, dica, agora, aoMudar }) {
  const [texto, setTexto] = useState(formatarTempo(valor));
  useEffect(() => setTexto(formatarTempo(valor)), [valor]);

  function confirmar() {
    const lido = lerTempo(texto);
    if (lido === undefined) setTexto(formatarTempo(valor));
    else if (lido !== valor) aoMudar(lido);
  }
  return (
    <label className="som-tempo" title={titulo}>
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

const EFEITOS = [
  ["reverso", "Reverso", "Toca de trás pra frente"],
  ["abafado", "Abafado", "Debaixo d'água ou do outro lado da parede"],
  ["chiado", "Chiado", "Rádio velho ou alto-falante ruim"],
  ["eco", "Eco", "Caverna ou salão grande"],
];

/**
 * Uma linha da lista: tocar/parar, passar agora, loop, volume e ajustes do trecho.
 * `proxima` = a de depois na lista; `livre` = a que entra ao passar (pula as que já tocam).
 */
export default function Som({
  som,
  posicao,
  proxima,
  livre,
  posicaoDaProxima,
  aoTocar,
  aoParar,
  aoPassar,
  aoMudar,
  aoOuvir,
  aoMover,
  aoRemover,
  aoEscolherMenu,
  dica,
}) {
  const [ajustes, setAjustes] = useState(false);
  const [verEfeitos, setVerEfeitos] = useState(false);
  const efeitos = som.efeitos ?? {};
  const algumEfeito = EFEITOS.some(([e]) => efeitos[e]);
  const tocando = posicao !== undefined;
  // efeito curto sem loop toca de novo a cada clique; o resto liga e desliga
  const curto = ehCurto(som);
  const natural = som.loop && !!som.natural;
  const repete = !som.loop && som.duracao != null && som.duracao <= 10;
  const passaAgora = podePassarAgora(som, livre);

  return (
    <li className={tocando ? "som som-tocando" : "som"} data-som-id={som.id} data-dica={dica}>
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
        {!curto && (
          <button
            className="som-opcao som-extra"
            disabled={!tocando || !passaAgora}
            onClick={aoPassar}
            aria-label="Passar agora pra próxima"
            title={
              !passaAgora
                ? "Nenhuma outra música livre nesta lista"
                : tocando
                  ? `Passar agora pra “${livre.nome}”, misturando`
                  : `Toque pra poder passar pra “${livre.nome}”`
            }
          >
            <Icone nome="proxima" />
          </button>
        )}
        <button
          className="som-opcao som-extra"
          aria-pressed={som.loop}
          onClick={() => aoMudar({ loop: !som.loop, passa: false })}
          aria-label="Loop"
          title={som.loop ? "Loop ligado: repete até você parar" : "Loop desligado: toca uma vez"}
        >
          <Icone nome="repetir" />
        </button>
        <button
          className={algumEfeito ? "som-opcao som-extra som-opcao-ligada" : "som-opcao som-extra"}
          aria-expanded={verEfeitos || algumEfeito}
          onClick={() => setVerEfeitos(!verEfeitos)}
          aria-label={`Efeitos de ${som.nome}`}
          title={algumEfeito ? "Efeitos ligados (ficam à vista enquanto algum estiver ligado)" : "Reverso, abafado, chiado e eco"}
        >
          <Icone nome="efeitos" />
        </button>
        <Menu
          rotulo={`Mais opções de ${som.nome}`}
          className="som-opcao som-extra"
          marcado={ajustes}
          aoEscolher={aoEscolherMenu}
          itens={[
            { rotulo: "Ajustes de tempo", marcado: ajustes, aoClicar: () => setAjustes(!ajustes) },
            { rotulo: "Subir", icone: "subir", aoClicar: () => aoMover(-1) },
            { rotulo: "Descer", icone: "descer", aoClicar: () => aoMover(1) },
            { rotulo: "Tirar da lista", icone: "lixeira", aoClicar: aoRemover },
          ]}
        />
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
          Passa pra {livre.id === som.id ? "ela mesma" : livre.nome}
          {som.fim != null && ` em ${formatarTempo(som.fim)}`}
        </p>
      )}
      {tocando && <Progresso som={som} posicao={posicao} />}
      {(verEfeitos || algumEfeito) && (
        <div className="som-efeitos" role="group" aria-label={`Efeitos de ${som.nome}`}>
          {EFEITOS.map(([e, rotulo, dica]) => (
            <button
              key={e}
              className="botao botao-pequeno"
              aria-pressed={!!efeitos[e]}
              // reverso só em som de até 30 s (ligado, dá pra desligar mesmo assim)
              disabled={e === "reverso" && !curto && !efeitos.reverso}
              title={e === "reverso" && !curto ? "Só pra sons de até 30 segundos" : dica}
              onClick={() => aoMudar({ efeitos: { ...efeitos, [e]: !efeitos[e] } })}
            >
              {rotulo}
            </button>
          ))}
        </div>
      )}
      {ajustes && (
        <div className="som-ajustes" role="group" aria-label={`Ajustes de ${som.nome}`}>
          <div className="som-ajustes-titulo">
            <span>Ajustes</span>
            <BotaoIcone icone="fechar" rotulo="Fechar os ajustes" onClick={() => setAjustes(false)} />
          </div>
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
              Passar sozinha pra próxima no “Passa em” (vazio = no fim)
            </label>
          )}
          {proxima && (som.passa || podePassarAgora(som, proxima)) && (
            <>
              <CampoTempo
                rotulo="Próxima entra em"
                titulo={
                  proxima.id === som.id
                    ? "Ponto em que ela mesma recomeça"
                    : `Ponto de “${proxima.nome}”, a de depois na lista. Se ela já estiver tocando, vale pra música que entrar no lugar.`
                }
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
            </>
          )}
          {som.passa && (
            <button className="botao botao-pequeno" onClick={aoOuvir} title="Toca 5 segundos antes do “Passa em”">
              <Icone nome="tocar" />
              Testar a passagem automática
            </button>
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
        </div>
      )}
    </li>
  );
}
