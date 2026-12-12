import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { loadData, loadEstado, readFile, saveData } from "../api";
import { Modal, Perguntar, PedirNome } from "../components/Dialogo";
import BotaoIcone from "../components/BotaoIcone";
import Vazio from "../components/Vazio";
import Icone from "../components/Icone";
import { corDe } from "../cores";
import { escutarEstado } from "../ficha/canalEstado.js";
import { doDisco } from "../ficha/estado.js";
import { lerCampos, numerosDaFicha as numerosDoCabecalho } from "../ficha/campos.js";
import { afeta, escutarMudancas } from "../mudancas";
import { EXTENSOES_IMAGEM, useUrlArquivo } from "../viewers/arquivos";
import { extensao, nomeBase } from "../viewers/caminhos";
import { abrirCanal, escutarRecarga } from "./canal";
import { ArteDaLive, ArteMiniatura, EditarArte } from "./ArteDaTela";
import EscolherArquivos from "./EscolherArquivos";
import { MesaContexto } from "./Lista";
import {
  MAX_LIGADAS,
  MAX_NUMEROS,
  apagarArranjo,
  apagarPortrait,
  arranjoAtual,
  comEncaixe,
  corOk,
  criarLinks,
  EXTENSOES_TOKEN,
  encaixar,
  encaixarToken,
  fichasLigadas,
  ligar,
  linhasDeEncaixe,
  linkDeCamera,
  linkRepetido,
  moldurasParaLive,
  mudarArte,
  motivoDoLink,
  mover,
  moverMoldura,
  normalizar,
  proporcaoDoQuadro,
  redimensionar,
  salvarArranjo,
  salvarPortrait,
  srcDaCamera,
  textoCurto,
  tokenNovo,
  trocarArranjo,
  vagaDoSoltar,
} from "./portraits";

// ---------- mesa: o arquivo e a conversa com a live ----------

/**
 * Portraits do RPG na mesa (`.hub/portraits.json`). Fica na mesa, não no painel: fechar o painel não
 * derruba as câmeras da live. Manda pra live o que está ligado; trocar de RPG ou fechar a mesa tira tudo.
 */
export function usePortraits(rpg) {
  const [arq, setArq] = useState(null); // null = carregando (ou arquivo estragado: não grava por cima)
  const [erro, setErro] = useState(null);
  const atual = useRef(null);
  atual.current = arq;
  const canal = useRef(null);
  const quadro = useRef(null); // { raf, msg }: movimento esperando o próximo quadro
  const cor = corDe(rpg);
  // fichas ligadas: caminho → { lista (números do .md), estado, pedido, doAviso }. Só na mensagem pra live.
  const fichas = useRef(new Map());
  const pedidos = useRef(0);
  const praLive = useCallback((a) => (a ? moldurasParaLive(a, rpg.pasta, cor, fichas.current) : null), [rpg.pasta, cor]);
  const praLiveAtual = useRef(praLive);
  praLiveAtual.current = praLive;
  const aGravar = useRef(null); // { arq, relogio }: gravação esperando

  // abre; e relê quando a importação muda o arquivo por fora (o disco é que vale)
  useEffect(() => {
    let vivo = true;
    const ler = () => {
      clearTimeout(aGravar.current?.relogio);
      aGravar.current = null;
      loadData(rpg.pasta, "portraits")
        .then((a) => vivo && setArq(normalizar(a)))
        .catch((e) => vivo && setErro(`Não deu pra abrir os portraits: ${e}`));
    };
    setArq(null); // outro RPG: nada do anterior é gravado nem mandado pra live enquanto o novo abre
    ler();
    const parar = escutarRecarga(rpg.pasta, ler);
    return () => {
      vivo = false;
      parar();
    };
  }, [rpg.pasta]);

  // grava logo depois da última mudança (20 cliques seguidos = uma gravação)
  const gravar = useCallback(() => {
    const g = aGravar.current;
    if (!g) return;
    clearTimeout(g.relogio);
    aGravar.current = null;
    saveData(rpg.pasta, "portraits", g.arq).catch((e) => setErro(`Não deu pra salvar os portraits: ${e}`));
  }, [rpg.pasta]);

  const cancelarQuadro = useCallback(() => {
    if (quadro.current) cancelAnimationFrame(quadro.current.raf);
    quadro.current = null;
  }, []);

  useEffect(() => {
    const c = abrirCanal((m) => m.t === "pronta" && c.postMessage({ t: "portraits", portraits: praLiveAtual.current(atual.current) }));
    canal.current = c;
    const tchau = () => {
      gravar();
      c.postMessage({ t: "portraits", portraits: null });
    };
    window.addEventListener("pagehide", tchau);
    return () => {
      window.removeEventListener("pagehide", tchau);
      cancelarQuadro();
      tchau();
      c.close();
      canal.current = null;
    };
  }, [gravar, cancelarQuadro]);

  // mudou o que está ligado (ou a cor): a live recebe a lista inteira
  useEffect(() => {
    if (arq) canal.current?.postMessage({ t: "portraits", portraits: praLive(arq) });
  }, [arq, praLive]);

  // reenvio por causa das fichas: vários avisos seguidos viram uma mensagem só (sem rAF: a mesa pode
  // estar minimizada enquanto o mestre clica na janela principal, e aí o quadro não vem)
  const reenvio = useRef(false);
  const reenviar = useCallback(() => {
    if (reenvio.current) return;
    reenvio.current = true;
    queueMicrotask(() => {
      reenvio.current = false;
      if (atual.current) canal.current?.postMessage({ t: "portraits", portraits: praLiveAtual.current(atual.current) });
    });
  }, []);

  /** Lê o .md (e, com `comEstado`, o estado) de uma ficha ligada. Resposta velha é jogada fora. */
  const lerFicha = useCallback(
    (caminho, comEstado) => {
      const pasta = rpg.pasta;
      const reg = fichas.current.get(caminho) ?? { campos: null, estado: null, doAviso: false };
      const pedido = ++pedidos.current;
      reg.pedido = pedido;
      fichas.current.set(caminho, reg);
      Promise.all([
        // a árvore é lida uma vez por leitura do .md; a cada aviso de estado só as contas rodam de novo
        readFile(pasta, caminho).then((a) => lerCampos(a.cabecalho, a.caminhos, a.ordem), () => lerCampos({})),
        comEstado ? loadEstado(pasta, caminho).then(doDisco, () => null) : null,
      ]).then(([campos, estado]) => {
        const r = fichas.current.get(caminho);
        if (r !== reg || r.pedido !== pedido) return; // saiu do arranjo, trocou de RPG ou veio leitura mais nova
        r.campos = campos;
        if (comEstado && !r.doAviso) r.estado = estado; // aviso chegou antes: ele é mais novo que o disco
        reenviar();
      });
    },
    [rpg.pasta, reenviar],
  );

  // outro RPG: esquece as fichas do anterior
  useEffect(() => () => fichas.current.clear(), [rpg.pasta]);

  // fichas ligadas mudaram: lê as novas, esquece as que saíram
  const ligadasChave = arq ? fichasLigadas(arq).join("\u0000") : "";
  useEffect(() => {
    const ligadas = ligadasChave ? ligadasChave.split("\u0000") : [];
    for (const c of [...fichas.current.keys()]) if (!ligadas.includes(c)) fichas.current.delete(c);
    for (const c of ligadas) if (!fichas.current.has(c)) lerFicha(c, true);
  }, [ligadasChave, lerFicha]);

  // só com ficha ligada: o estado mudou (aviso da janela principal) ou o .md mudou no disco
  useEffect(() => {
    if (!ligadasChave) return;
    const pararEstado = escutarEstado((m) => {
      if (m.rpg !== rpg.pasta) return;
      const r = fichas.current.get(m.ficha);
      if (!r) return;
      r.estado = doDisco(m.dados);
      r.doAviso = true;
      if (r.campos) reenviar();
    });
    const pararDisco = escutarMudancas((aviso) => {
      for (const c of fichas.current.keys()) if (afeta(aviso, rpg.pasta, (x) => x === c)) lerFicha(c, false);
    });
    return () => {
      pararEstado();
      pararDisco();
    };
  }, [ligadasChave, rpg.pasta, lerFicha, reenviar]);

  const mudar = useCallback(
    (fn) => {
      const antes = atual.current;
      if (!antes) return;
      const novo = fn(antes);
      if (novo === antes) return;
      atual.current = novo;
      setArq(novo);
      clearTimeout(aGravar.current?.relogio);
      aGravar.current = { arq: novo, relogio: setTimeout(gravar, 400) };
    },
    [gravar],
  );

  /** Arrastando: só a moldura que mexe, no máximo uma vez por quadro. */
  const moverAoVivo = useCallback((id, moldura) => {
    const msg = { t: "portraitMove", id, ...moldura };
    if (quadro.current) return void (quadro.current.msg = msg);
    quadro.current = { msg, raf: requestAnimationFrame(() => {
      canal.current?.postMessage(quadro.current.msg);
      quadro.current = null;
    }) };
  }, []);

  /** Soltou (ou Esc, ou perdeu o ponteiro): grava onde ficou, uma vez. */
  const soltar = useCallback(
    (id, moldura) => {
      cancelarQuadro();
      mudar((a) => moverMoldura(a, id, moldura));
      // mesmo sem mudança no arquivo, a live pode ter recebido movimentos: manda a lista de novo
      canal.current?.postMessage({ t: "portraits", portraits: praLiveAtual.current(atual.current) });
    },
    [cancelarQuadro, mudar],
  );

  return { arq, erro, limparErro: () => setErro(null), mudar, moverAoVivo, soltar };
}

// ---------- live: as molduras por cima do fundo ----------

function ImagemDoPortrait({ rpg, arquivo }) {
  const { url } = useUrlArquivo(rpg, arquivo, extensao(arquivo));
  return url ? <img className="portrait-foto" src={url} alt="" /> : null;
}

/**
 * Uma moldura na live. Com link: a câmera num iframe do VDO.Ninja (sem som, sem câmera nem microfone
 * daqui, sem poder navegar a live). Desligada = desmontada = câmera desconectada.
 * O iframe não chega aos comandos do HUB: a ACL do Tauri recusa origem remota (nenhuma capability
 * pode ter `remote.urls`).
 */
const formatar = (n) => String(n).replace(".", ",");

function Moldura({ m, privacidade }) {
  const src = m.link ? srcDaCamera(m.link, privacidade) : null;
  return (
    <figure className={m.borda === "nenhuma" ? "portrait sem-borda" : "portrait"} style={estiloDaMoldura(m)}>
      <div className="portrait-quadro">
        {src ? (
          <iframe
            className="portrait-camera"
            src={src}
            title={`Câmera de ${m.personagem}`}
            sandbox="allow-scripts allow-same-origin"
            allow="autoplay"
            referrerPolicy="no-referrer"
          />
        ) : m.imagem && EXTENSOES_IMAGEM.includes(extensao(m.imagem)) ? (
          <ImagemDoPortrait rpg={m.rpg} arquivo={m.imagem} />
        ) : (
          <span className="portrait-inicial">{Array.from(m.personagem)[0]}</span>
        )}
      </div>
      {(!m.semNome || m.ficha?.numeros.length > 0 || m.ficha?.condicoes.length > 0) && (
        <figcaption className="portrait-nome">
          {!m.semNome && <strong>{m.personagem}</strong>}
          {!m.semNome && m.jogador && <small>{m.jogador}</small>}
          {m.ficha?.numeros.length > 0 && (
            <span className="portrait-numeros">
              {m.ficha.numeros.map((n) => (
                <span key={n.nome}>
                  {n.nome.replaceAll(".", " › ")} {formatar(n.atual)}/{formatar(n.max ?? n.original)}
                </span>
              ))}
            </span>
          )}
          {m.ficha?.condicoes.length > 0 && (
            <span className="portrait-condicoes">
              {m.ficha.condicoes.join(" · ")}
              {m.ficha.mais > 0 && ` +${m.ficha.mais}`}
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}

/** Lugar da moldura na tela e a cor da borda (sem a chave = cor do RPG; vale também pra faixa do nome). */
function estiloDaMoldura(m) {
  const estilo = { left: `${m.x}%`, top: `${m.y}%`, width: `${m.l}%`, height: `${m.a}%` };
  if (m.borda && m.borda !== "nenhuma") estilo["--cor-portrait"] = m.borda;
  return estilo;
}

/** O token do personagem, em % do quadro: `l` = largura; a altura segue a imagem. */
function Token({ rpg, token, ...resto }) {
  const { url } = useUrlArquivo(rpg, token.imagem, extensao(token.imagem));
  if (!url) return null;
  return (
    <img
      className="portrait-token"
      src={url}
      alt=""
      decoding="async"
      draggable={false}
      style={{ left: `${token.x}%`, top: `${token.y}%`, width: `${token.l}%` }}
      {...resto}
    />
  );
}

/** Por cima da câmera (e da arte, na fase 3): o token e a borda, no mesmo lugar da moldura. */
function Topo({ m }) {
  const semBorda = m.borda === "nenhuma";
  if (semBorda && !m.token) return null;
  return (
    <div className={semBorda ? "portrait-topo sem-borda" : "portrait-topo"} style={estiloDaMoldura(m)}>
      {m.token && <Token rpg={m.rpg} token={m.token} />}
      {!semBorda && <div className="portrait-borda" />}
    </div>
  );
}

/**
 * Camada dos portraits na tela da live (`portraits` = mensagem da mesa, ou null). De baixo pra cima
 * (o fundo da live fica embaixo de tudo): as molduras (câmera/imagem e nome), a arte do arranjo e, por
 * cima, o token e a borda de cada uma. Sem molduras e sem arte, nada monta.
 */
export function CamadaPortraits({ portraits }) {
  if (!portraits?.molduras.length && !portraits?.arte) return null;
  return (
    <div className="live-portraits" style={{ "--cor-portrait": portraits.cor }}>
      {portraits.molduras.map((m) => (
        <Moldura key={m.id} m={m} privacidade={portraits.privacidade} />
      ))}
      {portraits.arte && <ArteDaLive arte={portraits.arte} />}
      {portraits.molduras.map((m) => (
        <Topo key={m.id} m={m} />
      ))}
    </div>
  );
}

// ---------- painel da mesa ----------

/** Distância de encaixe na miniatura, em pixels. */
const ENCAIXE_PX = 8;

/**
 * A tela da live em miniatura: arrastar move, o canto muda o tamanho. Com o encaixe ligado, a
 * moldura gruda nas bordas, nas outras molduras e na grade (Alt = solta) e uma linha mostra onde.
 */
function Miniatura({ arq, pasta, moverAoVivo, soltar }) {
  const tela = useRef(null);
  const [arrasto, setArrasto] = useState(null); // { id, modo, x0, y0, inicio, mol, linhas, guias }
  const vivo = useRef(null);
  vivo.current = arrasto;
  const { molduras, arte } = arranjoAtual(arq);

  const acabar = useCallback(() => {
    const a = vivo.current;
    if (!a) return;
    vivo.current = null;
    setArrasto(null);
    // soltou com o meio num espaço da arte: a moldura vira o espaço (Alt ou encaixe desligado: não)
    const vaga = a.modo === "mover" && !a.solto ? vagaDoSoltar(a.mol, arte?.vagas) : null;
    soltar(a.id, vaga ?? a.mol);
  }, [soltar, arte]);

  // Esc no meio do arrasto: fica onde está e grava (só escuta enquanto arrasta)
  const arrastando = Boolean(arrasto);
  useEffect(() => {
    if (!arrastando) return;
    const tecla = (e) => e.key === "Escape" && acabar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [arrastando, acabar]);

  const comecar = (e, id, modo) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const inicio = molduras[id];
    const outras = Object.entries(molduras).filter(([k]) => k !== id).map(([, m]) => m);
    const linhas = linhasDeEncaixe(outras, arranjoAtual(arq).arte?.vagas);
    vivo.current = { id, modo, x0: e.clientX, y0: e.clientY, inicio, mol: inicio, linhas, guias: {} };
    setArrasto(vivo.current);
  };
  const andar = (e) => {
    const a = vivo.current;
    if (!a) return;
    const r = tela.current.getBoundingClientRect();
    const dx = ((e.clientX - a.x0) / r.width) * 100;
    const dy = ((e.clientY - a.y0) / r.height) * 100;
    const solto = a.modo === "mover" ? mover(a.inicio, dx, dy) : redimensionar(a.inicio, dx, dy);
    const sem = arq.encaixe === false || e.altKey;
    const { m: mol, guias } = sem ? { m: solto, guias: {} } : encaixar(solto, a.modo, a.linhas, (ENCAIXE_PX / r.width) * 100, (ENCAIXE_PX / r.height) * 100);
    const novo = { ...a, mol, guias, solto: sem };
    vivo.current = novo;
    setArrasto(novo);
    moverAoVivo(a.id, mol);
  };
  const eventos = { onPointerMove: andar, onPointerUp: acabar, onPointerCancel: acabar, onLostPointerCapture: acabar };

  return (
    <div className="portraits-tela" ref={tela} aria-label="A tela da live em miniatura">
      {arte && <ArteMiniatura pasta={pasta} arte={arte} />}
      {arte?.vagas?.map((v, i) => (
        <span key={`vaga:${i}`} className="portraits-vaga" style={{ left: `${v.x}%`, top: `${v.y}%`, width: `${v.l}%`, height: `${v.a}%` }} />
      ))}
      {arq.portraits
        .filter((p) => molduras[p.id])
        .map((p) => {
          const m = arrasto?.id === p.id ? arrasto.mol : molduras[p.id];
          return (
            <div
              key={p.id}
              className={arrasto?.id === p.id ? "portraits-caixa arrastando" : "portraits-caixa"}
              style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.l}%`, height: `${m.a}%` }}
              title="Arraste pra mover"
              onPointerDown={(e) => comecar(e, p.id, "mover")}
              {...(arrasto?.id === p.id && arrasto.modo === "mover" ? eventos : {})}
            >
              <span className="portraits-caixa-nome">{p.personagem}</span>
              {p.link && <Icone nome="live" />}
              <span
                className="portraits-canto"
                title="Puxe pra mudar o tamanho"
                onPointerDown={(e) => comecar(e, p.id, "tamanho")}
                {...(arrasto?.id === p.id && arrasto.modo === "tamanho" ? eventos : {})}
              />
            </div>
          );
        })}
      {arrasto?.guias.x !== undefined && <span className="portraits-guia vertical" style={{ left: `${arrasto.guias.x}%` }} />}
      {arrasto?.guias.y !== undefined && <span className="portraits-guia horizontal" style={{ top: `${arrasto.guias.y}%` }} />}
      {Object.keys(molduras).length === 0 && <span className="portraits-tela-vazia apagado">Ligue um portrait no olhinho pra ele aparecer aqui.</span>}
    </div>
  );
}

/**
 * O quadro do portrait no Editar, com o token: arrastar move, o canto muda o tamanho (a altura segue a
 * imagem). Gruda nos cantos, nos meios e nas bordas do quadro (Alt = solto). Setas movem 1% (Shift: 5%);
 * + e − mudam o tamanho. Nada grava antes do Salvar do Editar.
 */
function EditarToken({ pasta, token, imagem, proporcao, aoMudar }) {
  const caixa = useRef(null);
  const pedaco = useRef(null);
  const vivo = useRef(null); // { modo, x0, y0, inicio, h, r }
  const [guias, setGuias] = useState({});
  const { url, erro } = useUrlArquivo(pasta, token.imagem, extensao(token.imagem));

  const comecar = (e, modo) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    pedaco.current?.focus(); // o preventDefault tira o foco do clique: assim as setas já funcionam
    const r = caixa.current.getBoundingClientRect();
    const h = ((pedaco.current?.getBoundingClientRect().height ?? 0) / r.height) * 100;
    vivo.current = { modo, x0: e.clientX, y0: e.clientY, inicio: token, h, r };
  };
  const andar = (e) => {
    const a = vivo.current;
    if (!a) return;
    const dx = ((e.clientX - a.x0) / a.r.width) * 100;
    const dy = ((e.clientY - a.y0) / a.r.height) * 100;
    const solto = a.modo === "mover" ? { ...a.inicio, x: a.inicio.x + dx, y: a.inicio.y + dy } : { ...a.inicio, l: a.inicio.l + dx };
    const h = a.modo === "mover" ? a.h : (a.h * solto.l) / a.inicio.l;
    // altura ainda desconhecida (imagem carregando): não gruda em cima/embaixo
    const tol = e.altKey ? [0, 0] : [(ENCAIXE_PX / a.r.width) * 100, a.h < 1 ? 0 : (ENCAIXE_PX / a.r.height) * 100];
    const r = encaixarToken(solto, h, a.modo, ...tol);
    setGuias(r.guias);
    aoMudar(r.t);
  };
  const acabar = () => {
    vivo.current = null;
    setGuias({});
  };
  const eventos = { onPointerMove: andar, onPointerUp: acabar, onPointerCancel: acabar, onLostPointerCapture: acabar };
  const tecla = (e) => {
    const passo = e.shiftKey ? 5 : 1;
    const muda = { ArrowLeft: { x: -passo }, ArrowRight: { x: passo }, ArrowUp: { y: -passo }, ArrowDown: { y: passo }, "+": { l: passo }, "=": { l: passo }, "-": { l: -passo } }[e.key];
    if (!muda) return;
    e.preventDefault();
    const [k, d] = Object.entries(muda)[0];
    aoMudar(encaixarToken({ ...token, [k]: token[k] + d }, 0, "mover", 0).t);
  };

  return (
    <div className="portraits-token-quadro" ref={caixa} style={{ aspectRatio: String(proporcao) }}>
      {imagem && EXTENSOES_IMAGEM.includes(extensao(imagem)) && <ImagemDoPortrait rpg={pasta} arquivo={imagem} />}
      <div
        ref={pedaco}
        className="portraits-token"
        style={{ left: `${token.x}%`, top: `${token.y}%`, width: `${token.l}%` }}
        tabIndex={0}
        role="group"
        aria-label="Token: arraste pra mover; setas movem, + e − mudam o tamanho"
        title="Arraste pra mover (Alt: sem grudar)"
        onKeyDown={tecla}
        onPointerDown={(e) => comecar(e, "mover")}
        {...eventos}
      >
        {url ? <img src={url} alt="" draggable={false} /> : <span className="apagado">{erro ? "arquivo não encontrado" : "…"}</span>}
        <span className="portraits-canto" title="Puxe pra mudar o tamanho" onPointerDown={(e) => comecar(e, "tamanho")} />
      </div>
      {guias.x !== undefined && <span className="portraits-guia vertical" style={{ left: `${guias.x}%` }} />}
      {guias.y !== undefined && <span className="portraits-guia horizontal" style={{ top: `${guias.y}%` }} />}
    </div>
  );
}

/**
 * Cadastrar ou mudar um portrait: nome, jogador, link da câmera, imagem, token (com o quadro),
 * borda, nome na live e ficha. Nada grava antes do Salvar.
 */
function EditarPortrait({ portrait, arq, arvore, pasta, privacidade, corPadrao, aoSalvar, aoCancelar }) {
  const [campos, setCampos] = useState({
    personagem: portrait?.personagem ?? "",
    jogador: portrait?.jogador ?? "",
    link: portrait?.link ?? "",
    imagem: portrait?.imagem ?? "",
    ficha: portrait?.ficha ?? "",
    numeros: portrait?.numeros ?? [],
    borda: portrait?.borda ?? "", // "" = cor do RPG | "nenhuma" | "#rrggbb"
    semNome: portrait?.semNome === true,
    token: portrait?.token ?? null,
  });
  const [numerosDaFicha, setNumerosDaFicha] = useState(null); // null = sem ficha ou lendo; { lista } | { erro }
  const [convite, setConvite] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [escolhendo, setEscolhendo] = useState(null); // null | "imagem" | "ficha"
  const mudar = (k) => (e) => setCampos({ ...campos, [k]: e.target.value });

  const motivo = motivoDoLink(campos.link);
  const link = linkDeCamera(campos.link);
  const repetido = linkRepetido(arq, link, portrait?.id);
  const valido = textoCurto(campos.personagem) && !motivo && !repetido;

  // os números da ficha escolhida, pras caixinhas
  useEffect(() => {
    setNumerosDaFicha(null);
    if (!campos.ficha) return;
    let vivo = true;
    readFile(pasta, campos.ficha).then(
      (a) => {
        if (!vivo) return;
        const lista = numerosDoCabecalho(lerCampos(a.cabecalho, a.caminhos, a.ordem));
        setNumerosDaFicha({ lista });
        // ficha recém-escolhida (numeros = null): já vem o primeiro número marcado
        setCampos((c) => (c.numeros === null ? { ...c, numeros: lista.length ? [lista[0].nome] : [] } : c));
      },
      () => {
        if (!vivo) return;
        setNumerosDaFicha({ erro: true });
        setCampos((c) => (c.numeros === null ? { ...c, numeros: [] } : c));
      },
    );
    return () => {
      vivo = false;
    };
  }, [pasta, campos.ficha]);

  const marcar = (nome, sim) =>
    setCampos((c) => ({ ...c, numeros: sim ? [...(c.numeros ?? []), nome].slice(0, MAX_NUMEROS) : (c.numeros ?? []).filter((n) => n !== nome) }));

  if (escolhendo === "token")
    return (
      <EscolherArquivos
        titulo="Token do personagem (imagem sem fundo)"
        arvore={arvore}
        extensoes={EXTENSOES_TOKEN}
        vazio="Nenhuma imagem PNG, JPG, WEBP, GIF, AVIF ou BMP neste RPG."
        aoCancelar={() => setEscolhendo(null)}
        aoConfirmar={([a]) => {
          setEscolhendo(null);
          // trocar a imagem mantém o lugar e o tamanho
          if (a) setCampos({ ...campos, token: campos.token ? { ...campos.token, imagem: a.caminho } : tokenNovo(a.caminho) });
        }}
      />
    );
  if (escolhendo === "imagem")
    return (
      <EscolherArquivos
        titulo="Imagem do personagem"
        arvore={arvore}
        extensoes={EXTENSOES_IMAGEM}
        vazio="Nenhuma imagem neste RPG."
        aoCancelar={() => setEscolhendo(null)}
        aoConfirmar={([a]) => {
          setEscolhendo(null);
          if (a) setCampos({ ...campos, imagem: a.caminho });
        }}
      />
    );
  if (escolhendo === "ficha")
    return (
      <EscolherArquivos
        titulo="Ficha do personagem"
        arvore={arvore}
        extensoes={["md"]}
        vazio="Nenhuma ficha (.md) neste RPG."
        aoCancelar={() => setEscolhendo(null)}
        aoConfirmar={([a]) => {
          setEscolhendo(null);
          if (a && a.caminho !== campos.ficha) setCampos({ ...campos, ficha: a.caminho, numeros: null });
        }}
      />
    );

  return (
    <Modal titulo={portrait ? `Portrait de ${portrait.personagem}` : "Novo portrait"} aoCancelar={aoCancelar}>
      {!portrait && (
        <p className="apagado">Cadastre um portrait por jogador: o nome do personagem e o link de ver a câmera do VDO.Ninja.</p>
      )}
      <form
        className="portraits-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valido) return;
          // número que sumiu da ficha sai
          const lista = numerosDaFicha?.lista;
          const numeros = (campos.numeros ?? []).filter((n) => !lista || lista.some((x) => x.nome === n));
          aoSalvar({
            id: portrait?.id,
            ...campos,
            link: link ?? undefined,
            imagem: campos.imagem || undefined,
            ficha: campos.ficha || undefined,
            numeros: campos.ficha ? numeros : undefined,
            borda: campos.borda || undefined,
            semNome: campos.semNome || undefined,
            token: campos.token ?? undefined,
          });
        }}
      >
        <label>
          Personagem
          <input className="campo" value={campos.personagem} onChange={mudar("personagem")} maxLength={80} autoFocus />
        </label>
        <label>
          Jogador <span className="apagado">(opcional)</span>
          <input className="campo" value={campos.jogador} onChange={mudar("jogador")} maxLength={80} />
        </label>
        <label>
          Link de ver a câmera <span className="apagado">(opcional, do VDO.Ninja)</span>
          <input className="campo" value={campos.link} onChange={mudar("link")} placeholder="https://vdo.ninja/?view=..." spellCheck={false} />
        </label>
        {motivo && <p className="aviso-erro">{motivo}</p>}
        {repetido && <p className="aviso-erro">Outro portrait já usa este link.</p>}
        <p>
          <button
            type="button"
            className="botao botao-pequeno"
            onClick={() => {
              const par = criarLinks(privacidade);
              setCampos({ ...campos, link: par.ver });
              setConvite(par.convite);
              setCopiado(false);
            }}
            title="Monta um link de convite pro jogador e o de ver, sem usar a internet"
          >
            Criar links
          </button>
        </p>
        {convite && (
          <div className="portraits-convite">
            <span>Mande este convite pro jogador. Ele abre no navegador e liga a câmera:</span>
            <input className="campo" value={convite} readOnly onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="botao botao-pequeno"
              onClick={() => navigator.clipboard?.writeText(convite).then(() => setCopiado(true), () => setCopiado(false))}
            >
              {copiado ? "Copiado" : "Copiar"}
            </button>
          </div>
        )}
        <div className="portraits-imagem">
          <span>Imagem (aparece sem câmera):</span>
          <span className="apagado">{campos.imagem ? nomeBase(campos.imagem) : "nenhuma"}</span>
          <button type="button" className="botao botao-pequeno" onClick={() => setEscolhendo("imagem")}>
            Escolher
          </button>
          {campos.imagem && (
            <button type="button" className="som-opcao" onClick={() => setCampos({ ...campos, imagem: "" })} aria-label="Tirar a imagem" title="Tirar a imagem">
              <Icone nome="fechar" />
            </button>
          )}
        </div>
        <div className="portraits-imagem">
          <span>Token (por cima da câmera):</span>
          <span className="apagado">{campos.token ? nomeBase(campos.token.imagem) : "nenhum"}</span>
          <button type="button" className="botao botao-pequeno" onClick={() => setEscolhendo("token")}>
            Escolher
          </button>
          {campos.token && (
            <button type="button" className="som-opcao" onClick={() => setCampos({ ...campos, token: null })} aria-label="Tirar o token" title="Tirar o token">
              <Icone nome="fechar" />
            </button>
          )}
        </div>
        {campos.token && (
          <EditarToken
            pasta={pasta}
            token={campos.token}
            imagem={campos.imagem}
            proporcao={proporcaoDoQuadro(arq, portrait?.id)}
            aoMudar={(token) => setCampos((c) => ({ ...c, token }))}
          />
        )}
        <fieldset className="portraits-borda">
          <legend>Borda na live:</legend>
          <label>
            <input type="radio" name="borda" checked={!campos.borda} onChange={() => setCampos({ ...campos, borda: "" })} /> Cor do RPG
          </label>
          <label>
            <input
              type="radio"
              name="borda"
              checked={Boolean(corOk(campos.borda))}
              onChange={() => setCampos({ ...campos, borda: corPadrao })}
            />{" "}
            Outra cor
          </label>
          {corOk(campos.borda) && (
            <input type="color" value={campos.borda} onChange={mudar("borda")} aria-label="Cor da borda" title="Cor da borda e da faixa do nome" />
          )}
          <label>
            <input type="radio" name="borda" checked={campos.borda === "nenhuma"} onChange={() => setCampos({ ...campos, borda: "nenhuma" })} /> Sem borda
          </label>
        </fieldset>
        <label className="portraits-checar">
          <input type="checkbox" checked={!campos.semNome} onChange={(e) => setCampos({ ...campos, semNome: !e.target.checked })} />
          Mostrar o nome embaixo
        </label>
        <div className="portraits-imagem">
          <span>Ficha (números e condições na live):</span>
          <span className="apagado">{campos.ficha ? nomeBase(campos.ficha) : "nenhuma"}</span>
          <button type="button" className="botao botao-pequeno" onClick={() => setEscolhendo("ficha")}>
            Escolher
          </button>
          {campos.ficha && (
            <button type="button" className="som-opcao" onClick={() => setCampos({ ...campos, ficha: "", numeros: [] })} aria-label="Tirar a ficha" title="Tirar a ficha">
              <Icone nome="fechar" />
            </button>
          )}
        </div>
        {numerosDaFicha?.erro && <p className="aviso-erro">Não deu pra abrir a ficha.</p>}
        {numerosDaFicha?.lista &&
          (numerosDaFicha.lista.length === 0 ? (
            <p className="apagado">Essa ficha não tem números no cabeçalho. Só as condições aparecem.</p>
          ) : (
            <fieldset className="portraits-numeros">
              <legend>Números na live (até {MAX_NUMEROS}):</legend>
              {numerosDaFicha.lista.map((n) => {
                const marcado = (campos.numeros ?? []).includes(n.nome);
                return (
                  <label key={n.nome}>
                    <input
                      type="checkbox"
                      checked={marcado}
                      disabled={!marcado && (campos.numeros ?? []).length >= MAX_NUMEROS}
                      onChange={(e) => marcar(n.nome, e.target.checked)}
                    />{" "}
                    {n.nome.replaceAll(".", " › ")}
                  </label>
                );
              })}
            </fieldset>
          ))}
        <div className="modal-acoes">
          <button type="button" className="botao" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-principal" disabled={!valido}>
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Painel "Portraits" da mesa: cadastro, liga/desliga, arranjos e a miniatura da live. */
export default function PainelPortraits() {
  const { portraits, arvore, rpg } = useContext(MesaContexto);
  const { arq, erro, limparErro, mudar, moverAoVivo, soltar } = portraits;
  const [dialogo, setDialogo] = useState(null); // { tipo: "novo" | "editar" | "apagar" | "arranjo" | "apagarArranjo", portrait? }
  const fechar = () => setDialogo(null);

  if (!arq)
    return (
      <div className="painel-rolagem mesa-lista">
        {erro ? <p className="aviso-erro">{erro}</p> : <p className="apagado">Abrindo…</p>}
      </div>
    );

  const ligadas = arranjoAtual(arq).molduras;
  const quantas = Object.keys(ligadas).length;
  return (
    <div className="painel-rolagem mesa-lista portraits">
      <header>
        <BotaoIcone icone="mais" rotulo="Novo portrait" onClick={() => setDialogo({ tipo: "novo" })} />
        <label className="portraits-arranjo">
          Arranjo
          <select className="campo" value={arq.atual} onChange={(e) => mudar((a) => trocarArranjo(a, e.target.value))}>
            {arq.arranjos.map((a) => (
              <option key={a.nome} value={a.nome}>
                {a.nome}
              </option>
            ))}
          </select>
        </label>
        <BotaoIcone icone="salvar" rotulo="Salvar o arranjo com um nome" dica="Salvar como…: guarda o jeito atual com um nome" onClick={() => setDialogo({ tipo: "arranjo" })} />
        <BotaoIcone
          icone="imagem"
          rotulo="Arte da tela deste arranjo"
          dica="Arte da tela…: uma imagem da tela inteira por cima das câmeras (as cores escolhidas somem)"
          onClick={() => setDialogo({ tipo: "arte" })}
        />
        {arq.arranjos.length > 1 && (
          <button className="som-opcao" onClick={() => setDialogo({ tipo: "apagarArranjo" })} aria-label="Apagar este arranjo" title="Apagar este arranjo">
            <Icone nome="lixeira" />
          </button>
        )}
        <label className="portraits-privacidade" title="A imagem passa por um servidor do VDO.Ninja: esconde o seu endereço de internet do jogador. Pode deixar a imagem um pouco pior.">
          <input type="checkbox" checked={arq.privacidade} onChange={(e) => mudar((a) => ({ ...a, privacidade: e.target.checked }))} />
          Privacidade
        </label>
        <label className="portraits-privacidade" title="Ao arrastar, a moldura gruda nas bordas, nas outras molduras e numa grade de 2,5%. Segure Alt pra soltar.">
          <input type="checkbox" checked={arq.encaixe !== false} onChange={(e) => mudar((a) => comEncaixe(a, e.target.checked))} />
          Encaixar
        </label>
      </header>
      {erro && (
        <p className="aviso-erro">
          {erro}
          <button className="fechar-aviso" onClick={limparErro} aria-label="Fechar aviso">
            ×
          </button>
        </p>
      )}

      <Miniatura arq={arq} pasta={rpg.pasta} moverAoVivo={moverAoVivo} soltar={soltar} />
      <p className="apagado">
        {quantas}/{MAX_LIGADAS} ligados. As câmeras entram sem som (a voz fica no Discord). Desligado, a câmera desconecta.
      </p>

      {arq.portraits.length === 0 ? (
        <Vazio
          texto="Nenhum portrait ainda."
          botao={{
            rotulo: "Novo portrait",
            icone: "mais",
            dica: "Um portrait por jogador: o nome do personagem e o link de ver a câmera do VDO.Ninja",
            aoClicar: () => setDialogo({ tipo: "novo" }),
          }}
        />
      ) : (
        <ul className="portraits-lista">
          {arq.portraits.map((p) => {
            const ligado = Boolean(ligadas[p.id]);
            return (
              <li key={p.id} className="linha-hover">
                <button
                  className="som-opcao"
                  aria-pressed={ligado}
                  disabled={!ligado && quantas >= MAX_LIGADAS}
                  onClick={() => mudar((a) => ligar(a, p.id, !ligado))}
                  aria-label={ligado ? `Tirar ${p.personagem} da live` : `Mostrar ${p.personagem} na live`}
                  title={ligado ? "Na live (clique pra tirar)" : quantas >= MAX_LIGADAS ? `No máximo ${MAX_LIGADAS} ao mesmo tempo` : "Mostrar na live"}
                >
                  <Icone nome={ligado ? "live" : "pessoa"} />
                </button>
                <span className="som-nome">
                  {p.personagem}
                  {p.jogador && <span className="apagado"> · {p.jogador}</span>}
                </span>
                <span className="apagado">{p.link ? "câmera" : p.imagem ? "imagem" : ""}</span>
                <button className="som-opcao acao-hover" onClick={() => setDialogo({ tipo: "editar", portrait: p })} aria-label={`Editar ${p.personagem}`} title="Editar">
                  <Icone nome="editar" />
                </button>
                <button className="som-opcao acao-hover" onClick={() => setDialogo({ tipo: "apagar", portrait: p })} aria-label={`Apagar ${p.personagem}`} title="Apagar">
                  <Icone nome="lixeira" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {(dialogo?.tipo === "novo" || dialogo?.tipo === "editar") && (
        <EditarPortrait
          portrait={dialogo.portrait}
          arq={arq}
          arvore={arvore}
          pasta={rpg.pasta}
          privacidade={arq.privacidade}
          corPadrao={corOk(corDe(rpg)) ?? "#d9a75a"}
          aoCancelar={fechar}
          aoSalvar={(campos) => {
            fechar();
            mudar((a) => salvarPortrait(a, campos));
          }}
        />
      )}
      {dialogo?.tipo === "apagar" && (
        <Perguntar
          titulo={`Apagar o portrait de “${dialogo.portrait.personagem}”?`}
          texto="Sai da live e de todos os arranjos. A imagem continua na pasta do RPG."
          aoCancelar={fechar}
          opcoes={[{ rotulo: "Apagar", perigo: true, acao: () => (fechar(), mudar((a) => apagarPortrait(a, dialogo.portrait.id))) }]}
        />
      )}
      {dialogo?.tipo === "arranjo" && (
        <PedirNome
          titulo="Salvar o arranjo como"
          inicial={arq.atual}
          aoCancelar={fechar}
          aoConfirmar={(nome) => (fechar(), mudar((a) => salvarArranjo(a, nome)))}
        />
      )}
      {dialogo?.tipo === "arte" && (
        <EditarArte
          pasta={rpg.pasta}
          arvore={arvore}
          arte={arranjoAtual(arq).arte}
          aoCancelar={fechar}
          aoSalvar={(arte) => {
            fechar();
            mudar((a) => mudarArte(a, arte));
          }}
        />
      )}
      {dialogo?.tipo === "apagarArranjo" && (
        <Perguntar
          titulo={`Apagar o arranjo “${arq.atual}”?`}
          texto="Os portraits continuam cadastrados."
          aoCancelar={fechar}
          opcoes={[{ rotulo: "Apagar", perigo: true, acao: () => (fechar(), mudar((a) => apagarArranjo(a, a.atual))) }]}
        />
      )}
    </div>
  );
}
