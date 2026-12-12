import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
import BotaoConfig from "../components/Configuracoes";
import BotaoAjuda, { PainelGuia, abrirGuia } from "../ajuda/Ajuda";
import Desenho from "../ajuda/Desenho";
import Dicas from "../ajuda/Dicas";
import Aba from "../components/Aba";
import BotaoIcone from "../components/BotaoIcone";
import Icone from "../components/Icone";
import AvisoVazio from "../components/Vazio";
import EscolherArquivos from "./EscolherArquivos";
import BaixarAudio from "./BaixarAudio";
import BuscaMesa from "./BuscaMesa";
import { temYtDlp } from "../api";
import { chave, completar, fimDaAbertura, grupoDe, linkDeMidia, nomeDaChave, normalizarAbertura, normalizarTroca, primeiroFundo, trocaDoItem, vizinha } from "./fila";
import Imagens from "./Imagens";
import PainelPortraits, { usePortraits } from "./PainelPortraits";
import Lista, { MesaContexto } from "./Lista";
import { MISTURA } from "./tempo";
import { useLive } from "./useLive";
import "./som.css";

const AUDIO = ["mp3", "ogg", "oga", "opus", "wav", "m4a", "aac", "flac", "webm"];
const FUNDO = [...EXTENSOES_IMAGEM, "mp4", "m4v", "webm"];
const COMPONENTES = { lista: Lista, imagens: Imagens, portraits: PainelPortraits, site: PainelSite, guia: PainelGuia };
const DICAS = [
  { alvo: "listas", texto: "Faça uma lista pra cada momento da sessão. Dá pra deixar várias abertas ao mesmo tempo." },
  { alvo: "som", texto: "Passe o mouse num som pra ver as outras opções." },
  { alvo: "fundo", texto: "Escolha as imagens e vídeos da live. Um clique troca o que aparece na tela." },
  { alvo: "live", texto: "O som sai pela tela da live. Na chamada, compartilhe essa janela com o som ligado." },
];
const idPainel = (lista) => `lista-${lista.id}`;

function Vazio() {
  const { mesa, pedir } = useContext(MesaContexto);
  return (
    <div className="dock-vazio dock-vazio-leve">
      <Desenho nome="som" />
      {mesa.listas.length === 0 ? (
        <AvisoVazio
          texto="Nenhuma lista ainda."
          botao={{
            rotulo: "Criar a primeira lista",
            icone: "mais",
            principal: true,
            dica: "Uma lista junta os sons de um momento, como “Cidade” ou “Combate”",
            aoClicar: () => pedir("nova"),
          }}
        />
      ) : (
        <AvisoVazio texto="Nenhuma lista aberta. Escolha uma ali em cima." />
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
  const [dialogo, setDialogo] = useState(null); // { tipo: "nova" | "imagens" | "sons" | "baixar" | "renomear" | "apagar", lista? }
  // tem yt-dlp no computador? pergunta uma vez ao abrir (só olha o PATH)
  const [ytdlp, setYtdlp] = useState(false);
  useEffect(() => {
    temYtDlp().then(setYtdlp, () => setYtdlp(false));
  }, []);
  // o fundo entra do jeito dele (ajuste próprio) ou do padrão da mesa
  // link só vai pra live se passar na regra (mesa editada à mão não abre endereço qualquer)
  function fundoDe(m) {
    if (!m?.fundo) return null;
    const troca = trocaDoItem(m.fila.find((i) => chave(i) === m.fundo), m.troca);
    const url = linkDeMidia(m.fundo);
    return url ? { rpg: rpg.pasta, url, troca } : { rpg: rpg.pasta, arquivo: m.fundo, troca };
  }
  const praLive = (som) => ({ ...som, rpg: rpg.pasta });
  const listas = mesa?.listas;
  const filas = useMemo(() => (listas ?? []).map((l) => l.sons.map((s) => ({ ...s, rpg: rpg.pasta }))), [listas, rpg.pasta]);
  const live = useLive(fundoDe(mesa), filas);
  const portraits = usePortraits(rpg);

  useEffect(() => {
    let vivo = true;
    loadData(rpg.pasta, "mesa")
      .then((m) => vivo && setMesa(completar(m)))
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
          .then((m) => setMesa(completar(m)))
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

  // ---------- imagens da live ----------
  function mostrar(arquivo) {
    mudar((m) => ({ ...m, fundo: arquivo }));
    live.enviar({ t: "fundo", fundo: fundoDe(atual.current) });
  }
  // anda dentro da pasta da imagem que está na tela (ou entre as soltas)
  function mostrarVizinha(passo) {
    const { fila, fundo } = atual.current;
    const k = vizinha(fila, fundo, passo);
    if (k) mostrar(k);
  }
  // as novas entram fora das pastas
  function adicionarImagens(arquivos) {
    setDialogo(null);
    mudar((m) => {
      const tem = new Set(m.fila.map(chave));
      const novos = [...new Set(arquivos.map((a) => a.caminho))].filter((c) => !tem.has(c));
      return { ...m, fila: [...m.fila, ...novos.map((arquivo) => ({ arquivo }))] };
    });
    if (!atual.current.fundo) mostrar(arquivos[0].caminho);
  }
  // link já validado por `linkDeMidia`; repetido não entra
  function adicionarLink(url) {
    mudar((m) => (m.fila.some((i) => chave(i) === url) ? m : { ...m, fila: [...m.fila, { url }] }));
    if (!atual.current.fundo) mostrar(url);
  }
  // ---------- abertura da live ----------
  // a mesa já grava o primeiro fundo: se a live ou a mesa fecharem no meio, ao reabrir aparece ele
  function comecarAbertura() {
    const m = atual.current;
    const a = m.abertura;
    if (!a || live.emAbertura) return;
    const k = chave(a.fundo);
    const url = a.fundo.url !== undefined ? linkDeMidia(k) : null;
    if (a.fundo.url !== undefined && !url) return setErro("O link da abertura não vale mais. Escolha outro.");
    // a abertura entra sem esperar o vídeo da tela terminar a volta
    const troca = { ...trocaDoItem(a.fundo, m.troca), esperar: false };
    const fundo = { rpg: rpg.pasta, ...(url ? { url } : { arquivo: k }), troca, vez: true, comSom: a.somDoVideo };
    const som = a.som && {
      id: "abertura",
      rpg: rpg.pasta,
      arquivo: a.som,
      nome: `Abertura: ${nomeBase(a.som)}`,
      volume: a.volume,
      loop: false,
      inicio: null,
      fim: null,
      duracao: null,
    };
    const primeiro = chave(primeiroFundo(m.fila));
    if (m.fundo !== primeiro) mudar((x) => ({ ...x, fundo: primeiro }));
    live.comecarAbertura({ t: "abertura", fundo, som, depois: fundoDe(atual.current), fim: fimDaAbertura(a), segundos: a.segundos });
  }

  function abrirImagens() {
    const painel = dock.current?.getPanel("imagens");
    if (painel) return painel.api.setActive();
    dock.current?.addPanel({ id: "imagens", component: "imagens", title: "Imagens da live", position: aoLado() });
  }

  function abrirPortraits() {
    const painel = dock.current?.getPanel("portraits");
    if (painel) return painel.api.setActive();
    dock.current?.addPanel({ id: "portraits", component: "portraits", title: "Portraits", position: aoLado() });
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
    rpg,
    mesa,
    arvore,
    portraits,
    mostrar,
    mostrarVizinha,
    adicionarLink,
    mudarFila: (fila) => mudar((m) => ({ ...m, fila })),
    mudarTroca: (troca) => mudar((m) => ({ ...m, troca: normalizarTroca(troca) })),
    /** Muda campos de um item da fila (`troca: undefined` = volta ao padrão). */
    mudarAbertura: (campos) => mudar((m) => ({ ...m, abertura: campos && normalizarAbertura({ ...m.abertura, ...campos }) })),
    emAbertura: live.emAbertura,
    mudarItem: (k, campos) => mudar((m) => ({ ...m, fila: m.fila.map((i) => (chave(i) === k ? { ...i, ...campos } : i)) })),
    esperando: live.esperando,
    posicoes,
    mudarSom,
    tocar: (som) => live.tocar(praLive(som)),
    parar: (id) => live.enviar({ t: "parar", id }),
    passarAgora: (id) => live.enviar({ t: "passarAgora", id }),
    pedir: (tipo, lista) => setDialogo({ tipo, lista }),
    /** Toca a partir de 5 segundos antes da passagem automática, pra ouvir como ficou. `entra`: a que vai entrar. */
    ouvirPassagem(som, entra) {
      for (const s of [som, entra]) live.enviar({ t: "parar", id: s.id });
      const fim = som.fim ?? som.duracao - (som.mistura ?? MISTURA);
      live.tocar(praLive({ ...som, de: Math.max(0, fim - 5) }));
    },
    moverSom(lista, som, passo) {
      const sons = lista.sons.filter((s) => s.id !== som.id);
      const i = lista.sons.indexOf(som) + passo;
      mudarLista(lista.id, (l) => ({ ...l, sons: sons.toSpliced(Math.max(0, i), 0, som) }));
    },
    tirarSom(lista, som) {
      live.enviar({ t: "parar", id: som.id });
      mudarLista(lista.id, (l) => ({ ...l, sons: l.sons.filter((s) => s.id !== som.id) }));
    },
  };
  const variasNoGrupo = Boolean(mesa) && grupoDe(mesa.fila, mesa.fundo).length > 1;

  // Ctrl+K: ações da mesa. Só abre com a mesa carregada, sem outro diálogo e fora de campo de texto
  useEffect(() => {
    const tecla = (e) => {
      if (e.defaultPrevented || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (!mesa || dialogo || e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
      setDialogo({ tipo: "acoes" });
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [mesa, dialogo]);

  // montadas só com a caixinha aberta (fechada não trabalha); nada que apague
  function acoesDaMesa() {
    const tocando = new Set(live.tocando.map((s) => s.id));
    const fixas = [
      live.aberta
        ? { id: "live", nome: "Live aberta", palavras: ["live", "tela"], icone: "live", desabilitada: true, fazer: () => {} }
        : { id: "live", nome: "Abrir tela da live", palavras: ["live", "tela", "transmissão"], icone: "live", fazer: live.abrir },
      ...(mesa.abertura
        ? [
            live.emAbertura
              ? { id: "abertura", nome: "Pular abertura", palavras: ["abertura", "pular"], icone: "proxima", fazer: () => live.enviar({ t: "pularAbertura" }) }
              : { id: "abertura", nome: "Começar a live", palavras: ["abertura", "começar", "live"], icone: "tocar", fazer: comecarAbertura },
          ]
        : []),
      {
        id: "parar",
        nome: "Parar tudo",
        palavras: ["parar tudo", "silêncio", "som", "música", "calar"],
        icone: "parar",
        desabilitada: !live.tocando.length && !live.emAbertura,
        fazer: () => live.enviar({ t: "pararTudo" }),
      },
      { id: "imagens", nome: "Imagens da live", palavras: ["imagem", "fundo", "fila"], icone: "imagem", fazer: abrirImagens },
      ...(variasNoGrupo
        ? [
            { id: "anterior", nome: "Imagem anterior", palavras: ["imagem", "voltar", "fundo"], icone: "anterior", fazer: () => mostrarVizinha(-1) },
            { id: "proxima", nome: "Próxima imagem", palavras: ["imagem", "avançar", "fundo"], icone: "proxima", fazer: () => mostrarVizinha(1) },
          ]
        : []),
      ...(mesa.fundo
        ? [{ id: "tirar-fundo", nome: "Tirar a imagem da live", palavras: ["imagem", "fundo", "limpar"], icone: "fechar", fazer: () => mostrar(null) }]
        : []),
      { id: "portraits", nome: "Portraits", palavras: ["câmera", "jogadores", "retrato"], icone: "pessoa", fazer: abrirPortraits },
      ...mesa.listas.map((l) => ({ id: `lista-${l.id}`, nome: `Abrir a lista ${l.nome}`, palavras: ["lista"], icone: "musica", fazer: () => abrirLista(l) })),
      { id: "nova-lista", nome: "Nova lista", palavras: ["lista", "criar"], icone: "mais", fazer: () => setDialogo({ tipo: "nova" }) },
    ];
    const sons = mesa.listas.flatMap((l) =>
      l.sons.map((s) =>
        tocando.has(s.id)
          ? { id: `som-${l.id}-${s.id}`, nome: `Parar: ${s.nome}`, palavras: [l.nome, "parar"], icone: "parar", fazer: () => live.enviar({ t: "parar", id: s.id }) }
          : { id: `som-${l.id}-${s.id}`, nome: `Tocar: ${s.nome}`, palavras: [l.nome, "tocar"], icone: "tocar", fazer: () => contexto.tocar(s) },
      ),
    );
    return { fixas, sons };
  }

  return (
    <div className="mesa">
      <header className="barra mesa-barra">
        <h1 className="barra-titulo" title={rpg.nome}>{rpg.nome}</h1>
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
            <BotaoIcone icone="mais" rotulo="Nova lista" onClick={() => setDialogo({ tipo: "nova" })} />
          </nav>
        )}
        {mesa && (
          <div className="mesa-fundo" data-dica="fundo">
            {variasNoGrupo && (
              <button className="som-opcao" onClick={() => mostrarVizinha(-1)} aria-label="Imagem anterior" title="Imagem anterior">
                <Icone nome="anterior" />
              </button>
            )}
            <button
              className="botao botao-pequeno"
              onClick={abrirImagens}
              title={mesa.fundo ? `Na live: ${mesa.fundo}` : "Escolher as imagens da live"}
            >
              <Icone nome="imagem" />
              <span className="mesa-fundo-nome">{live.emAbertura ? "Abertura" : mesa.fundo ? nomeDaChave(mesa.fundo, nomeBase) : "Imagens"}</span>
              {live.esperando && <span className="apagado">esperando o vídeo terminar a volta</span>}
            </button>
            {variasNoGrupo && (
              <button className="som-opcao" onClick={() => mostrarVizinha(1)} aria-label="Próxima imagem" title="Próxima imagem">
                <Icone nome="proxima" />
              </button>
            )}
            {mesa.fundo && (
              <button className="som-opcao" onClick={() => mostrar(null)} aria-label="Tirar a imagem da live" title="Tirar a imagem da live">
                <Icone nome="fechar" />
              </button>
            )}
          </div>
        )}
        {mesa && (
          <BotaoIcone icone="pessoa" rotulo="Portraits" dica="Portraits: câmeras dos jogadores na tela da live" onClick={abrirPortraits} />
        )}
        <BotaoSites rpg={rpg.pasta} aoAbrir={(site) => dock.current && abrirSite(dock.current, site, aoLado())} />
        {mesa?.abertura &&
          (live.emAbertura ? (
            <button className="botao botao-pequeno" onClick={() => live.enviar({ t: "pularAbertura" })} title="Passa já pro primeiro fundo da fila">
              <Icone nome="proxima" />
              Pular abertura
            </button>
          ) : (
            <button className="botao botao-pequeno" onClick={comecarAbertura} title="Abre a tela da live, se precisar, e começa a abertura">
              <Icone nome="tocar" />
              Começar a live
            </button>
          ))}
        <button className={live.aberta ? "botao botao-pequeno live-aberta" : "botao botao-pequeno botao-principal"} data-dica="live" onClick={live.abrir}>
          <Icone nome="live" />
          {live.aberta ? "Live aberta" : "Abrir tela da live"}
        </button>
        <BotaoConfig />
        <BotaoAjuda aoAbrir={() => dock.current && abrirGuia(dock.current, "som")} />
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
        <button className="botao botao-pequeno" disabled={!live.tocando.length && !live.emAbertura} onClick={() => live.enviar({ t: "pararTudo" })}>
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

      {dialogo?.tipo === "acoes" && mesa && <BuscaMesa {...acoesDaMesa()} aoFechar={fechar} />}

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
          extra={
            ytdlp ? (
              <p>
                <button className="botao" onClick={() => setDialogo({ tipo: "baixar", lista: dialogo.lista })}>
                  Baixar por link…
                </button>
              </p>
            ) : (
              <p className="dica apagado">Com o yt-dlp instalado no computador, dá pra baixar áudio por link aqui.</p>
            )
          }
          aoConfirmar={(arquivos) => adicionar(dialogo.lista, arquivos)}
        />
      )}
      {dialogo?.tipo === "baixar" && (
        <BaixarAudio
          rpg={rpg.pasta}
          arvore={arvore}
          aoCancelar={fechar}
          aoBaixar={(caminho) => adicionar(dialogo.lista, [{ caminho }])}
        />
      )}
      {dialogo?.tipo === "imagens" && (
        <EscolherArquivos
          titulo="Imagens da live"
          arvore={arvore}
          extensoes={FUNDO}
          varios
          vazio="Nenhuma imagem ou vídeo (.mp4, .webm) neste RPG."
          aoCancelar={fechar}
          aoConfirmar={adicionarImagens}
        />
      )}
      {dialogo?.tipo === "abertura" && (
        <EscolherArquivos
          titulo="Imagem ou vídeo da abertura"
          arvore={arvore}
          extensoes={FUNDO}
          vazio="Nenhuma imagem ou vídeo (.mp4, .webm) neste RPG."
          aoCancelar={fechar}
          aoConfirmar={([a]) => {
            fechar();
            if (a) mudar((m) => ({ ...m, abertura: normalizarAbertura({ ...m.abertura, fundo: { arquivo: a.caminho } }) }));
          }}
        />
      )}
      {dialogo?.tipo === "aberturaSom" && (
        <EscolherArquivos
          titulo="Música da abertura"
          arvore={arvore}
          extensoes={AUDIO}
          vazio="Nenhum áudio neste RPG."
          aoCancelar={fechar}
          aoConfirmar={([a]) => {
            fechar();
            if (a) mudar((m) => ({ ...m, abertura: m.abertura && { ...m.abertura, som: a.caminho } }));
          }}
        />
      )}
    </div>
  );
}
