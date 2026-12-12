import { ImportarFichaAgora, pegarFichaImportada } from "../components/ImportarFicha";
import { Suspense, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { DockviewReact, positionToDirection } from "dockview-react";
import { listen } from "@tauri-apps/api/event";
import { closeApp, deleteEstadoOrfao, getTree, listEstadoOrfao, loadLayout, saveLayout, setPending } from "../api";
import { lerItem, temItem } from "../dnd";
import { abrirCombate, abrirSite, tema } from "../dock";
import { afeta, useVersao } from "../mudancas";
import { useDestaques } from "../busca/destaque";
import { caminhosComRascunho, useRascunhos } from "../rascunhos";
import { abrirMesa, pararTudoNaLive } from "../som/canal";
import { ehJogador } from "../rpgInfo";
import { descarregarEstados, temErroDeGravacao, useErroDeGravacao, useEstadoPendente } from "../ficha/useEstados.js";
import Combate, { ArvoreContexto } from "../ficha/PainelCombate.jsx";
import { useAtivo, useNav } from "../store";
import Sidebar from "../components/Sidebar";
import BotaoConfig from "../components/Configuracoes";
import BotaoAjuda, { PainelGuia, abrirGuia } from "../ajuda/Ajuda";
import Desenho from "../ajuda/Desenho";
import Dicas from "../ajuda/Dicas";
import Aba from "../components/Aba";
import BotaoIcone from "../components/BotaoIcone";
import Icone, { Escudo } from "../components/Icone";
import { Perguntar, PedirNome } from "../components/Dialogo";
import NovoArquivo from "../components/NovoArquivo";
import PainelSite from "../components/PainelSite";
import BotaoSites from "../components/Sites";
import { extensao, nomeBase } from "../viewers/caminhos";
import { viewerPara } from "../viewers/registry";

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
        <Viewer
          rpg={rpg}
          caminho={params.caminho}
          painel={api.id}
          abrir={(item) => abrir(item, api.group)}
          faixa={params.faixa === "editar" || params.faixa === "molde" ? params.faixa : !!params.faixa}
          aoFaixa={(aberta) => api.updateParameters({ ...params, faixa: aberta || undefined })}
        />
      </Suspense>
    </div>
  );
}

function PainelCombate(props) {
  return (
    <div className="painel-rolagem">
      <Combate {...props} />
    </div>
  );
}

// "combate" fica sempre registrado: layout com combate aberto num RPG de jogador não quebra o dock
const COMPONENTES = { arquivo: PainelArquivo, site: PainelSite, guia: PainelGuia, combate: PainelCombate };

function Vazio() {
  return (
    <div className="dock-vazio">
      <div className="vazio-escudo" aria-hidden="true">
        <Escudo />
      </div>
      <p className="dock-vazio-titulo">Monte a sua tela</p>
      <span className="divisoria" aria-hidden="true" />
      <ol className="passos">
        <li>
          <Desenho nome="arrastar" />
          Arraste um arquivo pra cá, ou clique nele
        </li>
        <li>
          <Desenho nome="dividir" />
          Solte o próximo na borda pra dividir a tela
        </li>
        <li>
          <Desenho nome="tamanho" />
          Puxe a linha do meio pra mudar o tamanho
        </li>
      </ol>
    </div>
  );
}

const DICAS = [
  { alvo: "arquivos", texto: "Arraste um arquivo pro meio da tela. Soltando na borda de um painel, a tela divide." },
  { alvo: "busca", texto: "Procura nos nomes e dentro dos textos. Comece com > pra achar ações." },
  { alvo: "salvar", texto: "Gostou do arranjo? Salve, e ele abre igualzinho na próxima sessão." },
];

/** O arranjo sem o painel do guia: abrir o guia não conta como mudança no layout. */
function semGuia(json) {
  if (!json?.panels?.guia) return json;
  const limpar = (no) => {
    if (no.type === "leaf") {
      const views = no.data.views.filter((v) => v !== "guia");
      return views.length ? { ...no, data: { ...no.data, views } } : null;
    }
    return { ...no, data: no.data.map(limpar).filter(Boolean) };
  };
  const { guia: _, ...panels } = json.panels;
  return { ...json, panels, grid: { ...json.grid, root: limpar(json.grid.root) } };
}

/**
 * "Impressão digital" do arranjo, sem tamanhos: muda quando painéis/abas/divisões mudam,
 * mas não quando a janela é redimensionada. Usada pra saber se há mudança não salva.
 */
function impressao(json) {
  return JSON.stringify(semGuia(json), (chave, valor) =>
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
  const [sites, setSites] = useState(false); // false | "aberto" | "criando" (janelinha dos Sites)
  const [config, setConfig] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [orfaos, setOrfaos] = useState(null); // fichas apagadas com estado guardado (pergunta antes de limpar)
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
  // o estado das fichas grava sozinho: com gravação esperando, o X segura, grava e fecha
  const estadoPendente = useEstadoPendente();
  const erroNaFicha = useErroDeGravacao();
  const perguntar = sujo || listaRascunhos.length > 0 || erroNaFicha;
  const perguntarRef = useRef(perguntar);
  perguntarRef.current = perguntar;
  const pendente = perguntar || estadoPendente;
  useEffect(() => {
    setPending(pendente).catch(() => {});
  }, [pendente]);
  useEffect(
    () => () => {
      setPending(false).catch(() => {});
      descarregarEstados();
    },
    [],
  );
  useEffect(() => {
    const parar = listen("hub://fechar", () =>
      perguntarRef.current
        ? setDialogo("fechar")
        : // grava o que falta (e espera o que já está gravando); se falhar, pergunta em vez de fechar
          descarregarEstados().then(() => (temErroDeGravacao() ? setDialogo("fechar") : closeApp())),
    );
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

  /** Fase G: abre a ficha importada e põe a faixa dela no Editar. */
  function abrirNoEditar(caminho) {
    abrir({ caminho, nome: nomeBase(caminho), extensao: extensao(caminho) });
    const p = apiRef.current?.panels.find((x) => x.params?.caminho === caminho);
    p?.api.updateParameters({ ...p.params, faixa: "editar" });
  }

  function aoFicarPronto({ api }) {
    const importada = pegarFichaImportada(rpg.pasta);
    apiRef.current = api;
    api.onUnhandledDragOver((e) => {
      // dentro do combate quem recebe é o painel (a ficha entra na lista): o dock não mostra a
      // área de soltar, senão ela fica presa depois do drop
      if (temItem(e.nativeEvent) && !e.nativeEvent.target?.closest?.(".combate")) e.accept();
    });
    api.onDidLayoutChange(conferirSujo);
    useAtivo.setState({ caminho: null });
    api.onDidActivePanelChange(() => useAtivo.setState({ caminho: api.activePanel?.params?.caminho ?? null }));

    if (layout.arquivo) {
      loadLayout(rpg.pasta, layout.arquivo)
        .then((dados) => {
          if (dados?.dockview) api.fromJSON(dados.dockview);
        })
        .catch((e) => setErro(`Não deu pra abrir o layout: ${e}`))
        .finally(() => {
          salvoRef.current = impressao(api.toJSON());
          setSujo(false);
          if (importada) abrirNoEditar(importada);
        });
    } else {
      salvoRef.current = impressao(api.toJSON());
      if (importada) abrirNoEditar(importada);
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

  const abrirAjuda = () => apiRef.current && abrirGuia(apiRef.current, "paineis");
  const mesa = () => abrirMesa(rpg).catch((e) => setErro(String(e)));

  // Ações da busca (Ctrl+K): só o que já tem botão nesta tela, nada que apague. Montada a cada
  // render (são poucas), pra `salvar` e `voltar` nunca ficarem com o estado velho.
  // RPG de jogador: sem mesa de som (e, com ela, sem live e portraits); só esconde, não protege nada
  const jogador = ehJogador(rpg);
  const acoesDeMestre = jogador
    ? []
    : [
        { id: "mesa", nome: "Abrir a mesa de som", palavras: ["mesa", "som", "música", "áudio", "trilha"], icone: "mesa", fazer: mesa },
        {
          id: "parar",
          nome: "Parar todo o som",
          palavras: ["parar tudo", "silêncio", "som", "música", "calar"],
          icone: "parar",
          dica: "Para o som da tela da live",
          fazer: pararTudoNaLive,
        },
        {
          id: "combate",
          nome: "Abrir o combate",
          palavras: ["combate", "iniciativa", "luta", "turno", "rodada"],
          icone: "espada",
          fazer: () => apiRef.current && abrirCombate(apiRef.current),
        },
      ];
  const acoes = [
    ...acoesDeMestre,
    { id: "salvar", nome: "Salvar o layout", palavras: ["salvar", "gravar"], icone: "salvar", atalho: "Ctrl+S", desabilitada: salvando || !!dialogo, fazer: salvar },
    { id: "salvar-como", nome: "Salvar como…", palavras: ["salvar", "cópia", "nome"], icone: "salvar", desabilitada: salvando, fazer: () => setDialogo("salvar-como") },
    {
      id: "arquivos",
      nome: sidebarAberta ? "Esconder os arquivos" : "Mostrar os arquivos",
      palavras: ["lateral", "sidebar", "pastas", "arquivos"],
      icone: "lateral",
      fazer: alternarSidebar,
    },
    { id: "novo", nome: "Novo arquivo", palavras: ["criar", "nota", "md", "texto"], icone: "mais", fazer: () => setNovoEm("") },
    { id: "sites", nome: "Sites favoritos", palavras: ["site", "link", "favoritos", "abas"], icone: "globo", fazer: () => setSites("aberto") },
    { id: "nova-pasta", nome: "Nova pasta de sites", palavras: ["pasta de sites", "sites", "favoritos"], icone: "pasta", fazer: () => setSites("criando") },
    {
      id: "importar-ficha",
      nome: "Importar ficha",
      palavras: ["ficha", "pacote", "hubficha", "importar", "jogador"],
      icone: "pasta",
      dica: "Um pacote .hubficha do mestre: a ficha, o molde e o fundo; abre no Editar",
      fazer: () => setDialogo("importar-ficha"),
    },
    {
      id: "montar-ficha",
      nome: "Montar ficha neste arquivo",
      palavras: ["ficha", "editar", "campos", "montar", "cabeçalho"],
      icone: "escudo",
      dica: "Abre a faixa da ficha no Editar, no arquivo .md da frente",
      fazer: () => {
        const p = apiRef.current?.activePanel;
        const c = p?.params?.caminho;
        if (typeof c !== "string" || !/\.md$/i.test(c)) return setAviso("Deixe um arquivo .md na frente primeiro");
        p.api.updateParameters({ ...p.params, faixa: "editar" });
      },
    },
    {
      id: "montar-molde",
      nome: "Montar molde nesta ficha",
      palavras: ["molde", "ficha", "imagem", "caixas"],
      icone: "escudo",
      dica: "Abre a faixa da ficha no modo Molde, no arquivo .md da frente",
      fazer: () => {
        const p = apiRef.current?.activePanel;
        const c = p?.params?.caminho;
        if (typeof c !== "string" || !/\.md$/i.test(c)) return setAviso("Deixe uma ficha .md na frente primeiro");
        p.api.updateParameters({ ...p.params, faixa: "molde" });
      },
    },
    {
      id: "limpar-estado",
      nome: "Limpar o estado de fichas apagadas",
      palavras: ["limpar", "estado", "fichas", "apagadas", "órfão"],
      icone: "escudo",
      fazer: () =>
        listEstadoOrfao(rpg.pasta).then(
          (lista) => (lista.length ? setOrfaos(lista) : setAviso("Nenhum estado sobrando de ficha apagada")),
          (e) => setErro(`Não deu pra olhar o estado das fichas: ${e?.message ?? e}`),
        ),
    },
    { id: "config", nome: "Configurações", palavras: ["ajustes", "tema", "escuro"], icone: "config", fazer: () => setConfig(true) },
    { id: "ajuda", nome: "Ajuda", palavras: ["guia", "dicas", "como usar"], icone: "ajuda", atalho: "F1", fazer: abrirAjuda },
    { id: "voltar", nome: "Voltar pros layouts", palavras: ["sair", "layouts", "voltar"], icone: "voltar", fazer: voltar },
  ];

  return (
    <AbrirContexto.Provider value={abrir}>
      <ArvoreContexto.Provider value={arvore}>
      <div className="workspace">
        <header className="barra">
          <button className="voltar" onClick={voltar}>
            <Icone nome="voltar" />
            {rpg.nome}
          </button>
          <BotaoIcone
            icone="lateral"
            rotulo="Arquivos do RPG"
            dica={sidebarAberta ? "Esconder os arquivos" : "Mostrar os arquivos"}
            onClick={alternarSidebar}
            aria-pressed={sidebarAberta}
          />
          <h1 className="barra-titulo" title={layout.nome}>
            {layout.nome}
            {!layout.arquivo && <span className="etiqueta">novo</span>}
            {sujo && layout.arquivo && <span className="etiqueta" title="Há mudanças não salvas">não salvo</span>}
          </h1>
          {aviso && <span className="barra-aviso" role="status">{aviso}</span>}
          <div className="barra-acoes">
            <BotaoSites
              rpg={rpg.pasta}
              aoAbrir={(site) => apiRef.current && abrirSite(apiRef.current, site)}
              aberto={!!sites}
              aoMudar={(a) => setSites(a && "aberto")}
              criando={sites === "criando"}
            />
            {!jogador && (
              <BotaoIcone
                icone="espada"
                rotulo="Combate"
                dica="Ordem de iniciativa e vida das fichas"
                onClick={() => apiRef.current && abrirCombate(apiRef.current)}
              />
            )}
            {!jogador && <BotaoIcone icone="mesa" rotulo="Mesa de som" onClick={mesa} />}
            <button className="botao botao-pequeno" onClick={() => setDialogo("salvar-como")} disabled={salvando}>
              Salvar como…
            </button>
            <button
              className="botao botao-pequeno botao-principal"
              onClick={salvar}
              data-dica="salvar"
              disabled={salvando}
              title="Ctrl+S"
            >
              <Icone nome="salvar" />
              {salvando ? "Salvando…" : "Salvar"}
            </button>
            <BotaoConfig aberto={config} aoMudar={setConfig} />
            <BotaoAjuda aoAbrir={abrirAjuda} />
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
              acoes={acoes}
            />
          </aside>
          <main className="dock">
            <DockviewReact
              components={COMPONENTES}
              defaultTabComponent={Aba}
              watermarkComponent={Vazio}
              onReady={aoFicarPronto}
              onDidDrop={aoSoltar}
              theme={tema}
              dndStrategy="html5"
            />
          </main>
        </div>

        {arvore && <Dicas tela="layout" passos={DICAS} />}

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

        {dialogo === "importar-ficha" && (
          <ImportarFichaAgora
            rpg={rpg.pasta}
            aoImportado={abrirNoEditar}
            aoFechar={(r) => {
              setDialogo(null);
              if (r?.erro) setErro(r.erro);
              else if (r?.aviso) setAviso(r.aviso);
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

        {orfaos && (
          <Perguntar
            titulo="Limpar o estado de fichas apagadas?"
            texto={`${orfaos.length === 1 ? "Esta ficha não existe mais, mas o que mudou em jogo nela continua guardado" : `Estas ${orfaos.length} fichas não existem mais, mas o que mudou em jogo nelas continua guardado`}: ${orfaos.join(", ")}. Só o estado guardado é apagado (fica em .hub/estado); nenhum arquivo do RPG é tocado.`}
            aoCancelar={() => setOrfaos(null)}
            opcoes={[
              {
                rotulo: "Apagar o estado",
                perigo: true,
                acao: () => {
                  const lista = orfaos;
                  setOrfaos(null);
                  deleteEstadoOrfao(rpg.pasta, lista).then(
                    (n) => setAviso(`Estado de ${n} ${n === 1 ? "ficha apagado" : "fichas apagado"}`),
                    (e) => setErro(`Não deu pra limpar: ${e?.message ?? e}`),
                  );
                },
              },
            ]}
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
              erroNaFicha && "O que mudou em jogo numa ficha não foi gravado.",
            ]
              .filter(Boolean)
              .join(" ")}
            aoCancelar={() => setDialogo(null)}
            opcoes={[{ rotulo: "Fechar sem salvar", perigo: true, acao: () => descarregarEstados().then(() => closeApp()) }]}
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
      </ArvoreContexto.Provider>
    </AbrirContexto.Provider>
  );
}
