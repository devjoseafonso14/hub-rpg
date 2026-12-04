import { useEffect, useState } from "react";
import { indicePara } from "../busca/indice";
import { iniciarArrasto } from "../dnd";
import ResultadosBusca from "./Busca";
import { prepararPrevia, previaPronta } from "../previa";
import { useAtivo, useNav } from "../store";
import Icone, { IconeItem, iconePara } from "./Icone";
import { temViewer } from "../viewers/registry";

/**
 * Árvore de pastas do RPG. Pasta = dropdown (abre/fecha com animação); arquivo = item.
 * Arrastar um item pra área central abre ele, com a 1ª página "no mouse";
 * clicar abre na área ativa. Pasta com página: a seta abre/fecha, clicar no nome abre a página.
 * Item sem viewer aparece apagado e não abre.
 */
export default function Sidebar({ arvore, erro, abrir, novo }) {
  const rpg = useNav((s) => s.rpg.pasta);
  const [termo, setTermo] = useState("");
  const [abertas, setAbertas] = useState(() => new Set());
  // pastas já abertas alguma vez: o conteúdo fica montado (escondido) pra animar ao fechar
  const [visitadas, setVisitadas] = useState(() => new Set());

  const alternar = (caminho) => {
    setAbertas((atual) => {
      const nova = new Set(atual);
      nova.has(caminho) ? nova.delete(caminho) : nova.add(caminho);
      return nova;
    });
    setVisitadas((atual) => (atual.has(caminho) ? atual : new Set(atual).add(caminho)));
  };

  // a busca acompanha a árvore (nomes novos, arquivos que sumiram)
  useEffect(() => {
    if (arvore) indicePara(rpg).definirArvore(arvore);
  }, [rpg, arvore]);

  if (erro) return <p className="sidebar-aviso aviso-erro">{erro}</p>;
  if (!arvore) return <p className="sidebar-aviso apagado">Carregando…</p>;

  const buscando = termo.trim().length > 0;
  const topo = (
    <div className="sidebar-topo">
      <input
        id="busca-campo"
        data-dica="busca"
        className="campo busca-campo"
        type="search"
        value={termo}
        placeholder="Buscar (Ctrl+K)"
        aria-label="Buscar nos arquivos do RPG"
        onFocus={() => indicePara(rpg).preparar()}
        onChange={(e) => setTermo(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setTermo("");
          if (e.key === "Enter") document.querySelector(".busca-resultados .busca-item")?.click();
        }}
      />
      {!buscando && (
        <button className="botao botao-pequeno" onClick={() => novo("")} title="Criar um arquivo .md novo">
          <Icone nome="mais" />
          Novo arquivo
        </button>
      )}
    </div>
  );

  const ctx = { abertas, visitadas, alternar, abrir, novo };
  return (
    <>
      {topo}
      {buscando && <ResultadosBusca rpg={rpg} termo={termo} abrir={abrir} />}
      {/* escondida (não desmontada) durante a busca: as pastas abertas continuam abertas */}
      <div hidden={buscando}>
        {arvore.length === 0 ? (
          <p className="sidebar-aviso apagado">Nenhum arquivo neste RPG.</p>
        ) : (
          <ul className="arvore" role="tree" data-dica="arquivos">
            {arvore.map((no) => (
              <No key={no.caminho} no={no} nivel={0} ctx={ctx} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

// espera do mouse parado no item antes de preparar a prévia: passar o mouse pela lista não lê nada
const ESPERA_PREVIA_MS = 200;
const esperas = new WeakMap();

/** Eventos de um item arrastável: prepara a prévia quando o mouse para nele e usa no arrasto. */
function arrastavel(rpg, item) {
  const preparar = () => prepararPrevia(rpg, item);
  return {
    draggable: true,
    onMouseEnter: (e) => esperas.set(e.currentTarget, setTimeout(preparar, ESPERA_PREVIA_MS)),
    onMouseLeave: (e) => clearTimeout(esperas.get(e.currentTarget)),
    onPointerDown: preparar, // apertou o botão: prepara já
    onFocus: preparar,
    onDragStart: (e) => iniciarArrasto(e, item, previaPronta(rpg, item)),
  };
}

function No({ no, nivel, ctx }) {
  const rpg = useNav((s) => s.rpg.pasta);
  const { abertas, visitadas, alternar, abrir, novo } = ctx;
  // o arquivo em foco ou, se ele está numa pasta fechada, a pasta
  const ativo = useAtivo(
    ({ caminho }) =>
      caminho !== null &&
      (caminho === (no.pagina ?? no.caminho) ||
        (no.tipo === "pasta" && !abertas.has(no.caminho) && caminho.startsWith(`${no.caminho}/`))),
  );
  const linha = ativo ? "arvore-linha arvore-ativa" : "arvore-linha";
  const recuo = { paddingLeft: 8 + nivel * 14 };

  if (no.tipo === "pasta") {
    const aberta = abertas.has(no.caminho);
    const pagina = no.pagina ? { caminho: no.pagina, nome: no.nome, extensao: "md" } : null;
    return (
      <li role="treeitem" aria-expanded={aberta}>
        <div className={linha} style={recuo}>
          <button
            className="arvore-seta"
            onClick={() => alternar(no.caminho)}
            aria-label={aberta ? `Fechar ${no.nome}` : `Abrir ${no.nome}`}
          >
            <span className={aberta ? "seta seta-aberta" : "seta"} aria-hidden="true" />
          </button>
          <button
            className={pagina ? "arvore-nome arvore-pasta tem-pagina" : "arvore-nome arvore-pasta"}
            {...(pagina ? arrastavel(rpg, pagina) : {})}
            onClick={() => {
              if (pagina) abrir(pagina);
              if (!aberta || !pagina) alternar(no.caminho);
            }}
            title={pagina ? `${no.nome}: abrir a página da pasta` : no.nome}
          >
            <IconeItem icone={no.icone} padrao="pasta" />
            <span className="arvore-texto">{no.nome}</span>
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
        {/* gaveta: a altura anima de 0 até o conteúdo (grid 0fr → 1fr), sem medir nada no JS */}
        <div className={aberta ? "gaveta gaveta-aberta" : "gaveta"} inert={!aberta}>
          <ul role="group" className="gaveta-conteudo">
            {visitadas.has(no.caminho) &&
              no.filhos.map((filho) => <No key={filho.caminho} no={filho} nivel={nivel + 1} ctx={ctx} />)}
          </ul>
        </div>
      </li>
    );
  }

  const abre = temViewer(no.extensao);
  const item = { caminho: no.caminho, nome: no.nome, extensao: no.extensao };
  return (
    <li role="treeitem">
      <div className={linha} style={recuo}>
        <span className="arvore-espaco" aria-hidden="true" />
        <button
          className={abre ? "arvore-nome" : "arvore-nome apagado sem-viewer"}
          {...(abre ? arrastavel(rpg, item) : { draggable: false })}
          onClick={abre ? () => abrir(item) : undefined}
          aria-disabled={!abre}
          title={abre ? no.caminho : `Ainda não dá pra abrir arquivos .${no.extensao || "sem extensão"}`}
        >
          <IconeItem icone={no.icone} padrao={iconePara(no.extensao)} />
          <span className="arvore-texto">{no.nome}</span>
          {no.extensao && no.extensao !== "md" && <span className="arvore-ext">{no.extensao}</span>}
        </button>
      </div>
    </li>
  );
}
