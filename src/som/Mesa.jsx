import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { getTree, loadData, saveData, urlMidia } from "../api";
import { DockviewReact } from "dockview-react";
import { PedirNome, Perguntar } from "../components/Dialogo";
import PainelSite from "../components/PainelSite";
import BotaoSites from "../components/Sites";
import { pintar } from "../cores";
import { abrirSite, tema } from "../dock";
import { afeta, useVersao } from "../mudancas";
import { EXTENSOES_IMAGEM } from "../viewers/arquivos";
import { nomeBase } from "../viewers/caminhos";
import { escutarRecarga, escutarRpgDaMesa, rpgDaMesa } from "./canal";
import BotaoAjuda, { PainelGuia, abrirGuia } from "../ajuda/Ajuda";
import Desenho from "../ajuda/Desenho";
import Dicas from "../ajuda/Dicas";
import Aba from "../components/Aba";
import Icone from "../components/Icone";
import EscolherArquivos from "./EscolherArquivos";
import Lista, { MesaContexto } from "./Lista";
import { useLive } from "./useLive";
import "./som.css";

const AUDIO = ["mp3", "ogg", "oga", "opus", "wav", "m4a", "aac", "flac"];
const FUNDO = [...EXTENSOES_IMAGEM, "mp4", "m4v", "webm"];
const NOVA = { versao: 1, fundo: null, listas: [], dock: null };
const COMPONENTES = { lista: Lista, site: PainelSite, guia: PainelGuia };
const DICAS = [
  { alvo: "listas", texto: "Faça uma lista pra cada momento da sessão. Dá pra deixar várias abertas ao mesmo tempo." },
  { alvo: "fundo", texto: "Escolha a imagem ou o vídeo que aparece na tela da live." },
  { alvo: "live", texto: "O som sai pela tela da live. Na chamada, compartilhe essa janela com o som ligado." },
];
const idPainel = (lista) => `lista-${lista.id}`;

function Vazio() {
  const { mesa, pedir } = useContext(MesaContexto);
  return (
    <div className="dock-vazio">
      <Desenho nome="som" />
      <p className="dock-vazio-titulo">Nenhuma lista aberta</p>
      <p className="apagado">
        Uma lista junta os sons de um momento, como “Cidade” ou “Combate”.
        {mesa.listas.length > 0 && " Clique no nome de uma ali em cima pra abrir."}
      </p>
      {mesa.listas.length === 0 && (
        <button className="botao botao-principal" onClick={() => pedir("nova")}>
          <Icone nome="mais" />
          Criar a primeira lista
        </button>
      )}
    </div>
  );
}

/** Duração do arquivo em segundos, ou null se não der pra saber. */
function medir(url) {
  return new Promise((ok) => {
    const el = new Audio();
    const fim = (d) => {
      clearTimeout(relogio);
      el.removeAttribute("src");
      ok(Number.isFinite(d) ? d : null);
    };
    const relogio = setTimeout(() => fim(null), 5000);
    el.preload = "metadata";
    el.onloadedmetadata = () => fim(el.duration);
    el.onerror = () => fim(null);
    el.src = url;
  });
}

export default function Mesa() {
  const [rpg, setRpg] = useState(rpgDaMesa);
  useEffect(() => escutarRpgDaMesa(setRpg), []);
  useEffect(() => pintar(rpg), [rpg]);
  if (!rpg) return <p className="viewer-aviso">Abra a mesa de som por um RPG, na janela principal.</p>;
  return <MesaDoRpg key={rpg.pasta} rpg={rpg} />;
}

function MesaDoRpg({ rpg }) {
  const [mesa, setMesa] = useState(null); // null = carregando (ou arquivo estragado: não grava por cima)
  const [arvore, setArvore] = useState(null);
  const [erro, setErro] = useState(null);
  const [dialogo, setDialogo] = useState(null); // { tipo: "nova" | "fundo" | "sons" | "renomear" | "apagar", lista? }
  const live = useLive(mesa?.fundo ? { rpg: rpg.pasta, arquivo: mesa.fundo } : null);

  useEffect(() => {
    let vivo = true;
    loadData(rpg.pasta, "mesa")
      .then((m) => vivo && setMesa({ ...NOVA, ...m }))
      .catch((e) => vivo && setErro(`Não deu pra abrir as listas: ${e}`));
    return () => {
      vivo = false;
    };
  }, [rpg.pasta]);

  const versao = useVersao((aviso) => afeta(aviso, rpg.pasta, (c) => !c.startsWith(".hub")));
  useEffect(() => {
    getTree(rpg.pasta)
      .then(setArvore)
      .catch((e) => setErro(String(e)));
  }, [rpg.pasta, versao]);

  // grava sozinha, logo depois da última mudança (rápido: ao fechar a janela não dá tempo de gravar)
  const aGravar = useRef(null);
  const gravar = useCallback(() => {
    if (!aGravar.current) return;
    clearTimeout(aGravar.current.relogio);
    saveData(rpg.pasta, "mesa", aGravar.current.mesa).catch((e) => setErro(`Não deu pra salvar: ${e}`));
    aGravar.current = null;
  }, [rpg.pasta]);
  useEffect(() => gravar, [gravar]); // trocou de RPG: grava o anterior

  // importou listas pela tela do RPG: o disco é que vale
  useEffect(
    () =>
      escutarRecarga(rpg.pasta, () => {
        clearTimeout(aGravar.current?.relogio);
        aGravar.current = null;
        loadData(rpg.pasta, "mesa")
          .then((m) => setMesa({ ...NOVA, ...m }))
          .catch((e) => setErro(`Não deu pra abrir as listas: ${e}`));
      }),
    [rpg.pasta],
  );

  const atual = useRef(mesa);
  atual.current = mesa;
  function mudar(fn) {
    const nova = fn(atual.current);
    atual.current = nova;
    setMesa(nova);
    clearTimeout(aGravar.current?.relogio);
    aGravar.current = { mesa: nova, relogio: setTimeout(gravar, 120) };
  }
  const mudarLista = (id, fn) =>
    mudar((m) => ({ ...m, listas: m.listas.map((l) => (l.id === id ? fn(l) : l)) }));

  const praLive = (som) => ({ ...som, rpg: rpg.pasta });

  function mudarSom(lista, som, campos) {
    const novo = { ...som, ...campos };
    mudarLista(lista.id, (l) => ({ ...l, sons: l.sons.map((s) => (s.id === som.id ? novo : s)) }));
    live.enviar({ t: "ajustar", som: praLive(novo) });
  }

  async function adicionar(lista, arquivos) {
    setDialogo(null);
    const sons = await Promise.all(
      arquivos.map(async ({ caminho }) => {
        const duracao = await medir(urlMidia(rpg.pasta, caminho));
        return {
          id: crypto.randomUUID(),
          arquivo: caminho,
          nome: nomeBase(caminho),
          volume: 70,
          loop: duracao === null || duracao > 30, // música e ambiente já entram em loop
          inicio: null,
          fim: null,
          duracao,
        };
      }),
    );
    mudarLista(lista.id, (l) => ({ ...l, sons: [...l.sons, ...sons] }));
  }

  function definirFundo(arquivo) {
    setDialogo(null);
    mudar((m) => ({ ...m, fundo: arquivo }));
    live.enviar({ t: "fundo", fundo: arquivo && { rpg: rpg.pasta, arquivo } });
  }

  // ---------- painéis (listas e sites) ----------
  const dock = useRef(null);
  const [visiveis, setVisiveis] = useState([]); // ids dos painéis que aparecem agora

  // painel novo fica do lado dos outros; com a tela já dividida em três, vira aba
  const aoLado = () => {
    const api = dock.current;
    return api.activeGroup
      ? { referenceGroup: api.activeGroup, direction: api.groups.length < 3 ? "right" : "within" }
      : undefined;
  };

  function abrirLista(lista) {
    const painel = dock.current.getPanel(idPainel(lista));
    if (painel) return painel.api.setActive();
    dock.current.addPanel({
      id: idPainel(lista),
      component: "lista",
      title: lista.nome,
      params: { lista: lista.id },
      position: aoLado(),
    });
  }

  function aoFicarPronto({ api }) {
    dock.current = api;
    const { listas, dock: salvo } = atual.current;
    try {
      if (salvo) api.fromJSON(salvo);
    } catch {
      api.clear(); // arranjo estragado: abre o padrão
    }
    if (!salvo || (api.panels.length === 0 && Object.keys(salvo.panels ?? {}).length > 0)) listas.forEach(abrirLista);
    for (const p of api.panels) {
      if (p.params?.lista && !listas.some((l) => l.id === p.params.lista)) api.removePanel(p);
    }
    const ver = () => setVisiveis(api.panels.filter((p) => p.api.isVisible).map((p) => p.id));
    ver();
    api.onDidLayoutChange(() => {
      ver();
      const json = api.toJSON();
      if (JSON.stringify(json) !== JSON.stringify(atual.current.dock)) mudar((m) => ({ ...m, dock: json }));
    });
  }

  const posicoes = new Map(live.tocando.map((s) => [s.id, s.posicao]));
  const aviso = erro ?? live.erro;
  const fechar = () => setDialogo(null);
  const contexto = {
    mesa,
    posicoes,
    mudarSom,
    tocar: (som) => live.tocar(praLive(som)),
    parar: (id) => live.enviar({ t: "parar", id }),
    pedir: (tipo, lista) => setDialogo({ tipo, lista }),
    tirarSom(lista, som) {
      live.enviar({ t: "parar", id: som.id });
      mudarLista(lista.id, (l) => ({ ...l, sons: l.sons.filter((s) => s.id !== som.id) }));
    },
  };

  return (
    <div className="mesa">
      <header className="barra mesa-barra">
        <h1 className="barra-titulo">{rpg.nome}</h1>
        {mesa && (
          <nav className="mesa-listas" data-dica="listas" aria-label="Listas">
            {mesa.listas.map((l) => (
              <button
                key={l.id}
                className="mesa-aba"
                aria-pressed={visiveis.includes(idPainel(l))}
                onClick={() =>
                  visiveis.includes(idPainel(l))
                    ? dock.current.removePanel(dock.current.getPanel(idPainel(l)))
                    : abrirLista(l)
                }
                title={visiveis.includes(idPainel(l)) ? "Fechar a lista (o que está tocando continua)" : "Abrir a lista"}
              >
                {l.nome}
              </button>
            ))}
            <button className="botao botao-pequeno" title="Nova lista" onClick={() => setDialogo({ tipo: "nova" })}>
              <Icone nome="mais" />
              Nova lista
            </button>
          </nav>
        )}
        {mesa && (
          <div className="mesa-fundo" data-dica="fundo">
            <button
              className="botao botao-pequeno"
              onClick={() => setDialogo({ tipo: "fundo" })}
              title={mesa.fundo ? `Fundo da live: ${mesa.fundo}` : "Escolher o fundo da live"}
            >
              <Icone nome="imagem" />
              <span className="mesa-fundo-nome">{mesa.fundo ? nomeBase(mesa.fundo) : "Fundo"}</span>
            </button>
            {mesa.fundo && (
              <button className="som-opcao" onClick={() => definirFundo(null)} aria-label="Tirar o fundo" title="Tirar o fundo">
                <Icone nome="fechar" />
              </button>
            )}
          </div>
        )}
        <BotaoSites
          rpg={rpg.pasta}
          className="botao botao-pequeno"
          aoAbrir={(site) => dock.current && abrirSite(dock.current, site, aoLado())}
        />
        <button className={live.aberta ? "botao botao-pequeno live-aberta" : "botao botao-pequeno botao-principal"} data-dica="live" onClick={live.abrir}>
          <Icone nome="live" />
          {live.aberta ? "Live aberta" : "Abrir tela da live"}
        </button>
        <BotaoAjuda className="botao botao-pequeno" aoAbrir={() => dock.current && abrirGuia(dock.current, "som")} />
      </header>

      {aviso && (
        <p className="aviso-erro aviso-barra">
          {aviso}
          <button
            className="fechar-aviso"
            onClick={() => {
              setErro(null);
              live.limparErro();
            }}
            aria-label="Fechar aviso"
          >
            ×
          </button>
        </p>
      )}
      {live.aberta && live.bloqueado && live.tocando.length > 0 && (
        <p className="aviso-erro aviso-barra">O som está bloqueado. Clique uma vez na tela da live pra liberar.</p>
      )}

      {mesa && (
        <main className="mesa-corpo">
          <MesaContexto.Provider value={contexto}>
            <DockviewReact
              components={COMPONENTES}
              defaultTabComponent={Aba}
              watermarkComponent={Vazio}
              onReady={aoFicarPronto}
              theme={tema}
              dndStrategy="html5"
            />
          </MesaContexto.Provider>
        </main>
      )}

      <footer className="mesa-tocando" aria-label="Tocando agora">
        <button className="botao botao-pequeno" disabled={!live.tocando.length} onClick={() => live.enviar({ t: "pararTudo" })}>
          <Icone nome="parar" />
          Parar tudo
        </button>
        {live.tocando.length === 0 && <span className="apagado">Nada tocando</span>}
        {live.tocando.map((s) => (
          <button key={s.id} className="tocando" onClick={() => live.enviar({ t: "parar", id: s.id })} title="Parar">
            <Icone nome="parar" />
            {s.nome}
          </button>
        ))}
      </footer>

      {mesa && <Dicas tela="mesa" passos={DICAS} />}

      {dialogo?.tipo === "nova" && (
        <PedirNome
          titulo="Nova lista"
          botao="Criar"
          aoCancelar={fechar}
          aoConfirmar={(nome) => {
            fechar();
            const nova = { id: crypto.randomUUID(), nome, sons: [] };
            mudar((m) => ({ ...m, listas: [...m.listas, nova] }));
            abrirLista(nova);
          }}
        />
      )}
      {dialogo?.tipo === "renomear" && (
        <PedirNome
          titulo="Renomear lista"
          inicial={dialogo.lista.nome}
          aoCancelar={fechar}
          aoConfirmar={(nome) => {
            fechar();
            mudarLista(dialogo.lista.id, (l) => ({ ...l, nome }));
            dock.current.getPanel(idPainel(dialogo.lista))?.api.setTitle(nome);
          }}
        />
      )}
      {dialogo?.tipo === "apagar" && (
        <Perguntar
          titulo={`Apagar a lista “${dialogo.lista.nome}”?`}
          texto="Os arquivos de áudio continuam na pasta do RPG. Não dá pra desfazer."
          aoCancelar={fechar}
          opcoes={[
            {
              rotulo: "Apagar",
              perigo: true,
              acao: () => {
                fechar();
                for (const s of dialogo.lista.sons) live.enviar({ t: "parar", id: s.id });
                const painel = dock.current.getPanel(idPainel(dialogo.lista));
                if (painel) dock.current.removePanel(painel);
                mudar((m) => ({ ...m, listas: m.listas.filter((l) => l.id !== dialogo.lista.id) }));
              },
            },
          ]}
        />
      )}
      {dialogo?.tipo === "sons" && (
        <EscolherArquivos
          titulo={`Adicionar em “${dialogo.lista.nome}”`}
          arvore={arvore}
          extensoes={AUDIO}
          varios
          vazio="Nenhum áudio neste RPG. Coloque os arquivos (.mp3, .ogg, .wav…) na pasta dele e eles aparecem aqui."
          aoCancelar={fechar}
          aoConfirmar={(arquivos) => adicionar(dialogo.lista, arquivos)}
        />
      )}
      {dialogo?.tipo === "fundo" && (
        <EscolherArquivos
          titulo="Fundo da live"
          arvore={arvore}
          extensoes={FUNDO}
          vazio="Nenhuma imagem ou vídeo (.mp4, .webm) neste RPG."
          aoCancelar={fechar}
          aoConfirmar={([a]) => definirFundo(a.caminho)}
        />
      )}
    </div>
  );
}
