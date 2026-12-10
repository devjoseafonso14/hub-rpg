import { createContext, useContext, useEffect, useRef, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import Menu from "../components/Menu";
import Vazio from "../components/Vazio";
import Som from "./Som";
import { proximaLivre, proximaMusica } from "./tempo";

/** Mesa → painéis de lista: { mesa, posicoes, ...ações }. */
export const MesaContexto = createContext(null);

/** Painel de uma lista de sons. */
export default function Lista({ params }) {
  const { mesa, posicoes, tocar, parar, passarAgora, mudarSom, moverSom, tirarSom, ouvirPassagem, pedir } =
    useContext(MesaContexto);
  const lista = mesa.listas.find((l) => l.id === params.lista);
  const painel = useRef(null);
  // depois de escolher no "⋯" de um som: o foco vai pro "⋯" deste id ("" = aviso de lista vazia)
  const [focar, setFocar] = useState(null);
  useEffect(() => {
    if (focar === null || !painel.current) return;
    const alvo =
      focar === ""
        ? painel.current.querySelector(".vazio-linha button")
        : painel.current.querySelector(`[data-som-id="${CSS.escape(focar)}"] [aria-haspopup="menu"]`);
    if (!alvo) return; // a lista ainda não mudou: tenta de novo quando mudar
    alvo.focus();
    setFocar(null);
  }, [focar, lista]);
  if (!lista) return null;

  function depoisDoMenu(s, item) {
    if (item.rotulo !== "Tirar da lista") return setFocar(s.id);
    const i = lista.sons.findIndex((x) => x.id === s.id);
    setFocar((lista.sons[i + 1] ?? lista.sons[i - 1])?.id ?? "");
  }

  return (
    <div className="painel-rolagem mesa-lista" ref={painel}>
      <header>
        <BotaoIcone icone="mais" rotulo="Adicionar sons" onClick={() => pedir("sons", lista)} />
        <Menu
          rotulo={`Mais opções da lista ${lista.nome}`}
          itens={[
            { rotulo: "Renomear a lista", icone: "editar", aoClicar: () => pedir("renomear", lista) },
            { rotulo: "Apagar a lista", icone: "lixeira", aoClicar: () => pedir("apagar", lista) },
          ]}
          aoEscolher={() => {}}
        />
      </header>
      {lista.sons.length === 0 && (
        <Vazio texto="Nenhum som ainda." botao={{ rotulo: "Adicionar sons", icone: "mais", aoClicar: () => pedir("sons", lista) }} />
      )}
      <ul>
        {lista.sons.map((s, i) => {
          // `proxima`: a de depois na lista (pra marcar "Próxima entra em" com ela tocando);
          // `livre`: a que entra de verdade, pulando as que já tocam (igual à live)
          const proxima = proximaMusica(lista.sons, s.id);
          const livre = proximaLivre(lista.sons, s.id, posicoes);
          return (
            <Som
              key={s.id}
              som={s}
              dica={i === 0 ? "som" : undefined}
              posicao={posicoes.get(s.id)}
              proxima={proxima}
              livre={livre}
              posicaoDaProxima={posicoes.get(proxima?.id)}
              aoPassar={() => passarAgora(s.id)}
              aoOuvir={() => ouvirPassagem(s, livre)}
              aoMover={(passo) => moverSom(lista, s, passo)}
              aoTocar={() => tocar(s)}
              aoParar={() => parar(s.id)}
              aoMudar={(campos) => mudarSom(lista, s, campos)}
              aoRemover={() => tirarSom(lista, s)}
              aoEscolherMenu={(item) => depoisDoMenu(s, item)}
            />
          );
        })}
      </ul>
    </div>
  );
}
