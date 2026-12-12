// Arte da tela pronta (portraits 2, fase 3): a imagem da tela inteira, por arranjo, por cima das
// câmeras. As cores escolhidas somem (o verde mostra o fundo da live; o rosa, as câmeras), processadas
// uma vez por imagem/cores/tolerância num canvas. Sem timer, sem animação: nada roda parado.
import { useEffect, useRef, useState } from "react";
import { Modal } from "../components/Dialogo";
import Icone from "../components/Icone";
import { escalaParaAchar } from "../ficha/acharCaixas.js";
import { mimePara, useBytes } from "../viewers/arquivos";
import { extensao, nomeBase } from "../viewers/caminhos";
import { apagarCores, hexDe } from "./chroma.js";
import EscolherArquivos from "./EscolherArquivos";
import { EXTENSOES_TOKEN, MAX_VAGAS, TOLERANCIA, limparArte } from "./portraits";
import { acharVagas } from "./vagas.js";

/** Arquivo de arte maior que isto nem é decodificado. */
export const MAX_ARTE_BYTES = 20 * 1024 * 1024;
/** Arte com cores que somem passa pelo canvas com no máximo isto de pixels (4K vira ~4 Mpx). */
const MAX_ARTE_PIXELS = 4_000_000;

/** Bytes → ImageBitmap, recusando arquivo grande demais. */
async function abrirImagem(bytes, imagem) {
  if (bytes.byteLength > MAX_ARTE_BYTES) throw new Error("A arte passa de 20 MB. Use uma imagem menor.");
  return createImageBitmap(new Blob([bytes], { type: mimePara(extensao(imagem)) }));
}

/**
 * A arte pronta pra mostrar: `{ url, erro }`. Sem cores que somem, é a própria imagem. Com cores, é
 * desenhada uma vez num canvas (reduzida a 4 Mpx, ou a `largura` px na miniatura), as cores somem e
 * vira um PNG (`toBlob`, sem travar). A URL é solta ao trocar e ao sair.
 */
export function useArteProcessada(pasta, arte, largura = 0) {
  const imagem = arte?.imagem ?? null;
  const { bytes, erro: erroLer } = useBytes(pasta, imagem);
  const [res, setRes] = useState({ url: null, erro: null });
  const cores = [arte?.fundo, arte?.vagaCor].filter(Boolean).join(",");
  const tol = arte?.tolerancia ?? TOLERANCIA;

  useEffect(() => {
    if (!imagem || erroLer) return void setRes({ url: null, erro: erroLer ? "Não deu pra abrir a arte." : null });
    if (!bytes) return;
    let vivo = true;
    let url = null;
    let canvas = null;
    (async () => {
      if (!cores) {
        if (bytes.byteLength > MAX_ARTE_BYTES) throw new Error("A arte passa de 20 MB. Use uma imagem menor.");
        url = URL.createObjectURL(new Blob([bytes], { type: mimePara(extensao(imagem)) }));
        return setRes({ url, erro: null });
      }
      const bmp = await abrirImagem(bytes, imagem);
      const k = Math.min(1, Math.sqrt(MAX_ARTE_PIXELS / (bmp.width * bmp.height)), largura ? largura / bmp.width : 1);
      canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(bmp.width * k));
      canvas.height = Math.max(1, Math.floor(bmp.height * k));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close();
      const dados = ctx.getImageData(0, 0, canvas.width, canvas.height);
      apagarCores(dados.data, cores.split(","), tol);
      ctx.putImageData(dados, 0, 0);
      const png = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
      canvas.width = 0; // solta o bitmap do canvas
      canvas.height = 0;
      if (!vivo || !png) return;
      url = URL.createObjectURL(png);
      setRes({ url, erro: null });
    })().catch((e) => vivo && setRes({ url: null, erro: e?.message?.includes("20 MB") ? e.message : "Não deu pra abrir a arte." }));
    return () => {
      vivo = false;
      if (url) URL.revokeObjectURL(url);
      if (canvas) canvas.width = 0;
    };
  }, [bytes, erroLer, imagem, cores, tol, largura]);

  return imagem ? res : { url: null, erro: null };
}

/** A arte na tela da live, tela inteira, sem pegar clique. Sem arte, nem monta. */
export function ArteDaLive({ arte }) {
  const { url } = useArteProcessada(arte.rpg, arte);
  return url ? <img className="live-arte" src={url} alt="" decoding="async" draggable={false} /> : null;
}

/** A arte na miniatura da mesa (pequena: nada de processar no tamanho cheio aqui). */
export function ArteMiniatura({ pasta, arte }) {
  const { url } = useArteProcessada(pasta, arte, 800);
  return url ? <img className="portraits-tela-arte" src={url} alt="" decoding="async" draggable={false} /> : null;
}

/**
 * "Arte da tela…" de um arranjo: escolher a imagem, clicar na cor do fundo e na dos espaços, a
 * tolerância, "Achar os espaços" (sugestões tracejadas: clique tira, "Usar estes" confirma) e tirar a
 * arte. Nada grava antes do Salvar.
 */
export function EditarArte({ pasta, arvore, arte, aoSalvar, aoCancelar }) {
  const [campos, setCampos] = useState(() => ({
    imagem: arte?.imagem ?? "",
    fundo: arte?.fundo ?? "",
    vagaCor: arte?.vagaCor ?? "",
    tolerancia: arte?.tolerancia ?? TOLERANCIA,
    vagas: arte?.vagas ?? [],
  }));
  const [escolhendo, setEscolhendo] = useState(false);
  const [pegando, setPegando] = useState(null); // null | "fundo" | "vagaCor"
  const [sugestoes, setSugestoes] = useState(null); // { lista, total } | null
  const [aviso, setAviso] = useState(null);
  const [limpos, setLimpos] = useState(false); // trocou a imagem e os espaços de antes saíram
  const [tamanho, setTamanho] = useState(null); // { w, h } da imagem original
  const tela = useRef(null); // canvas da prévia (até 2 Mpx)
  const { bytes, erro: erroLer } = useBytes(pasta, campos.imagem || null);

  // desenha a imagem uma vez no canvas da prévia (de onde saem a cor clicada e os espaços)
  useEffect(() => {
    // o seletor de arquivo desmonta o canvas: ao voltar dele, desenha de novo (as sugestões ficam)
    setAviso(null);
    if (escolhendo || !bytes || !campos.imagem) return;
    let vivo = true;
    abrirImagem(bytes, campos.imagem)
      .then((bmp) => {
        const c = tela.current;
        if (!vivo || !c) return bmp.close();
        const { w, h } = escalaParaAchar(bmp.width, bmp.height);
        c.width = w;
        c.height = h;
        c.getContext("2d", { willReadFrequently: true }).drawImage(bmp, 0, 0, w, h);
        setTamanho({ w: bmp.width, h: bmp.height });
        bmp.close();
      })
      .catch((e) => vivo && setAviso(e?.message?.includes("20 MB") ? e.message : "Não deu pra abrir essa imagem."));
    return () => {
      vivo = false;
    };
  }, [bytes, campos.imagem, escolhendo]);

  const pixels = () => {
    const c = tela.current;
    return c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
  };

  const clicar = (e) => {
    if (!pegando || !tamanho) return;
    const c = tela.current;
    const r = c.getBoundingClientRect();
    const x = Math.min(c.width - 1, Math.floor(((e.clientX - r.left) / r.width) * c.width));
    const y = Math.min(c.height - 1, Math.floor(((e.clientY - r.top) / r.height) * c.height));
    const [rr, g, b, a] = c.getContext("2d", { willReadFrequently: true }).getImageData(x, y, 1, 1).data;
    if (a < 128) return setAviso("Aí é transparente. Clique numa parte cheia da cor.");
    setAviso(null);
    setCampos({ ...campos, [pegando]: hexDe(rr, g, b) });
    setPegando(null);
  };

  const achar = () => {
    if (!tamanho) return;
    const d = pixels();
    const lista = acharVagas(d.data, d.width, d.height, { vagaCor: campos.vagaCor || undefined, tolerancia: campos.tolerancia });
    setSugestoes({ lista, total: lista.length });
  };

  const proporcao = tamanho ? tamanho.w / tamanho.h : 16 / 9;
  const fora16x9 = tamanho && Math.abs(proporcao - 16 / 9) > 0.05;
  const caixa = (v) => ({ left: `${v.x}%`, top: `${v.y}%`, width: `${v.l}%`, height: `${v.a}%` });

  if (escolhendo)
    return (
      <EscolherArquivos
        titulo="Arte da tela (a imagem da tela inteira)"
        arvore={arvore}
        extensoes={EXTENSOES_TOKEN}
        vazio="Nenhuma imagem PNG, JPG, WEBP, GIF, AVIF ou BMP neste RPG."
        aoCancelar={() => setEscolhendo(false)}
        aoConfirmar={([a]) => {
          setEscolhendo(false);
          if (a && a.caminho !== campos.imagem) {
            setLimpos(campos.vagas.length > 0);
            setCampos({ ...campos, imagem: a.caminho, vagas: [] });
            setSugestoes(null);
            setTamanho(null);
          }
        }}
      />
    );

  // uma função (não um componente): não remonta os botões a cada mudança
  const cor = (chave, rotulo, dica) => (
    <div className="portraits-imagem">
      <span>{rotulo}</span>
      {campos[chave] ? <span className="portraits-amostra" style={{ background: campos[chave] }} title={campos[chave]} /> : <span className="apagado">nenhuma</span>}
      <button type="button" className="botao botao-pequeno" aria-pressed={pegando === chave} disabled={!tamanho} onClick={() => setPegando(pegando === chave ? null : chave)} title={dica}>
        {pegando === chave ? "Clique na imagem…" : "Pegar da imagem"}
      </button>
      {campos[chave] && (
        <button type="button" className="som-opcao" onClick={() => setCampos({ ...campos, [chave]: "" })} aria-label={`Tirar: ${rotulo}`} title="Tirar">
          <Icone nome="fechar" />
        </button>
      )}
    </div>
  );

  return (
    <Modal titulo="Arte da tela" largo aoCancelar={aoCancelar}>
      <form
        className="portraits-form"
        onSubmit={(e) => {
          e.preventDefault();
          aoSalvar(limparArte({ ...campos, fundo: campos.fundo || undefined, vagaCor: campos.vagaCor || undefined }));
        }}
      >
        <p className="apagado">
          A imagem da tela inteira da live (ex.: feita no Canva). A cor do fundo some e mostra o fundo da live; a cor dos espaços some e mostra as câmeras. PNG
          com partes transparentes não precisa de cor.
        </p>
        <div className="portraits-imagem">
          <span>Imagem:</span>
          <span className="apagado">{campos.imagem ? nomeBase(campos.imagem) : "nenhuma"}</span>
          <button type="button" className="botao botao-pequeno" onClick={() => setEscolhendo(true)}>
            Escolher
          </button>
        </div>
        {erroLer && campos.imagem && <p className="aviso-erro">Arquivo não encontrado.</p>}
        {limpos && <p className="apagado">Imagem nova: os espaços da anterior foram limpos. Use "Achar os espaços" de novo.</p>}
        {aviso && <p className="aviso-erro">{aviso}</p>}
        {fora16x9 && <p className="apagado">A imagem não é 16:9: na live ela é esticada pra tela inteira.</p>}
        {campos.imagem && (
          <div className={pegando ? "portraits-arte-previa pegando" : "portraits-arte-previa"} style={{ aspectRatio: String(proporcao) }}>
            <canvas ref={tela} onClick={clicar} aria-label="Prévia da arte" />
            {campos.vagas.map((v, i) => (
              <span key={`v${i}`} className="portraits-vaga" style={caixa(v)} />
            ))}
            {sugestoes?.lista.map((v, i) => (
              <button
                key={`s${i}`}
                type="button"
                className="portraits-vaga sugestao"
                style={caixa(v)}
                title="Clique pra tirar esta sugestão"
                aria-label={`Tirar a sugestão ${i + 1}`}
                onClick={() => setSugestoes((s) => ({ ...s, lista: s.lista.filter((_, k) => k !== i) }))}
              />
            ))}
          </div>
        )}
        {cor("fundo", "Cor do fundo (some):", "Clique e depois clique no fundo da arte (ex.: o verde)")}
        {cor("vagaCor", "Cor dos espaços (some):", "Clique e depois clique num espaço de câmera (ex.: o rosa)")}
        <label>
          Tolerância da cor: {campos.tolerancia}{" "}
          <span className="apagado">(sobrou contorno em volta dos espaços? Suba a tolerância.)</span>
          <input type="range" min={0} max={60} value={campos.tolerancia} onChange={(e) => setCampos({ ...campos, tolerancia: Number(e.target.value) })} />
        </label>
        <div className="portraits-imagem">
          <button type="button" className="botao botao-pequeno" disabled={!tamanho} onClick={achar} title="Acha os espaços pela cor dos espaços (ou pelas partes transparentes)">
            Achar os espaços
          </button>
          {sugestoes && (
            <>
              <span className="apagado">
                {sugestoes.total} achado(s){sugestoes.lista.length > MAX_VAGAS ? `; só os ${MAX_VAGAS} primeiros ficam` : ""}. Clique num pra tirar.
              </span>
              <button
                type="button"
                className="botao botao-pequeno"
                disabled={!sugestoes.lista.length}
                onClick={() => {
                  setCampos({ ...campos, vagas: sugestoes.lista.slice(0, MAX_VAGAS) });
                  setLimpos(false);
                  setSugestoes(null);
                }}
              >
                Usar estes
              </button>
            </>
          )}
          {!sugestoes && campos.vagas.length > 0 && (
            <>
              <span className="apagado">{campos.vagas.length} espaço(s).</span>
              <button type="button" className="botao botao-pequeno" onClick={() => setCampos({ ...campos, vagas: [] })}>
                Limpar os espaços
              </button>
            </>
          )}
        </div>
        <div className="modal-acoes">
          {arte && (
            <button type="button" className="botao" onClick={() => aoSalvar(null)}>
              Tirar a arte
            </button>
          )}
          <button type="button" className="botao" onClick={aoCancelar}>
            Cancelar
          </button>
          {/* só salva com a imagem aberta (arquivo vazio ou que não é imagem não passa) */}
          <button type="submit" className="botao botao-principal" disabled={!campos.imagem || !tamanho}>
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}
