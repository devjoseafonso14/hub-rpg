import { useEffect, useState } from "react";
import { alvoDoEnter } from "../busca/acoes";
import { indicePara } from "../busca/indice";
import { iniciarArrasto } from "../dnd";
import ResultadosBusca from "./Busca";
import { prepararPrevia, previaPronta } from "../previa";
import { useAtivo, useNav } from "../store";
import BotaoIcone from "./BotaoIcone";
import Icone, { IconeItem, iconePara } from "./Icone";
import { temViewer } from "../viewers/registry";

/**
 * Árvore de pastas do RPG. Pasta = dropdown (abre/fecha com animação); arquivo = item.
 * Arrastar um item pra área central abre ele, com a 1ª página "no mouse";
 * clicar abre na área ativa. Pasta com página: a seta abre/fecha, clicar no nome abre a página.
 * Item sem viewer aparece apagado e não abre.
 */
export default function Sidebar({ arvore, erro, abrir, novo, acoes = [] }) {
  const rpg = useNav((s) => s.rpg.pasta);
  const [termo, setTermo] = useState("");
  // busca numa pasta: caminho da pasta escolhida na lupa (null = RPG inteiro); não fica salvo
  const [escopo, setEscopo] = useState(null);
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

  // trocou de RPG: volta pra busca no RPG inteiro
  useEffect(() => setEscopo(null), [rpg]);

  // a pasta da busca sumiu (apagada ou renomeada fora do app): volta pro RPG inteiro
  const pastaEscopo = escopo && arvore ? acharPasta(arvore, escopo) : null;
  useEffect(() => {
    if (escopo && arvore && !pastaEscopo) setEscopo(null);
  }, [escopo, arvore, pastaEscopo]);

  if (erro) return <p className="sidebar-aviso aviso-erro">{erro}</p>;
  if (!arvore) return <p className="sidebar-aviso apagado">Carregando…</p>;

  const buscando = termo.trim().length > 0;
  const semPasta = () => setEscopo(null);
  const buscarEm = (caminho) => {
    setEscopo(caminho);
    indicePara(rpg).preparar();
    document.getElementById("busca-campo")?.focus();
  };
  const topo = (
    <div className="sidebar-topo">
      {pastaEscopo && (
        <div className="busca-escopo">
          <span className="busca-escopo-nome" title={pastaEscopo.caminho}>
            em: <strong>{pastaEscopo.nome}</strong>
          </span>
          <button
            className="busca-escopo-tirar"
            onClick={() => {
              semPasta();
              document.getElementById("busca-campo")?.focus();
            }}
            aria-label="Buscar no RPG inteiro"
            title="Buscar no RPG inteiro"
          >
            <Icone nome="fechar" />
          </button>
        </div>
      )}
      <div className="sidebar-busca">
        <input
          id="busca-campo"
          data-dica="busca"
          className="campo busca-campo"
          type="search"
          value={termo}
          placeholder={pastaEscopo ? `Buscar em ${pastaEscopo.nome}` : "Buscar arquivos e ações (Ctrl+K)"}
          aria-label={pastaEscopo ? `Buscar em ${pastaEscopo.nome}` : "Buscar nos arquivos do RPG"}
          onFocus={() => indicePara(rpg).preparar()}
          onChange={(e) => setTermo(e.target.value)}
          onKeyDown={(e) => {
            // Esc limpa o texto; com o campo já vazio, tira a pasta da busca
            if (e.key === "Escape") termo ? setTermo("") : semPasta();
            // Enter nunca faz ação direto (só com ">"): abre o 1º arquivo; só achou ações? leva até a 1ª
            if (e.key === "Enter") {
              e.preventDefault(); // senão o mesmo Enter vira clique na ação recém-focada
              const lista = document.querySelector(".busca-resultados");
              const arquivo = lista?.querySelector(".busca-item:not(.busca-acao)");
              const acao = lista?.querySelector(".busca-acao:not(:disabled)");
              const alvo = alvoDoEnter(termo, !!arquivo);
              if (alvo === "arquivo") arquivo.click();
              else if (alvo === "acao") acao?.click();
              else acao?.focus();
            }
            if (e.key === "ArrowDown") {
              const primeiro = document.querySelector(".busca-resultados :is(.busca-item:not(:disabled), .busca-trecho)");
              if (primeiro) {
                e.preventDefault();
                primeiro.focus();
              }
            }
          }}
        />
        {!buscando && <BotaoIcone icone="mais" rotulo="Novo arquivo" dica="Novo arquivo: cria um .md novo" onClick={() => novo("")} />}
      </div>
    </div>
  );

  const ctx = { abertas, visitadas, alternar, abrir, novo, buscarEm };
  return (
    <>
      {topo}
      {buscando && (
        <ResultadosBusca
          rpg={rpg}
          termo={termo}
          abrir={abrir}
          pasta={pastaEscopo ? escopo : null}
          nomePasta={pastaEscopo?.nome}
          semPasta={semPasta}
          acoes={pastaEscopo ? [] : acoes}
          aoFazer={() => setTermo("")}
        />
      )}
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

/** A pasta da árvore com esse caminho (ou null). */
function acharPasta(arvore, caminho) {
  for (const no of arvore) {
    if (no.tipo !== "pasta") continue;
    if (no.caminho === caminho) return no;
    if (caminho.startsWith(`${no.caminho}/`)) return acharPasta(no.filhos ?? [], caminho);
  }
  return null;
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
  const { abertas, visitadas, alternar, abrir, novo, buscarEm } = ctx;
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
            className="arvore-mais arvore-lupa"
            onClick={() => buscarEm(no.caminho)}
            aria-label={`Buscar em ${no.nome}`}
            title={`Buscar em ${no.nome}`}
          >
            <Icone nome="lupa" />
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
          <ul role="group" className="gaveta-conteudo" style={{ "--nivel": nivel }}>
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
