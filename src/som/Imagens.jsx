import { useContext, useEffect, useRef, useState } from "react";
import { readFileBytes } from "../api";
import Icone from "../components/Icone";
import { EXTENSOES_IMAGEM, mimePara } from "../viewers/arquivos";
import { extensao, nomeBase } from "../viewers/caminhos";
import { MesaContexto } from "./Lista";

const LARGURA = 240;

/** Imagem pequena num canvas: o arquivo inteiro sai da memória logo depois de desenhar. */
function Miniatura({ rpg, arquivo }) {
  const tela = useRef(null);
  const [icone, setIcone] = useState(null); // vídeo, ou imagem que não deu pra ler
  useEffect(() => {
    const ext = extensao(arquivo);
    if (!EXTENSOES_IMAGEM.includes(ext)) return setIcone("video");
    let vivo = true;
    readFileBytes(rpg, arquivo)
      .then((b) => createImageBitmap(new Blob([b], { type: mimePara(ext) }), { resizeWidth: LARGURA, resizeQuality: "medium" }))
      .then((img) => {
        const c = tela.current;
        if (vivo && c) {
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d").drawImage(img, 0, 0);
        }
        img.close();
      })
      .catch(() => vivo && setIcone("imagem"));
    return () => {
      vivo = false;
    };
  }, [rpg, arquivo]);
  return icone ? <Icone nome={icone} /> : <canvas ref={tela} width="0" height="0" />;
}

/** Painel com a fila de imagens e vídeos da live: um clique mostra; arrastar muda a ordem. */
export default function Imagens() {
  const { rpg, mesa, pedir, mostrar, mostrarVizinha, mudarFila, mudarTransicao } = useContext(MesaContexto);
  const { fila, fundo, transicao } = mesa;
  const arrastada = useRef(null);
  const [alvo, setAlvo] = useState(null);

  function soltar(e, antesDe) {
    e.preventDefault();
    setAlvo(null);
    const a = arrastada.current;
    if (!a || a === antesDe) return;
    // pra frente, entra depois da imagem onde soltou; pra trás, antes dela
    const destino = fila.indexOf(antesDe);
    mudarFila(fila.filter((x) => x !== a).toSpliced(destino, 0, a));
  }

  return (
    <div className="painel-rolagem mesa-lista">
      <header>
        <button className="botao botao-pequeno" onClick={() => pedir("imagens")}>
          <Icone nome="mais" />
          Adicionar imagens
        </button>
        <label className="imagens-troca">
          Troca
          <select className="campo" value={transicao} onChange={(e) => mudarTransicao(Number(e.target.value))}>
            <option value="0">direta</option>
            <option value="1">suave</option>
            <option value="3">bem lenta</option>
          </select>
        </label>
        {fila.length > 1 && (
          <>
            <button className="botao botao-pequeno" onClick={() => mostrarVizinha(-1)}>
              Anterior
            </button>
            <button className="botao botao-pequeno" onClick={() => mostrarVizinha(1)}>
              Próxima
            </button>
          </>
        )}
      </header>
      {fila.length === 0 && (
        <p className="apagado">Escolha as imagens e vídeos da sessão. Depois, um clique mostra cada um na tela da live.</p>
      )}
      <ul className="imagens">
        {fila.map((a) => (
          <li
            key={a}
            className={alvo === a ? "imagem-alvo" : undefined}
            draggable
            onDragStart={(e) => {
              arrastada.current = a;
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", a);
            }}
            onDragEnd={() => {
              arrastada.current = null;
              setAlvo(null);
            }}
            onDragOver={(e) => {
              if (!arrastada.current) return;
              e.preventDefault();
              setAlvo(a);
            }}
            onDrop={(e) => soltar(e, a)}
          >
            <button className="imagem" aria-pressed={a === fundo} onClick={() => mostrar(a === fundo ? null : a)} title={a === fundo ? "Na live. Clique pra tirar" : a}>
              <span className="imagem-quadro">
                <Miniatura rpg={rpg.pasta} arquivo={a} />
              </span>
              <span className="som-nome">{nomeBase(a)}</span>
            </button>
            <button
              className="som-opcao imagem-tirar"
              onClick={() => mudarFila(fila.filter((x) => x !== a))}
              aria-label={`Tirar ${nomeBase(a)} da fila`}
              title="Tirar da fila"
            >
              <Icone nome="fechar" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
