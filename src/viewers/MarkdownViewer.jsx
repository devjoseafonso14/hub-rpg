import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import PainelFicha from "../ficha/PainelFicha";
import { lerCampos, temCamposDeJogo } from "../ficha/campos.js";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { readFile, readRaw, writeFile } from "../api";
import BarraBusca from "../busca/BarraBusca";
import BotaoIcone from "../components/BotaoIcone";
import { useDestaqueNoElemento, useDestaques } from "../busca/destaque";
import { useVersaoArquivo } from "../mudancas";
import { lerRascunho, semCabecalho, useRascunho, useRascunhos } from "../rascunhos";
import { EXTENSOES_IMAGEM, useUrlArquivo } from "./arquivos";
import { extensao, nomeBase, resolverLink } from "./caminhos";

/**
 * Viewer de markdown (com tabelas, via remark-gfm). Relê sozinho quando o arquivo muda.
 * Links pra outros arquivos do RPG abrem num painel novo; links externos não navegam
 * (o HUB não usa a internet e a janela nunca sai do app).
 * Imagens com caminho relativo (`![mapa](../midia/mapa.png)`) vêm do próprio RPG.
 *
 * "Editar" troca pro texto cru (cabeçalho incluso). O que é digitado vira rascunho
 * (ver rascunhos.js) e só vai pro disco no "Salvar arquivo" (ou Ctrl+S no editor).
 */
// só baixa o editor visual quando alguém clica em Editar
const EditorVisual = lazy(() => import("./EditorVisual"));

const MODO_SALVO = "hub.modoEditor"; // "visual" | "markdown", lembra a escolha

export default function MarkdownViewer({ rpg, caminho, abrir, painel, faixa, aoFaixa }) {
  const versao = useVersaoArquivo(rpg, caminho);
  const [estado, setEstado] = useState({ carregando: true });
  const rascunho = useRascunho(rpg, caminho);
  // reabrir um arquivo que tem rascunho já volta editando
  const [editando, setEditando] = useState(() => !!rascunho);
  // a faixa da ficha tem rascunho no Editar: o editor de texto fica desligado (os dois nunca disputam)
  const [fichaSuja, setFichaSuja] = useState(false);

  // destaque pedido pela busca (some ao editar e volta ao "Ver")
  const destaque = useDestaques((s) => s.porPainel[painel]);
  const limparDestaque = useDestaques((s) => s.limpar);
  const artigo = useRef(null);
  const termo = !editando && destaque ? destaque.termo : null;
  const achados = useDestaqueNoElemento(
    painel ?? caminho,
    artigo,
    termo,
    `${destaque?.vez}:${versao}:${estado.carregando}:${rascunho?.texto.length}`,
  );

  useEffect(() => {
    let vivo = true;
    readFile(rpg, caminho)
      .then((a) => vivo && setEstado({ conteudo: a.conteudo, cabecalho: a.cabecalho, ordem: a.ordem, caminhos: a.caminhos }))
      .catch((e) => vivo && setEstado({ erro: String(e) }));
    return () => {
      vivo = false;
    };
  }, [rpg, caminho, versao]);

  // campos do cabeçalho do disco (não do rascunho): a faixa "Em jogo" só aparece se houver número, conta ou dado
  const temNumeros = useMemo(() => temCamposDeJogo(lerCampos(estado.cabecalho)), [estado.cabecalho]);

  if (estado.erro && !rascunho) return <ErroArquivo erro={estado.erro} caminho={caminho} />;
  if (estado.carregando) return <p className="viewer-aviso">Carregando…</p>;

  const componentes = {
    a({ href, children }) {
      const alvo = resolverLink(caminho, href);
      if (!alvo) {
        return (
          <span className="link-externo" title={href}>
            {children}
          </span>
        );
      }
      return (
        <a
          href="#"
          title={alvo}
          onClick={(e) => {
            e.preventDefault();
            abrir?.({ caminho: alvo, nome: nomeBase(alvo), extensao: extensao(alvo) });
          }}
        >
          {children}
        </a>
      );
    },
    img({ src, alt }) {
      return <ImagemMarkdown rpg={rpg} atual={caminho} src={src} alt={alt} />;
    },
  };

  return (
    <div className="md">
      {editando ? (
        <Editor rpg={rpg} caminho={caminho} versao={versao} aoVer={() => setEditando(false)} />
      ) : (
        <>
          <div className="md-barra">
            <span className="md-barra-estado">
              {rascunho && (
                <span className="etiqueta" title="Este texto ainda não foi salvo no arquivo">
                  rascunho não salvo
                </span>
              )}
            </span>
            {temNumeros && aoFaixa && (
              <BotaoIcone
                icone="escudo"
                rotulo={faixa ? "Esconder o controle" : "Controlar"}
                dica="Mexer na ficha em jogo (o arquivo só muda no Gravar na ficha)"
                aria-pressed={!!faixa}
                onClick={() => aoFaixa(!faixa)}
              />
            )}
            <BotaoIcone
              icone="editar"
              rotulo="Editar"
              dica={fichaSuja ? "Salve ou cancele o Editar da ficha antes de editar o texto" : undefined}
              disabled={fichaSuja}
              onClick={() => setEditando(true)}
            />
          </div>
          {(temNumeros || faixa === "editar" || faixa === "molde") && faixa && (
            <PainelFicha
              rpg={rpg}
              ficha={caminho}
              cabecalho={estado.cabecalho}
              ordem={estado.ordem}
              caminhos={estado.caminhos}
              modoInicial={faixa === "editar" || faixa === "molde" ? faixa : "usar"}
              aoSujo={setFichaSuja}
              aoFechar={() => aoFaixa?.(false)}
            />
          )}
          {termo && (
            <BarraBusca
              termo={termo}
              posicao={achados.total ? `${achados.atual + 1} de ${achados.total}` : "não aparece no texto formatado"}
              podeNavegar={achados.total > 1}
              aoAnterior={() => achados.ir(-1)}
              aoProximo={() => achados.ir(1)}
              aoFechar={() => limparDestaque(painel)}
            />
          )}
          <article className="markdown" ref={artigo}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={componentes}>
              {rascunho ? semCabecalho(rascunho.texto) : estado.conteudo}
            </ReactMarkdown>
          </article>
        </>
      )}
    </div>
  );
}

/**
 * Editor: visual (estilo Word) ou markdown (texto cru). Os dois mexem no mesmo rascunho.
 * Salvar só grava se o arquivo não mudou fora do HUB enquanto isso.
 */
function Editor({ rpg, caminho, versao, aoVer }) {
  const [modo, setModo] = useState(() => localStorage.getItem(MODO_SALVO) ?? "visual");
  const visual = useRef(null);
  const trocarModo = (m) => {
    visual.current?.descarregar();
    setModo(m);
    localStorage.setItem(MODO_SALVO, m);
  };
  const rascunho = useRascunho(rpg, caminho);
  const guardar = useRascunhos((s) => s.guardar);
  const descartar = useRascunhos((s) => s.descartar);
  const [disco, setDisco] = useState(null); // texto do disco agora: { texto } | { erro }
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [conflito, setConflito] = useState(false);
  const [aviso, setAviso] = useState(null);
  const campo = useRef(null);

  // relê o disco ao abrir e quando o arquivo muda (inclusive depois de salvar)
  useEffect(() => {
    let vivo = true;
    readRaw(rpg, caminho)
      .then((r) => vivo && setDisco({ texto: r.texto }))
      .catch((e) => vivo && setDisco({ erro: String(e) }));
    return () => {
      vivo = false;
    };
  }, [rpg, caminho, versao]);

  useEffect(() => {
    if (disco?.texto !== undefined) campo.current?.focus({ preventScroll: true });
  }, [disco?.texto === undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 2500);
    return () => clearTimeout(t);
  }, [aviso]);

  const original = rascunho?.original ?? disco?.texto;
  const texto = rascunho?.texto ?? disco?.texto ?? "";
  // o arquivo mudou no disco depois que o rascunho começou
  const mudouPorFora = !!rascunho && disco?.texto !== undefined && disco.texto !== rascunho.original;

  async function salvar(base) {
    if (salvando) return;
    visual.current?.descarregar(); // a última digitação do editor visual ainda pode estar a caminho
    const atual = lerRascunho(rpg, caminho);
    if (!atual) return;
    setSalvando(true);
    setErro(null);
    try {
      await writeFile(rpg, caminho, atual.texto, base ?? atual.original);
      setDisco({ texto: atual.texto });
      descartar(rpg, caminho);
      setConflito(false);
      setAviso("Arquivo salvo");
    } catch (e) {
      const msg = String(e);
      if (msg.startsWith("conflito")) setConflito(true);
      else setErro(`Não deu pra salvar: ${msg}`);
    } finally {
      setSalvando(false);
    }
  }

  // Ctrl+S dentro do editor salva o arquivo (e não o layout)
  function teclas(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      e.stopPropagation();
      if (mudouPorFora) setConflito(true);
      else salvar();
    }
  }

  /** Grava o meu texto por cima do que está no disco agora. */
  async function sobrescrever() {
    try {
      const { texto: atual } = await readRaw(rpg, caminho);
      await salvar(atual);
    } catch (e) {
      setErro(`Não deu pra salvar: ${e}`);
    }
  }

  if (disco?.erro && !rascunho) return <ErroArquivo erro={disco.erro} caminho={caminho} />;

  return (
    <div className="md-editando" onKeyDown={teclas}>
      <div className="md-barra">
        <span className="md-modo" role="group" aria-label="Jeito de editar">
          <button aria-pressed={modo === "visual"} onClick={() => trocarModo("visual")} title="Editar com botões, como num editor de texto">
            Visual
          </button>
          <button aria-pressed={modo === "markdown"} onClick={() => trocarModo("markdown")} title="Editar o texto cru (markdown)">
            Markdown
          </button>
        </span>
        <span className="md-barra-estado">
          {rascunho && <span className="etiqueta">não salvo</span>}
          {aviso && <span className="barra-aviso" role="status">{aviso}</span>}
        </span>
        <button
          className="botao botao-pequeno"
          onClick={() => {
            visual.current?.descarregar();
            aoVer();
          }}
          title="Ver formatado"
        >
          Ver
        </button>
        {rascunho && (
          <button className="botao botao-pequeno" onClick={() => descartar(rpg, caminho)}>
            Descartar
          </button>
        )}
        <button
          className="botao botao-pequeno botao-principal"
          onMouseDown={() => visual.current?.descarregar()}
          onClick={() => salvar()}
          disabled={!rascunho || salvando}
          title="Ctrl+S"
        >
          {salvando ? "Salvando…" : "Salvar arquivo"}
        </button>
      </div>

      {((conflito && rascunho) || mudouPorFora) && (
        <div className="md-conflito" role="alert">
          <p>
            <strong>O arquivo mudou fora do HUB</strong> enquanto você editava (em outro editor, por
            exemplo). Salvar agora apagaria essa outra mudança.
          </p>
          <div className="md-conflito-acoes">
            <button className="botao botao-pequeno" onClick={() => descartar(rpg, caminho)}>
              Ficar com o do disco
            </button>
            <button className="botao botao-pequeno botao-perigo" onClick={sobrescrever}>
              Gravar o meu por cima
            </button>
          </div>
        </div>
      )}
      {erro && <p className="aviso-erro md-erro">{erro}</p>}

      {disco === null ? (
        <p className="viewer-aviso">Carregando…</p>
      ) : modo === "visual" ? (
        <Suspense fallback={<p className="viewer-aviso">Abrindo o editor…</p>}>
          <EditorVisual
            key={caminho}
            ref={visual}
            rpg={rpg}
            caminho={caminho}
            texto={texto}
            aoMudar={(novo) => original !== undefined && guardar(rpg, caminho, novo, original)}
          />
        </Suspense>
      ) : (
        <textarea
          ref={campo}
          className="md-editor"
          value={texto}
          spellCheck={false}
          aria-label={`Texto de ${caminho}`}
          onChange={(e) => original !== undefined && guardar(rpg, caminho, e.target.value, original)}
        />
      )}
    </div>
  );
}

/** Imagem dentro do markdown: só do próprio RPG (nada da internet). */
function ImagemMarkdown({ rpg, atual, src, alt }) {
  const alvo = resolverLink(atual, src);
  const ext = alvo ? extensao(alvo) : "";
  const valida = alvo && EXTENSOES_IMAGEM.includes(ext);
  const { url, erro } = useUrlArquivo(rpg, valida ? alvo : null, ext);

  if (!valida || erro) {
    return (
      <span className="imagem-pendente" title={erro ?? src}>
        [imagem{alt ? `: ${alt}` : ""}{erro ? " não encontrada" : ""}]
      </span>
    );
  }
  if (!url) return <span className="imagem-pendente">[carregando imagem…]</span>;
  return <img className="markdown-imagem" src={url} alt={alt ?? ""} />;
}

export function ErroArquivo({ erro, caminho }) {
  const sumiu = erro.startsWith("não encontrado");
  return (
    <div className="viewer-aviso">
      <p className="viewer-aviso-titulo">
        {sumiu ? "Arquivo não encontrado" : "Não deu pra abrir este arquivo"}
      </p>
      <p>
        <code>{caminho}</code>
      </p>
      {sumiu ? (
        <p className="apagado">Ele foi movido, renomeado ou apagado. Feche este painel ou arraste outro.</p>
      ) : (
        <p className="apagado">{erro}</p>
      )}
    </div>
  );
}
