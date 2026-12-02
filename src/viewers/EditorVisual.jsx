// Editor visual (estilo Word) de .md, pra quem não conhece markdown.
//
// Usa o Milkdown (ProseMirror + remark, o mesmo "motor" de markdown do viewer): a pessoa edita
// texto formatado e o que vai pro arquivo continua sendo markdown normal.
// Só carrega quando alguém clica em "Editar" (import dinâmico no MarkdownViewer).
//
// O cabeçalho (--- ... ---) fica fora do editor visual e volta intacto ao salvar.
import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Editor, defaultValueCtx, editorViewCtx, editorViewOptionsCtx, rootCtx } from "@milkdown/kit/core";
import {
  commonmark,
  imageSchema,
  insertHrCommand,
  toggleEmphasisCommand,
  toggleLinkCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  wrapInBlockquoteCommand,
  wrapInBulletListCommand,
  wrapInHeadingCommand,
  wrapInOrderedListCommand,
} from "@milkdown/kit/preset/commonmark";
import {
  addColAfterCommand,
  addRowAfterCommand,
  gfm,
  insertTableCommand,
  toggleStrikethroughCommand,
} from "@milkdown/kit/preset/gfm";
import { history, redoCommand, undoCommand } from "@milkdown/kit/plugin/history";
import { listener, listenerCtx } from "@milkdown/kit/plugin/listener";
import { deleteColumn, deleteRow, deleteTable } from "@milkdown/kit/prose/tables";
import { $view, callCommand, getMarkdown, insert, replaceAll } from "@milkdown/kit/utils";
import { getTree, readFileBytes } from "../api";
import { PedirLink } from "../components/Dialogo";
import { separarCabecalho } from "../rascunhos";
import { EXTENSOES_IMAGEM, mimePara } from "./arquivos";
import { caminhoRelativo, extensao, nomeBase, resolverLink } from "./caminhos";

/**
 * Imagens no editor: o `src` do markdown é relativo ao arquivo (../midia/mapa.png), então a
 * imagem vem do RPG pelo Rust, como no viewer. O markdown continua com o caminho original.
 */
function vistaDeImagem(rpg, caminho) {
  return $view(imageSchema.node, () => (node) => {
    const img = document.createElement("img");
    img.className = "markdown-imagem";
    img.alt = node.attrs.alt ?? "";
    if (node.attrs.title) img.title = node.attrs.title;
    let url = null;
    const alvo = resolverLink(caminho, node.attrs.src);
    const ext = alvo ? extensao(alvo) : "";
    if (alvo && EXTENSOES_IMAGEM.includes(ext)) {
      readFileBytes(rpg, alvo)
        .then((bytes) => {
          url = URL.createObjectURL(new Blob([bytes], { type: mimePara(ext) }));
          img.src = url;
        })
        .catch(() => img.classList.add("imagem-faltando"));
    } else {
      img.classList.add("imagem-faltando");
    }
    return {
      dom: img,
      ignoreMutation: () => true,
      destroy: () => url && URL.revokeObjectURL(url),
    };
  });
}

/** O que está ativo onde o cursor está (pra acender os botões). */
function estadoDaSelecao(view) {
  const { state } = view;
  const { $from, from, to, empty } = state.selection;
  const marca = (nome) => {
    const tipo = state.schema.marks[nome];
    if (!tipo) return false;
    return empty ? !!tipo.isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, tipo);
  };
  let tabela = false;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "table") tabela = true;
  return {
    negrito: marca("strong"),
    italico: marca("emphasis"),
    riscado: marca("strike_through"),
    titulo: $from.parent.type.name === "heading" ? $from.parent.attrs.level : 0,
    tabela,
  };
}

/**
 * texto: o .md inteiro (com cabeçalho). aoMudar(texto) a cada edição.
 * `ref.current.descarregar()` manda já a última edição (o aviso normal tem um atraso de 200 ms).
 */
export default function EditorVisual({ rpg, caminho, texto, aoMudar, ref }) {
  const raiz = useRef(null);
  const editor = useRef(null);
  const cabecalho = useRef("");
  const ultimo = useRef(texto); // último texto que o editor mostrou ou mandou
  // texto de referência e como o editor o escreve: voltar a ele não conta como edição
  const base = useRef(null);
  const aoMudarAtual = useRef(aoMudar);
  aoMudarAtual.current = aoMudar;
  const [ativo, setAtivo] = useState({});
  const [pedindoLink, setPedindoLink] = useState(false);

  function emitir(md) {
    if (!base.current) return;
    const novo = md === base.current.md ? base.current.texto : cabecalho.current + md;
    if (novo === ultimo.current) return;
    ultimo.current = novo;
    aoMudarAtual.current(novo);
  }

  useImperativeHandle(ref, () => ({
    descarregar: () => editor.current && emitir(editor.current.action(getMarkdown())),
  }));

  // cria o editor uma vez (o pai usa key={caminho})
  useEffect(() => {
    let vivo = true;
    let criado = null;
    // cada editor num elemento só dele: se o React montar duas vezes, um não some com o outro
    const hospedeiro = document.createElement("div");
    hospedeiro.className = "md-visual-hospedeiro";
    raiz.current.appendChild(hospedeiro);
    const [cab, corpo] = separarCabecalho(texto);
    cabecalho.current = cab;
    Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, hospedeiro);
        ctx.set(defaultValueCtx, corpo);
        ctx.update(editorViewOptionsCtx, (o) => ({
          ...o,
          attributes: { class: "markdown md-visual", spellcheck: "false" },
        }));
        const ouvir = ctx.get(listenerCtx);
        ouvir.markdownUpdated((_, md) => emitir(md));
        // os avisos chegam no meio da transação (o view ainda não tem o estado novo):
        // lê o estado no próximo quadro, e um erro aqui nunca pode quebrar a edição
        let quadro = 0;
        const acender = (c) => {
          cancelAnimationFrame(quadro);
          quadro = requestAnimationFrame(() => {
            try {
              const view = c.get(editorViewCtx);
              if (view?.state) setAtivo(estadoDaSelecao(view));
            } catch {
              /* editor já saiu */
            }
          });
        };
        ouvir.selectionUpdated(acender);
        ouvir.updated(acender);
      })
      .use(commonmark)
      .use(gfm)
      .use(history)
      .use(listener)
      .use(vistaDeImagem(rpg, caminho))
      .create()
      .then((e) => {
        if (!vivo) return e.destroy();
        criado = e;
        editor.current = e;
        base.current = { texto, md: e.action(getMarkdown()) };
        e.action((ctx) => ctx.get(editorViewCtx).focus());
      });
    return () => {
      vivo = false;
      criado?.destroy();
      hospedeiro.remove();
      editor.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // texto trocado de fora (descartar, "ficar com o do disco", edição no modo markdown)
  useEffect(() => {
    const e = editor.current;
    if (!e || texto === ultimo.current) return;
    const [cab, corpo] = separarCabecalho(texto);
    cabecalho.current = cab;
    e.action(replaceAll(corpo));
    base.current = { texto, md: e.action(getMarkdown()) };
    ultimo.current = texto;
  }, [texto]);

  /** Roda um comando do Milkdown e devolve o foco pro texto. */
  const comando = (cmd, payload) => () => {
    editor.current?.action(callCommand(cmd.key, payload));
    editor.current?.action((ctx) => ctx.get(editorViewCtx).focus());
  };
  /** Comando direto do ProseMirror (tabelas). */
  const prose = (fn) => () =>
    editor.current?.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      fn(view.state, view.dispatch);
      view.focus();
    });

  function inserirLink(alvo, rotulo) {
    const e = editor.current;
    if (!e) return;
    e.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const { empty, $from } = view.state.selection;
      // grudado numa palavra? põe um espaço antes
      const antes = $from.parent.textBetween(Math.max(0, $from.parentOffset - 1), $from.parentOffset);
      const espaco = antes && !/\s/.test(antes) ? " " : "";
      if (empty) insert(`${espaco}[${rotulo}](${alvo})`, true)(ctx);
      else callCommand(toggleLinkCommand.key, { href: alvo })(ctx);
      view.focus();
    });
  }

  const titulo = ativo.titulo ?? 0;

  return (
    <div className="md-visual-caixa">
      {/* onMouseDown: clicar num botão não tira o cursor do texto */}
      <div className="md-ferramentas" role="toolbar" aria-label="Formatação" onMouseDown={(e) => e.target.closest("button") && e.preventDefault()}>
        <Botao titulo="Desfazer (Ctrl+Z)" acao={comando(undoCommand)}>↶</Botao>
        <Botao titulo="Refazer (Ctrl+Y)" acao={comando(redoCommand)}>↷</Botao>
        <span className="md-ferramentas-sep" />
        <select
          className="md-ferramentas-select"
          value={titulo}
          aria-label="Tipo de texto"
          onChange={(e) => {
            const nivel = Number(e.target.value);
            (nivel ? comando(wrapInHeadingCommand, nivel) : comando(turnIntoTextCommand))();
          }}
        >
          <option value={0}>Texto normal</option>
          <option value={1}>Título</option>
          <option value={2}>Subtítulo</option>
          <option value={3}>Seção</option>
        </select>
        <span className="md-ferramentas-sep" />
        <Botao titulo="Negrito (Ctrl+B)" ativo={ativo.negrito} acao={comando(toggleStrongCommand)}>
          <b>N</b>
        </Botao>
        <Botao titulo="Itálico (Ctrl+I)" ativo={ativo.italico} acao={comando(toggleEmphasisCommand)}>
          <i>I</i>
        </Botao>
        <Botao titulo="Riscado" ativo={ativo.riscado} acao={comando(toggleStrikethroughCommand)}>
          <s>S</s>
        </Botao>
        <span className="md-ferramentas-sep" />
        <Botao titulo="Lista com marcadores" acao={comando(wrapInBulletListCommand)}>• Lista</Botao>
        <Botao titulo="Lista numerada" acao={comando(wrapInOrderedListCommand)}>1. Lista</Botao>
        <Botao titulo="Citação / destaque" acao={comando(wrapInBlockquoteCommand)}>❝</Botao>
        <span className="md-ferramentas-sep" />
        <Botao titulo="Inserir tabela (3 × 3)" acao={comando(insertTableCommand, { row: 3, col: 3 })}>
          ▦ Tabela
        </Botao>
        <Botao titulo="Link pra outro arquivo do RPG" acao={() => setPedindoLink(true)}>
          🔗 Link
        </Botao>
        <Botao titulo="Linha divisória" acao={comando(insertHrCommand)}>―</Botao>

        {ativo.tabela && (
          <span className="md-ferramentas-tabela" aria-label="Tabela">
            <span className="md-ferramentas-sep" />
            <Botao titulo="Nova linha abaixo" acao={comando(addRowAfterCommand)}>+ Linha</Botao>
            <Botao titulo="Nova coluna à direita" acao={comando(addColAfterCommand)}>+ Coluna</Botao>
            <Botao titulo="Apagar esta linha" acao={prose(deleteRow)}>− Linha</Botao>
            <Botao titulo="Apagar esta coluna" acao={prose(deleteColumn)}>− Coluna</Botao>
            <Botao titulo="Apagar a tabela inteira" perigo acao={prose(deleteTable)}>Apagar tabela</Botao>
          </span>
        )}
      </div>

      {separarCabecalho(texto)[0] && (
        <p className="md-visual-cabecalho">
          Este arquivo tem um cabeçalho (--- … ---) que fica igual. Pra mexer nele, use o modo Markdown.
        </p>
      )}

      <div className="md-visual-texto" ref={raiz} />

      {pedindoLink && (
        <PedirLink
          rpg={rpg}
          atual={caminho}
          carregarArvore={getTree}
          aoCancelar={() => setPedindoLink(false)}
          aoConfirmar={(destino) => {
            setPedindoLink(false);
            inserirLink(caminhoRelativo(caminho, destino), nomeBase(destino));
          }}
        />
      )}
    </div>
  );
}

function Botao({ titulo, ativo, perigo, acao, children }) {
  return (
    <button
      type="button"
      className={`md-ferramenta${ativo ? " md-ferramenta-ativa" : ""}${perigo ? " md-ferramenta-perigo" : ""}`}
      title={titulo}
      aria-label={titulo}
      aria-pressed={ativo === undefined ? undefined : !!ativo}
      onClick={acao}
    >
      {children}
    </button>
  );
}
