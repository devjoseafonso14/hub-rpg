import { useCallback, useEffect, useRef, useState } from "react";
import { urlMidia } from "../api";
import { EXTENSOES_IMAGEM, useUrlArquivo } from "../viewers/arquivos";
import { extensao } from "../viewers/caminhos";
import { chave, classeDaTroca, deveEsperar, extensaoDoLink } from "./fila";

const EMENDA = 1.5; // segundos em que o fim do vídeo se mistura com o começo
const VIDEOS_LINK = ["mp4", "m4v", "webm"];
const ERRO_LINK = "Não deu pra abrir o link";

/** "imagem", "video" ou, pra link sem extensão conhecida, "talvez" (tenta imagem e, se falhar, vídeo). */
function tipoDe(f) {
  if (!f) return null;
  if (f.url) {
    const ext = extensaoDoLink(f.url);
    if (EXTENSOES_IMAGEM.includes(ext)) return "imagem";
    return VIDEOS_LINK.includes(ext) ? "video" : "talvez";
  }
  return EXTENSOES_IMAGEM.includes(extensao(f.arquivo)) ? "imagem" : "video";
}
/** A camada é um vídeo que ainda pode terminar a volta (vídeo com erro e vídeo de abertura, que não repete, não contam). */
const ehVideo = (c) => Boolean(c) && c.tipo === "video" && !c.erro && !c.fundo?.vez;

/**
 * Uma camada do fundo. Entra quando a imagem/vídeo está pronta, do jeito da `troca`, e avisa quando cobriu a anterior.
 * A animação termina: depois dela nada fica rodando.
 */
function Camada({ pronta, troca, aoCobrir, children }) {
  const { classe, duracao } = classeDaTroca(troca); // corte seco = 0
  return (
    <div
      className={pronta ? `live-camada ${classe}` : "live-camada"}
      style={{ "--troca": `${duracao}s` }}
      onAnimationEnd={(e) => e.target === e.currentTarget && aoCobrir?.()}
    >
      {children}
    </div>
  );
}

function Imagem({ src, troca, aoCobrir, aoErro }) {
  const [pronta, setPronta] = useState(false);
  // só aparece depois de decodificada, senão a troca direta pisca preto
  const carregou = (e) => e.target.decode().catch(() => {}).then(() => setPronta(true));
  return (
    <Camada pronta={pronta} troca={troca} aoCobrir={aoCobrir}>
      {src && <img className="live-fundo" src={src} alt="" referrerPolicy="no-referrer" onLoad={carregou} onError={aoErro} />}
    </Camada>
  );
}

function ImagemDoRpg({ rpg, arquivo, ...resto }) {
  const { url, erro } = useUrlArquivo(rpg, arquivo, extensao(arquivo));
  // arquivo que não deu pra ler (apagado, sem permissão): conta como erro da imagem
  const { aoErro } = resto;
  useEffect(() => {
    if (erro) aoErro?.();
  }, [erro]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Imagem src={url} {...resto} />;
}

/**
 * Vídeo de link: um player só (não baixa duas vezes), sem a emenda suave. No fim volta ao 0 e chama `aoVirar`.
 * Ao sair da tela tira o `src`, pra o download parar de verdade.
 */
function VideoDoLink({ url, troca, aoCobrir, aoVirar, aoErro }) {
  const [pronto, setPronto] = useState(false);
  const v = useRef(null);
  const virou = useRef(aoVirar);
  virou.current = aoVirar;

  useEffect(() => {
    const video = v.current;
    const acabou = () => {
      video.currentTime = 0;
      video.play().catch(() => {});
      virou.current?.();
    };
    video.addEventListener("ended", acabou);
    return () => {
      video.removeEventListener("ended", acabou);
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, []);

  return (
    <Camada pronta={pronto} troca={troca} aoCobrir={aoCobrir}>
      <video ref={v} className="live-fundo" src={url} muted playsInline autoPlay preload="metadata" onLoadedData={() => setPronto(true)} onError={aoErro} />
    </Camada>
  );
}

/**
 * Vídeo em loop sem corte: dois players do mesmo arquivo; perto do fim, o outro entra por cima.
 * `aoVirar` (só quando um fundo espera a volta) é chamado na emenda. Erro: `aoErro` (a camada fica "com erro").
 */
function Video({ rpg, arquivo, troca, aoCobrir, aoVirar, aoErro }) {
  const [pronto, setPronto] = useState(false);
  const a = useRef(null);
  const b = useRef(null);
  const virou = useRef(aoVirar);
  virou.current = aoVirar;

  useEffect(() => {
    let [atual, outro] = [a.current, b.current];
    let frente = 1;

    function trocar() {
      const resta = atual.duration - atual.currentTime;
      [atual, outro] = [outro, atual];
      atual.currentTime = 0;
      atual.style.zIndex = ++frente;
      atual.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.max(resta, 0.05) * 1000 });
      atual.play().catch(() => {});
      virou.current?.();
    }
    const conferir = (e) => {
      if (e.target !== atual || !atual.duration) return;
      if (atual.duration - atual.currentTime <= Math.min(EMENDA, atual.duration / 4)) trocar();
    };
    const acabou = (e) => e.target === atual && trocar();

    const videos = [atual, outro];
    for (const v of videos) {
      v.addEventListener("timeupdate", conferir);
      v.addEventListener("ended", acabou);
    }
    atual.style.zIndex = frente;
    atual.play().catch(() => {});
    return () => {
      for (const v of videos) {
        v.removeEventListener("timeupdate", conferir);
        v.removeEventListener("ended", acabou);
        v.pause();
      }
    };
  }, []);

  const src = urlMidia(rpg, arquivo);
  return (
    <Camada pronta={pronto} troca={troca} aoCobrir={aoCobrir}>
      <video ref={a} className="live-fundo" src={src} muted playsInline preload="auto" onLoadedData={() => setPronto(true)} onError={aoErro} />
      <video ref={b} className="live-fundo" src={src} muted playsInline preload="auto" onError={aoErro} />
    </Camada>
  );
}

/**
 * Vídeo da abertura: um player só, toca uma vez (sem repetir nem emenda) e chama `aoAcabar` no fim.
 * Com `comSom`, tenta tocar com o som; se o navegador não deixar, toca mudo (a imagem não trava).
 */
function VideoUmaVez({ src, comSom, troca, aoCobrir, aoAcabar, aoErro }) {
  const [pronto, setPronto] = useState(false);
  const v = useRef(null);

  useEffect(() => {
    const video = v.current;
    video.muted = !comSom;
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => {});
    });
    return () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [comSom]);

  return (
    <Camada pronta={pronto} troca={troca} aoCobrir={aoCobrir}>
      <video ref={v} className="live-fundo" src={src} playsInline preload="auto" referrerPolicy="no-referrer" onLoadedData={() => setPronto(true)} onEnded={aoAcabar} onError={aoErro} />
    </Camada>
  );
}

/**
 * Fundo da live. O novo entra por cima do antigo, do jeito da `troca` dele.
 * Com `troca.esperar` e um vídeo na tela, o novo fica guardado (um só, vale o último) até o vídeo terminar a volta.
 * `aoEsperar(chave | null)` avisa o que está esperando; `aoErro(texto)`, que o link pedido por último não abriu.
 * Camada com erro não aparece, não cobre a de baixo e não segura troca (vídeo quebrado não "termina a volta").
 * Fundo com `vez` (abertura): vídeo toca uma vez; `aoAcabar(fundo)` no fim dele ou se a abertura não abrir.
 */
export default function Fundo({ fundo, aoEsperar, aoErro, aoAcabar }) {
  const [camadas, setCamadas] = useState([]); // { n, fundo, tipo, erro? }
  const [pendente, setPendente] = useState(null);
  const vez = useRef(0);
  const espera = useRef(null); // o mesmo que `pendente`, sem esperar o React
  const lista = useRef(camadas);
  lista.current = camadas;
  const topoVideo = ehVideo(camadas.at(-1));
  const topoEhVideo = useRef(topoVideo);
  topoEhVideo.current = topoVideo;
  const pedido = useRef(fundo);
  pedido.current = fundo;
  const avisar = useRef(aoEsperar);
  avisar.current = aoEsperar;
  const avisarErro = useRef(aoErro);
  avisarErro.current = aoErro;
  const acabou = useRef(aoAcabar);
  acabou.current = aoAcabar;

  const guardar = useCallback((f) => {
    if (espera.current === f) return;
    espera.current = f;
    setPendente(f);
    avisar.current?.(f ? chave(f) : null);
  }, []);
  const entrar = useCallback((f) => {
    const n = ++vez.current;
    setCamadas((c) => (f || c.length ? [...c, { n, fundo: f, tipo: tipoDe(f) }] : c));
  }, []);
  const soltar = useCallback(() => {
    const f = espera.current;
    if (!f) return;
    guardar(null);
    entrar(f);
  }, [guardar, entrar]);

  useEffect(() => {
    // defesa extra: a live não confia só na mesa, link que não é https é ignorado
    if (fundo?.url && !String(fundo.url).startsWith("https://")) return;
    // clicou de novo na que está esperando: entra já
    if (fundo && espera.current && chave(espera.current) === chave(fundo)) {
      guardar(null);
      return entrar(fundo);
    }
    if (fundo && deveEsperar(fundo.troca, topoEhVideo.current)) return guardar(fundo);
    guardar(null); // outra sem esperar, ou "tirar da live": o que esperava é descartado
    entrar(fundo);
  }, [fundo, guardar, entrar]);

  // o vídeo de cima saiu, deu erro ou nem é vídeo: ninguém vai avisar a volta
  useEffect(() => {
    if (espera.current && !topoVideo) soltar();
  }, [topoVideo, soltar]);

  // link sem extensão conhecida: a imagem falhou, tenta vídeo; senão a camada fica com erro
  const falhou = useCallback((n) => {
    const c = lista.current.find((x) => x.n === n);
    if (!c || c.erro) return;
    const tentarVideo = c.tipo === "talvez";
    setCamadas((cs) => cs.map((x) => (x.n !== n ? x : tentarVideo ? { ...x, tipo: "video" } : { ...x, erro: true })));
    // só avisa se é o link pedido por último (erro de um link que já saiu fica quieto)
    if (!tentarVideo && c.fundo.url && pedido.current?.url === c.fundo.url) avisarErro.current?.(ERRO_LINK);
    // abertura que não abre (arquivo sumido, link fora do ar): segue pro primeiro fundo
    if (!tentarVideo && c.fundo.vez) acabou.current?.(c.fundo);
  }, []);

  return camadas.map(({ n, fundo: f, tipo, erro }, i) => {
    // cobriu a tela: as de baixo podem sair
    const aoCobrir = () => setCamadas((c) => c.filter((x) => x.n >= n));
    if (!f) return <Camada key={n} pronta aoCobrir={aoCobrir} />;
    if (erro) return null;
    const comum = { troca: f.troca, aoCobrir, aoErro: () => falhou(n) };
    if (tipo !== "video") return f.url ? <Imagem key={n} src={f.url} {...comum} /> : <ImagemDoRpg key={n} rpg={f.rpg} arquivo={f.arquivo} {...comum} />;
    if (f.vez) {
      const src = f.url ?? urlMidia(f.rpg, f.arquivo);
      return <VideoUmaVez key={n} src={src} comSom={Boolean(f.comSom)} {...comum} aoAcabar={() => acabou.current?.(f)} />;
    }
    const aoVirar = i === camadas.length - 1 && pendente ? soltar : undefined;
    return f.url ? <VideoDoLink key={n} url={f.url} {...comum} aoVirar={aoVirar} /> : <Video key={n} rpg={f.rpg} arquivo={f.arquivo} {...comum} aoVirar={aoVirar} />;
  });
}
