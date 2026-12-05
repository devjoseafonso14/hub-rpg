import { useEffect, useRef, useState } from "react";
import { urlMidia } from "../api";
import { EXTENSOES_IMAGEM, useUrlArquivo } from "../viewers/arquivos";
import { extensao } from "../viewers/caminhos";

const EMENDA = 1.5; // segundos em que o fim do vídeo se mistura com o começo

/** Uma camada do fundo. Aparece aos poucos quando a imagem/vídeo está pronta e avisa quando cobriu a anterior. */
function Camada({ pronta, transicao = 1, aoCobrir, children }) {
  const tempo = { animationDuration: `${transicao}s` }; // 0 = troca direta
  return (
    <div className={pronta ? "live-camada live-pronta" : "live-camada"} style={tempo} onAnimationEnd={aoCobrir}>
      {children}
    </div>
  );
}

function Imagem({ rpg, arquivo, transicao, aoCobrir }) {
  const { url } = useUrlArquivo(rpg, arquivo, extensao(arquivo));
  const [pronta, setPronta] = useState(false);
  // só aparece depois de decodificada, senão a troca direta pisca preto
  const carregou = (e) => e.target.decode().catch(() => {}).then(() => setPronta(true));
  return (
    <Camada pronta={pronta} transicao={transicao} aoCobrir={aoCobrir}>
      {url && <img className="live-fundo" src={url} alt="" onLoad={carregou} />}
    </Camada>
  );
}

/** Vídeo em loop sem corte: dois players do mesmo arquivo; perto do fim, o outro entra por cima. */
function Video({ rpg, arquivo, transicao, aoCobrir }) {
  const [pronto, setPronto] = useState(false);
  const a = useRef(null);
  const b = useRef(null);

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
    <Camada pronta={pronto} transicao={transicao} aoCobrir={aoCobrir}>
      <video ref={a} className="live-fundo" src={src} muted playsInline preload="auto" onLoadedData={() => setPronto(true)} />
      <video ref={b} className="live-fundo" src={src} muted playsInline preload="auto" />
    </Camada>
  );
}

/** Fundo da live. Trocar de fundo também é suave: o novo aparece por cima do antigo. */
export default function Fundo({ fundo }) {
  const [camadas, setCamadas] = useState([]);
  const vez = useRef(0);

  useEffect(() => {
    const n = ++vez.current;
    setCamadas((c) => (fundo || c.length ? [...c, { n, fundo }] : c));
  }, [fundo]);

  return camadas.map(({ n, fundo: f }) => {
    // cobriu a tela: as de baixo podem sair
    const aoCobrir = () => setCamadas((c) => c.filter((x) => x.n >= n));
    if (!f) return <Camada key={n} pronta aoCobrir={aoCobrir} />;
    const Tipo = EXTENSOES_IMAGEM.includes(extensao(f.arquivo)) ? Imagem : Video;
    return <Tipo key={n} {...f} aoCobrir={aoCobrir} />;
  });
}
