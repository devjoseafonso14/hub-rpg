import { useState } from "react";
import { iniciarArrasto } from "../dnd";
import { temViewer } from "../viewers/registry";

/**
 * Árvore de pastas do RPG. Pasta = dropdown; arquivo = item.
 * Arrastar um item pra área central abre ele; clicar abre na área ativa.
 * Pasta com página: a seta abre/fecha, clicar no nome abre a página.
 * Item sem viewer aparece apagado e não abre.
 */
export default function Sidebar({ arvore, erro, abrir, novo }) {
  const [abertas, setAbertas] = useState(() => new Set());

  const alternar = (caminho) =>
    setAbertas((atual) => {
      const nova = new Set(atual);
      nova.has(caminho) ? nova.delete(caminho) : nova.add(caminho);
      return nova;
    });

  if (erro) return <p className="sidebar-aviso aviso-erro">{erro}</p>;
  if (!arvore) return <p className="sidebar-aviso apagado">Carregando…</p>;
  if (arvore.length === 0) {
    return (
      <>
        <p className="sidebar-aviso apagado">Nenhum arquivo neste RPG.</p>
        <div className="sidebar-topo">
          <button className="botao botao-pequeno" onClick={() => novo("")}>
            + Novo arquivo
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="sidebar-topo">
        <button className="botao botao-pequeno" onClick={() => novo("")} title="Criar um arquivo .md novo">
          + Novo arquivo
        </button>
      </div>
      <ul className="arvore" role="tree">
        {arvore.map((no) => (
          <No key={no.caminho} no={no} nivel={0} abertas={abertas} alternar={alternar} abrir={abrir} novo={novo} />
        ))}
      </ul>
    </>
  );
}

function No({ no, nivel, abertas, alternar, abrir, novo }) {
  const recuo = { paddingLeft: 8 + nivel * 14 };

  if (no.tipo === "pasta") {
    const aberta = abertas.has(no.caminho);
    const pagina = no.pagina
      ? { caminho: no.pagina, nome: no.nome, extensao: "md" }
      : null;
    return (
      <li role="treeitem" aria-expanded={aberta}>
        <div className="arvore-linha" style={recuo}>
          <button
            className="arvore-seta"
            onClick={() => alternar(no.caminho)}
            aria-label={aberta ? `Fechar ${no.nome}` : `Abrir ${no.nome}`}
          >
            <span className={aberta ? "seta seta-aberta" : "seta"} aria-hidden="true" />
          </button>
          <button
            className={pagina ? "arvore-nome arvore-pasta tem-pagina" : "arvore-nome arvore-pasta"}
            draggable={!!pagina}
            onDragStart={pagina ? (e) => iniciarArrasto(e, pagina) : undefined}
            onClick={() => {
              if (pagina) abrir(pagina);
              if (!aberta || !pagina) alternar(no.caminho);
            }}
            title={pagina ? `${no.nome}: abrir a página da pasta` : no.nome}
          >
            {no.nome}
          </button>
          <button
            className="arvore-mais"
            onClick={() => novo(no.caminho)}
            aria-label={`Novo arquivo em ${no.nome}`}
            title={`Novo arquivo em ${no.nome}`}
          >
            +
          </button>
        </div>
        {aberta && (
          <ul role="group">
            {no.filhos.map((filho) => (
              <No
                key={filho.caminho}
                no={filho}
                nivel={nivel + 1}
                abertas={abertas}
                alternar={alternar}
                abrir={abrir}
                novo={novo}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  const abre = temViewer(no.extensao);
  const item = { caminho: no.caminho, nome: no.nome, extensao: no.extensao };
  return (
    <li role="treeitem">
      <div className="arvore-linha" style={recuo}>
        <span className="arvore-espaco" aria-hidden="true" />
        <button
          className={abre ? "arvore-nome" : "arvore-nome apagado sem-viewer"}
          draggable={abre}
          onDragStart={abre ? (e) => iniciarArrasto(e, item) : undefined}
          onClick={abre ? () => abrir(item) : undefined}
          aria-disabled={!abre}
          title={abre ? no.caminho : `Ainda não dá pra abrir arquivos .${no.extensao || "sem extensão"}`}
        >
          {no.nome}
          {no.extensao && no.extensao !== "md" && <span className="arvore-ext">{no.extensao}</span>}
        </button>
      </div>
    </li>
  );
}
