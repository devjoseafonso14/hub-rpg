import { createContext, useContext } from "react";
import Icone from "../components/Icone";
import Som from "./Som";
import { proximaLivre, proximaMusica } from "./tempo";

/** Mesa → painéis de lista: { mesa, posicoes, ...ações }. */
export const MesaContexto = createContext(null);

/** Painel de uma lista de sons. */
export default function Lista({ params }) {
  const { mesa, posicoes, tocar, parar, passarAgora, mudarSom, moverSom, tirarSom, ouvirPassagem, pedir } =
    useContext(MesaContexto);
  const lista = mesa.listas.find((l) => l.id === params.lista);
  if (!lista) return null;
  return (
    <div className="painel-rolagem mesa-lista">
      <header>
        <button className="botao botao-pequeno" onClick={() => pedir("sons", lista)}>
          <Icone nome="mais" />
          Adicionar sons
        </button>
        <button className="som-opcao" onClick={() => pedir("renomear", lista)} aria-label="Renomear a lista" title="Renomear a lista">
          <Icone nome="editar" />
        </button>
        <button className="som-opcao" onClick={() => pedir("apagar", lista)} aria-label="Apagar a lista" title="Apagar a lista">
          <Icone nome="lixeira" />
        </button>
      </header>
      {lista.sons.length === 0 && <p className="apagado">Nenhum som nesta lista ainda.</p>}
      <ul>
        {lista.sons.map((s) => {
          // `proxima`: a de depois na lista (pra marcar "Próxima entra em" com ela tocando);
          // `livre`: a que entra de verdade, pulando as que já tocam (igual à live)
          const proxima = proximaMusica(lista.sons, s.id);
          const livre = proximaLivre(lista.sons, s.id, posicoes);
          return (
            <Som
              key={s.id}
              som={s}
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
            />
          );
        })}
      </ul>
    </div>
  );
}
