import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DockviewReact, positionToDirection, themeDark } from "dockview-react";
import "dockview-react/dist/styles/dockview.css";
import { listen } from "@tauri-apps/api/event";
import { closeApp, getTree, loadLayout, saveLayout, setPending } from "../api";
import { lerItem, temItem } from "../dnd";
import { afeta, useVersao } from "../mudancas";
import { useDestaques } from "../busca/destaque";
import { caminhosComRascunho, useRascunhos } from "../rascunhos";
import { useNav } from "../store";
import Sidebar from "../components/Sidebar";
import { Perguntar, PedirNome } from "../components/Dialogo";
import NovoArquivo from "../components/NovoArquivo";
import { extensao, nomeBase } from "../viewers/caminhos";
import { viewerPara } from "../viewers/registry";

const tema = { ...themeDark, className: `${themeDark.className} hub-dock` };

/** Workspace → painéis: quem abre arquivos (links entre .md usam isto). */
const AbrirContexto = createContext(null);

/** Conteúdo de um painel: escolhe o viewer pela extensão. */
function PainelArquivo({ params, api }) {
  const rpg = useNav((s) => s.rpg.pasta);
  const abrir = useContext(AbrirContexto);
  const Viewer = viewerPara(params.extensao);
  if (!Viewer) {
    return (
      <div className="viewer-aviso">
        <p className="viewer-aviso-titulo">Ainda não dá pra abrir este formato</p>
        <p>
          <code>{params.caminho}</code>
        </p>
      </div>
    );
  }
  return (
    <div className="painel-rolagem">
      <Suspense fallback={<p className="viewer-aviso">Carregando…</p>}>
        <Viewer rpg={rpg} caminho={params.caminho} painel={api.id} abrir={(item) => abrir(item, api.group)} />
      </Suspense>
    </div>
  );
}

const COMPONENTES = { arquivo: PainelArquivo };

function Vazio() {
  return (
    <div className="dock-vazio">
      <p className="dock-vazio-titulo">Arraste um arquivo da barra lateral pra cá</p>
      <p className="apagado">
        Solte na borda de um painel pra dividir a tela. Clicar no arquivo abre ele como aba.
      </p>
    </div>
  );
}

/**
 * "Impressão digital" do arranjo, sem tamanhos: muda quando painéis/abas/divisões mudam,
 * mas não quando a janela é redimensionada. Usada pra saber se há mudança não salva.
 */
function impressao(json) {
  return JSON.stringify(json, (chave, valor) =>
    ["size", "width", "height", "activeView", "activeGroup"].includes(chave) ? undefined : valor,
  );
}

export default function Workspace() {
  const { rpg, layout, voltarLayouts, abrirLayout, sidebarAberta, alternarSidebar } = useNav();
  const apiRef = useRef(null);
  const salvoRef = useRef(impressao(null)); // impressão do que está no disco
  const [arvore, setArvore] = useState(null);
  const [erroArvore, setErroArvore] = useState(null);
  const [erro, setErro] = useState(null);
  const [sujo, setSujo] = useState(false);
  const [dialogo, setDialogo] = useState(null); // "salvar-como" | "sair" | "rascunhos" | "fechar"
  const [sairAoSalvar, setSairAoSalvar] = useState(false);
  const [novoEm, setNovoEm] = useState(null); // pasta do "Novo arquivo" aberto, ou null
  const [aviso, setAviso] = useState(null);
  const [salvando, setSalvando] = useState(false);

  // árvore recarrega sozinha quando algo muda na pasta do RPG (fora da .hub)
  const versaoArvore = useVersao((aviso) => afeta(aviso, rpg.pasta, (c) => !c.startsWith(".hub")));
  useEffect(() => {
    getTree(rpg.pasta)
      .then((a) => {
        setArvore(a);
        setErroArvore(null);
      })
      .catch((e) => setErroArvore(String(e)));
  }, [rpg.pasta, versaoArvore]);

  // arquivos editados e não salvos deste RPG
  // (texto juntado com "|": seletor que devolve string não re-renderiza à toa)
  const rascunhos = useRascunhos((s) => caminhosComRascunho(s.rascunhos, rpg.pasta).join("|"));
  const listaRascunhos = rascunhos ? rascunhos.split("|") : [];
  const descartarRascunhos = useRascunhos((s) => s.descartarDoRpg);

  // com algo não salvo, o X da janela pergunta antes (o Rust segura e avisa por "hub://fechar")
  const pendente = sujo || listaRascunhos.length > 0;
  useEffect(() => {
    setPending(pendente).catch(() => {});
  }, [pendente]);
  useEffect(() => () => void setPending(false).catch(() => {}), []);
  useEffect(() => {
    const parar = listen("hub://fechar", () => setDialogo("fechar"));
    return () => void parar.then((f) => f()).catch(() => {});
  }, []);

  // aviso "Salvo" some sozinho
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 2500);
    return () => clearTimeout(t);
  }, [aviso]);

  const conferirSujo = useCallback(() => {
    const api = apiRef.current;
    if (api) setSujo(impressao(api.toJSON()) !== salvoRef.current);
  }, []);

  /**
   * Abre um item. Sem grupo: na área ativa (como aba). Com grupo/direção: onde soltou.
   * `item.destaque` (vindo da busca): destaca o termo no painel.
   */
  const abrir = useCallback((item, grupo, direcao) => {
    const api = apiRef.current;
    if (!api) return;
    const destacar = (painel) => item.destaque && useDestaques.getState().pedir(painel.id, item.destaque);
    // clicar num arquivo que já está aberto só traz a aba pra frente
    if (!direcao) {
      const existente = api.panels.find((p) => p.params?.caminho === item.caminho);
      if (existente) {
        existente.api.setActive();
        destacar(existente);
        return;
      }
    }
    const referencia = grupo ?? api.activeGroup;
    const painel = api.addPanel({
      id: `${item.caminho}#${crypto.randomUUID()}`,
      component: "arquivo",
      title: item.nome,
      params: { caminho: item.caminho, extensao: item.extensao, nome: item.nome },
      position: referencia
        ? { referenceGroup: referencia, direction: direcao ?? "within" }
        : direcao && direcao !== "within"
          ? { direction: direcao }
          : undefined,
    });
    destacar(painel);
  }, []);

  function aoFicarPronto({ api }) {
    apiRef.current = api;
    api.onUnhandledDragOver((e) => {
      if (temItem(e.nativeEvent)) e.accept();
    });
    api.onDidLayoutChange(conferirSujo);

    if (layout.arquivo) {
      loadLayout(rpg.pasta, layout.arquivo)
        .then((dados) => {
          if (dados?.dockview) api.fromJSON(dados.dockview);
        })
        .catch((e) => setErro(`Não deu pra abrir o layout: ${e}`))
        .finally(() => {
          salvoRef.current = impressao(api.toJSON());
          setSujo(false);
        });
    } else {
      salvoRef.current = impressao(api.toJSON());
    }
  }

  function aoSoltar(evento) {
    const item = lerItem(evento.nativeEvent);
    if (!item) return;
    abrir(item, evento.group, positionToDirection(evento.position));
  }

  async function gravar(nome, arquivo) {
    const api = apiRef.current;
    setSalvando(true);
    setErro(null);
    try {
      const json = api.toJSON();
      const salvo = await saveLayout(rpg.pasta, nome, json, arquivo);
      salvoRef.current = impressao(json);
      setSujo(false);
      abrirLayout({ arquivo: salvo.arquivo, nome: salvo.nome });
      setAviso(`Salvo como “${salvo.nome}”`);
      return true;
    } catch (e) {
      setErro(`Não deu pra salvar: ${e}`);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  const salvar = () => (layout.arquivo ? gravar(layout.nome, layout.arquivo) : setDialogo("salvar-como"));

  // Ctrl+S salva; Ctrl+K vai pra busca
  useEffect(() => {
    const tecla = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!sidebarAberta) alternarSidebar();
        setTimeout(() => {
          const campo = document.getElementById("busca-campo");
          campo?.focus();
          campo?.select();
        }, 0);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!dialogo && !salvando) salvar();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const voltar = () =>
    listaRascunhos.length ? setDialogo("rascunhos") : sujo ? setDialogo("sair") : voltarLayouts();

  return (
    <AbrirContexto.Provider value={abrir}>
      <div className="workspace">
        <header className="barra">
          <button className="voltar" onClick={voltar}>
            ← {rpg.nome}
          </button>
          <button
            className="botao botao-pequeno"
            onClick={alternarSidebar}
            aria-pressed={sidebarAberta}
            title={sidebarAberta ? "Esconder a barra lateral" : "Mostrar a barra lateral"}
          >
            {sidebarAberta ? "Esconder arquivos" : "Mostrar arquivos"}
          </button>
          <h1 className="barra-titulo">
            {layout.nome}
            {!layout.arquivo && <span className="etiqueta">novo</span>}
            {sujo && layout.arquivo && <span className="etiqueta" title="Há mudanças não salvas">não salvo</span>}
          </h1>
          {aviso && <span className="barra-aviso" role="status">{aviso}</span>}
          <div className="barra-acoes">
            <button className="botao botao-pequeno" onClick={() => setDialogo("salvar-como")} disabled={salvando}>
              Salvar como…
            </button>
            <button
              className="botao botao-pequeno botao-principal"
              onClick={salvar}
              disabled={salvando}
              title="Ctrl+S"
            >
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </div>
        </header>

        {erro && (
          <p className="aviso-erro aviso-barra">
            {erro}
            <button className="fechar-aviso" onClick={() => setErro(null)} aria-label="Fechar aviso">
              ×
            </button>
          </p>
        )}

        <div className="workspace-corpo">
          {/* escondida e não desmontada: as pastas abertas continuam abertas */}
          <aside className="sidebar" aria-label="Arquivos do RPG" hidden={!sidebarAberta}>
            <Sidebar
              arvore={arvore}
              erro={erroArvore}
              abrir={(item) => abrir(item)}
              novo={(pasta) => setNovoEm(pasta)}
            />
          </aside>
          <main className="dock">
            <DockviewReact
              components={COMPONENTES}
              watermarkComponent={Vazio}
              onReady={aoFicarPronto}
              onDidDrop={aoSoltar}
              theme={tema}
              dndStrategy="html5"
            />
          </main>
        </div>

        {novoEm !== null && (
          <NovoArquivo
            rpg={rpg.pasta}
            arvore={arvore}
            pastaInicial={novoEm}
            aoCancelar={() => setNovoEm(null)}
            aoCriar={(caminho) => {
              setNovoEm(null);
              setAviso(`Criado: ${caminho}`);
              abrir({ caminho, nome: nomeBase(caminho), extensao: extensao(caminho) });
            }}
          />
        )}

        {dialogo === "salvar-como" && (
          <PedirNome
            titulo="Salvar layout como"
            inicial={layout.arquivo ? `${layout.nome} (cópia)` : layout.nome}
            aoCancelar={() => {
              setDialogo(null);
              setSairAoSalvar(false);
            }}
            aoConfirmar={async (nome) => {
              setDialogo(null);
              const ok = await gravar(nome, null);
              if (ok && sairAoSalvar) voltarLayouts();
              setSairAoSalvar(false);
            }}
          />
        )}

        {dialogo === "rascunhos" && (
          <Perguntar
            titulo="Descartar as edições?"
            texto={`${listaRascunhos.length === 1 ? "Este arquivo tem edição que não foi salva" : "Estes arquivos têm edições que não foram salvas"}: ${listaRascunhos.join(", ")}.`}
            aoCancelar={() => setDialogo(null)}
            opcoes={[
              {
                rotulo: "Descartar e sair",
                perigo: true,
                acao: () => {
                  descartarRascunhos(rpg.pasta);
                  if (sujo) setDialogo("sair");
                  else voltarLayouts();
                },
              },
            ]}
          />
        )}

        {dialogo === "fechar" && (
          <Perguntar
            titulo="Fechar o HUB sem salvar?"
            texto={[
              listaRascunhos.length > 0 && `Arquivos editados e não salvos: ${listaRascunhos.join(", ")}.`,
              sujo && "O layout tem mudanças não salvas.",
            ]
              .filter(Boolean)
              .join(" ")}
            aoCancelar={() => setDialogo(null)}
            opcoes={[{ rotulo: "Fechar sem salvar", perigo: true, acao: () => closeApp() }]}
          />
        )}

        {dialogo === "sair" && (
          <Perguntar
            titulo="Sair sem salvar?"
            texto="Este layout tem mudanças que ainda não foram salvas."
            aoCancelar={() => setDialogo(null)}
            opcoes={[
              { rotulo: "Sair sem salvar", perigo: true, acao: voltarLayouts },
              {
                rotulo: "Salvar e sair",
                principal: true,
                acao: async () => {
                  if (!layout.arquivo) {
                    setSairAoSalvar(true);
                    return setDialogo("salvar-como");
                  }
                  setDialogo(null);
                  if (await gravar(layout.nome, layout.arquivo)) voltarLayouts();
                },
              },
            ]}
          />
        )}
      </div>
    </AbrirContexto.Provider>
  );
}
