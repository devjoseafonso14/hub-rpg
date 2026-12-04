// Editor de .docx: a pessoa edita o texto como no Word, e só os parágrafos mudados são escritos
// de novo no arquivo (ver src/docx/modelo.js). Imagem, caixa de texto e afins aparecem, mas fixos.
// Só carrega quando alguém clica em "Editar" num .docx.
import { useEffect, useRef, useState } from "react";
import { baseKeymap, splitBlockAs } from "@milkdown/kit/prose/commands";
import { history, redo, undo } from "@milkdown/kit/prose/history";
import { keymap } from "@milkdown/kit/prose/keymap";
import { Fragment, Slice } from "@milkdown/kit/prose/model";
import { EditorState, Plugin, Selection, TextSelection } from "@milkdown/kit/prose/state";
import { EditorView } from "@milkdown/kit/prose/view";
import { readFileBytes, writeDocx } from "../api";
import { cssDoTexto, juntarCss, trocarNoTexto } from "../docx/estilo";
import { abrirDocx, comEstilo, gerarDocx, schema } from "../docx/modelo";
import { lerRascunho, useRascunho, useRascunhos } from "../rascunhos";

const { formato } = schema.marks;
const { quebra } = schema.nodes;
const FIXOS = ["peca", "fixo", "tabela", "celula"];

function iguais(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

// ---------- o que não pode sumir (imagens, tabelas...) ----------

function fixosDe(doc) {
  let s = "";
  doc.descendants((n) => {
    if (FIXOS.includes(n.type.name)) s += `${n.type.name[0]}${n.attrs.id} `;
    else if (n.type.name === "linha") s += "/";
  });
  return s;
}

/** Recusa a mudança que apagaria (ou repetiria) um item fixo. */
function protecao(avisar) {
  return new Plugin({
    filterTransaction(tr, estado) {
      if (!tr.docChanged) return true;
      let pegou = false;
      tr.steps.forEach((passo, i) =>
        passo.getMap().forEach((de, ate) => {
          if (ate > de) tr.docs[i].nodesBetween(de, ate, (n) => void (pegou ||= FIXOS.includes(n.type.name)));
        }),
      );
      if (!pegou || fixosDe(estado.doc) === fixosDe(tr.doc)) return true;
      avisar();
      return false;
    },
  });
}

// ---------- comandos ----------

const rprDe = (marcas) => formato.isInSet(marcas)?.attrs.rpr ?? "";

const FORMATOS = {
  negrito: { tag: "b", liga: "<w:b/>", desliga: '<w:b w:val="0"/>', css: "font-weight", tem: (v) => Number(v) >= 600 },
  italico: { tag: "i", liga: "<w:i/>", desliga: '<w:i w:val="0"/>', css: "font-style", tem: (v) => v === "italic" },
  sublinhado: { tag: "u", liga: '<w:u w:val="single"/>', desliga: '<w:u w:val="none"/>', css: "text-decoration", tem: (v) => /underline/.test(v ?? "") },
  riscado: { tag: "strike", liga: "<w:strike/>", desliga: '<w:strike w:val="0"/>', css: "text-decoration", tem: (v) => /line-through/.test(v ?? "") },
};

const cssDoEstilo = (base, p) => base.estilos.porId[p.attrs.estilo ?? base.estilos.padrao]?.css ?? {};
const temFormato = (base, f, marcas, p) => f.tem(cssDoTexto(rprDe(marcas))[f.css] ?? cssDoEstilo(base, p)[f.css]);

function ativoNaSelecao(base, f, estado) {
  const { empty, $from, from, to } = estado.selection;
  if (empty) return temFormato(base, f, estado.storedMarks ?? $from.marks(), $from.parent);
  let todos = true;
  let algum = false;
  estado.doc.nodesBetween(from, to, (n, _, pai) => {
    if (!n.isText) return;
    algum = true;
    todos &&= temFormato(base, f, n.marks, pai);
  });
  return algum && todos;
}

const alternar = (base, f) => (estado, dispatch) => {
  const ligar = !ativoNaSelecao(base, f, estado);
  const novas = (marcas, p) => {
    const precisa = ligar || f.tem(cssDoEstilo(base, p)[f.css]);
    const rpr = trocarNoTexto(rprDe(marcas), f.tag, precisa ? (ligar ? f.liga : f.desliga) : "");
    return rpr ? formato.create({ rpr }).addToSet(marcas) : formato.removeFromSet(marcas);
  };
  return mudarMarcas(estado, dispatch, novas);
};

/** Volta o texto pra aparência do estilo do parágrafo. */
const limparFormato = (estado, dispatch) => mudarMarcas(estado, dispatch, (m) => formato.removeFromSet(m));

function mudarMarcas(estado, dispatch, novas) {
  const { empty, $from, from, to } = estado.selection;
  const tr = estado.tr;
  if (empty) tr.setStoredMarks(novas(estado.storedMarks ?? $from.marks(), $from.parent));
  else
    estado.doc.nodesBetween(from, to, (n, pos, pai) => {
      if (!n.isText) return;
      const [a, b] = [Math.max(from, pos), Math.min(to, pos + n.nodeSize)];
      const m = formato.isInSet(novas(n.marks, pai));
      if (m) tr.addMark(a, b, m);
      else tr.removeMark(a, b, formato);
    });
  dispatch?.(tr);
  return true;
}

const trocarEstilo = (base, estilo) => (estado, dispatch) => {
  const tr = estado.tr;
  const { from, to } = estado.selection;
  estado.doc.nodesBetween(from, to, (n, pos) => {
    if (n.type.name === "paragrafo") tr.setNodeMarkup(pos, null, comEstilo(base, n.attrs, estilo));
  });
  dispatch?.(tr);
  return true;
};

function sairDaLista(estado, dispatch) {
  const { $from, empty } = estado.selection;
  if (!empty || !$from.parent.attrs.lista) return false;
  dispatch?.(estado.tr.setNodeMarkup($from.before(), null, { ...$from.parent.attrs, lista: null }));
  return true;
}

// o parágrafo novo continua com o estilo (e a lista) do anterior
const dividir = splitBlockAs((n) => ({ type: n.type, attrs: n.attrs }));

const enter = (base) => (estado, dispatch, view) => {
  const { $from, $to, empty } = estado.selection;
  if (empty && !$from.parent.content.size && sairDaLista(estado, dispatch)) return true;
  // depois de um título vem texto normal, como no Word
  const { padrao, porId } = base.estilos;
  const atual = $from.parent.attrs?.estilo ?? padrao;
  const proximo = porId[atual]?.proximo;
  if (empty && $to.parentOffset === $to.parent.content.size && $to.parentOffset && proximo && proximo !== atual) {
    const attrs = comEstilo(base, { id: null }, proximo === padrao ? null : proximo);
    const tr = estado.tr.insert($from.after(), schema.nodes.paragrafo.create(attrs));
    tr.setSelection(TextSelection.create(tr.doc, $from.after() + 1)).scrollIntoView();
    dispatch?.(tr);
    return true;
  }
  return dividir(estado, dispatch && ((tr) => {
    const marcas = estado.storedMarks ?? ($to.parentOffset ? $from.marks() : null);
    if (marcas) tr.ensureMarks(marcas);
    dispatch(tr);
  }), view);
};

const inserir = (conteudo) => (estado, dispatch) => {
  dispatch?.(
    (typeof conteudo === "string"
      ? estado.tr.insertText(conteudo)
      : estado.tr.replaceSelectionWith(conteudo.create())
    ).scrollIntoView(),
  );
  return true;
};

function plugins(base, avisar) {
  const f = (nome) => alternar(base, FORMATOS[nome]);
  return [
    history(),
    keymap({
      "Mod-z": undo,
      "Mod-y": redo,
      "Mod-Shift-z": redo,
      "Mod-b": f("negrito"),
      "Mod-i": f("italico"),
      "Mod-u": f("sublinhado"),
      Enter: enter(base),
      "Shift-Enter": inserir(quebra),
      Tab: inserir("\t"),
      Backspace: (e, d) => e.selection.$from.parentOffset === 0 && sairDaLista(e, d),
    }),
    keymap(baseKeymap),
    protecao(avisar),
  ];
}

// ---------- nomes dos estilos ----------

const NOMES = { normal: "Texto normal", title: "Título do documento", subtitle: "Subtítulo", quote: "Citação", "list paragraph": "Item de lista" };
const nomeDoEstilo = (nome) => {
  const n = nome.toLowerCase();
  const t = n.match(/^heading (\d)$/);
  return t ? `Título ${t[1]}` : (NOMES[n] ?? nome);
};

/** Estilos pro menu: o normal, os títulos e os que o documento já usa. */
function estilosDoMenu(base) {
  const usados = new Set();
  base.doc.descendants((n) => void (n.attrs.estilo && usados.add(n.attrs.estilo)));
  const { padrao, porId } = base.estilos;
  return Object.values(porId)
    .filter((e) => e.id === padrao || usados.has(e.id) || /^(heading [1-4]|title|subtitle)$/i.test(e.nome))
    .map((e) => ({ id: e.id, nome: nomeDoEstilo(e.nome) }))
    .sort((a, b) => (b.id === padrao) - (a.id === padrao) || a.nome.localeCompare(b.nome));
}

// ---------- tela ----------

/** bytes = o arquivo no disco agora. aoVer() volta pra visualização. */
export default function EditorDocx({ rpg, caminho, bytes, aoVer }) {
  const rascunho = useRascunho(rpg, caminho);
  const guardar = useRascunhos((s) => s.guardar);
  const descartar = useRascunhos((s) => s.descartar);
  const [disco, setDisco] = useState(bytes);
  // o documento de referência: { doc, base }. Com rascunho, é o que estava no disco quando ele começou
  const [aberto, setAberto] = useState(() => {
    const r = lerRascunho(rpg, caminho);
    return r ? { doc: r.original, base: r.base } : null;
  });
  const [erro, setErro] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [dica, setDica] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [conflito, setConflito] = useState(false);
  const [ativo, setAtivo] = useState({});
  const raiz = useRef(null);
  const view = useRef(null);
  const abertoAtual = useRef(aberto);
  abertoAtual.current = aberto;

  useEffect(() => setDisco(bytes), [bytes]);

  // sem rascunho, acompanha o disco
  const temRascunho = !!rascunho;
  useEffect(() => {
    if (temRascunho || iguais(abertoAtual.current?.base.bytes, disco)) return;
    let vivo = true;
    abrirDocx(disco)
      .then((a) => vivo && !lerRascunho(rpg, caminho) && (setAberto(a), setErro(null)))
      .catch((e) => vivo && setErro(`Não dá pra editar este documento aqui: ${e.message}. Use o Word.`));
    return () => {
      vivo = false;
    };
  }, [disco, temRascunho, rpg, caminho]);

  const [mudouPorFora, setMudou] = useState(false);
  useEffect(() => setMudou(!!rascunho && !iguais(rascunho.base.bytes, disco)), [temRascunho, disco]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!aviso && !dica) return;
    const t = setTimeout(() => (setAviso(null), setDica(null)), 3500);
    return () => clearTimeout(t);
  }, [aviso, dica]);

  // cria a folha uma vez e troca o documento dela quando a referência muda (abrir, salvar, descartar)
  useEffect(() => {
    if (!aberto) return;
    const doc = lerRascunho(rpg, caminho)?.texto ?? aberto.doc;
    const { base } = aberto;
    const protegido = () => setTimeout(() => setDica("Nesse trecho tem imagem, tabela ou outro item que fica como está. Selecione só o texto."));
    let estado = EditorState.create({ doc, plugins: plugins(base, protegido) });
    const antes = view.current;
    if (antes) {
      const pos = Math.min(antes.state.selection.head, doc.content.size);
      estado = estado.apply(estado.tr.setSelection(Selection.near(doc.resolve(pos))));
      antes.updateState(estado);
      acender();
      return;
    }
    view.current = new EditorView(raiz.current, {
      state: estado,
      attributes: { class: "docx-folha", spellcheck: "false", "aria-label": `Texto de ${caminho}` },
      dispatchTransaction(tr) {
        const novo = this.state.apply(tr);
        if (novo === this.state) return;
        this.updateState(novo);
        const { base: b, doc: original } = abertoAtual.current;
        if (tr.docChanged) guardar(rpg, caminho, novo.doc.eq(original) ? original : novo.doc, original, b);
        acender();
      },
      // colar entra como texto simples, com a aparência de onde o cursor está
      handlePaste(v, e) {
        const texto = e.clipboardData?.getData("text/plain");
        if (texto) v.pasteText(texto, e);
        return true;
      },
      clipboardTextParser(texto, $onde) {
        const marcas = $onde.marks();
        const linhas = texto.replace(/\r\n?/g, "\n").split("\n");
        const attrs = $onde.parent.type.name === "paragrafo" ? $onde.parent.attrs : null;
        return new Slice(
          Fragment.from(linhas.map((l) => schema.nodes.paragrafo.create(attrs, l ? schema.text(l, marcas) : null))),
          1,
          1,
        );
      },
      handleDrop: () => true,
      handleDOMEvents: { dragstart: (_, e) => (e.preventDefault(), true) },
    });
    view.current.focus();
    acender();
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => (view.current?.destroy(), (view.current = null)), []);

  // o rascunho mudou em outro painel do mesmo arquivo, ou foi descartado
  const texto = rascunho?.texto ?? aberto?.doc;
  useEffect(() => {
    const v = view.current;
    if (!v || !texto || !aberto || v.state.doc === texto || v.state.doc.eq(texto)) return;
    if (rascunho && rascunho.base !== aberto.base) setAberto({ doc: rascunho.original, base: rascunho.base });
    else setAberto({ ...aberto });
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  function acender() {
    const v = view.current;
    const base = abertoAtual.current?.base;
    if (!v || !base) return;
    const p = v.state.selection.$from.parent;
    const novo = { estilo: p.attrs.estilo ?? base.estilos.padrao ?? "" };
    for (const [nome, f] of Object.entries(FORMATOS)) novo[nome] = ativoNaSelecao(base, f, v.state);
    setAtivo((a) => (Object.keys(novo).every((k) => a[k] === novo[k]) ? a : novo));
  }

  const comando = (fn) => () => {
    const v = view.current;
    if (!v || salvando) return;
    fn(v.state, v.dispatch);
    v.focus();
  };

  async function salvar(porCima) {
    const r = lerRascunho(rpg, caminho);
    if (!r || salvando) return;
    setSalvando(true);
    setErro(null);
    view.current?.setProps({ editable: () => false });
    try {
      const { bytes: novo, aberto: relido } = await gerarDocx(r.base, r.texto);
      await writeDocx(rpg, caminho, novo, porCima ?? r.base.bytes);
      descartar(rpg, caminho);
      setDisco(novo);
      setAberto(relido ?? { doc: r.original, base: r.base });
      setConflito(false);
      setAviso("Arquivo salvo");
    } catch (e) {
      const msg = e?.message ?? String(e);
      if (msg.startsWith("conflito")) setConflito(true);
      else setErro(`Não deu pra salvar: ${msg}`);
    } finally {
      setSalvando(false);
      view.current?.setProps({ editable: () => true });
    }
  }

  async function sobrescrever() {
    try {
      await salvar(new Uint8Array(await readFileBytes(rpg, caminho)));
    } catch (e) {
      setErro(`Não deu pra salvar: ${e}`);
    }
  }

  function teclas(e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      e.stopPropagation();
      if (mudouPorFora) setConflito(true);
      else salvar();
    }
  }

  const estilos = aberto ? (aberto.base.menu ??= estilosDoMenu(aberto.base)) : [];
  const botoes = [
    ["negrito", "Negrito (Ctrl+B)", <b>N</b>],
    ["italico", "Itálico (Ctrl+I)", <i>I</i>],
    ["sublinhado", "Sublinhado (Ctrl+U)", <u>S</u>],
    ["riscado", "Riscado", <s>R</s>],
  ];

  return (
    <div className="md-editando" onKeyDown={teclas}>
      <div className="md-barra">
        <span className="md-barra-estado">
          {rascunho && <span className="etiqueta">não salvo</span>}
          {aviso && <span className="barra-aviso" role="status">{aviso}</span>}
        </span>
        <button className="botao botao-pequeno" onClick={aoVer} title="Ver o documento como no Word">
          Ver
        </button>
        {rascunho && (
          <button className="botao botao-pequeno" onClick={() => descartar(rpg, caminho)} disabled={salvando}>
            Descartar
          </button>
        )}
        <button
          className="botao botao-pequeno botao-principal"
          onClick={() => salvar()}
          disabled={!rascunho || salvando}
          title="Ctrl+S"
        >
          {salvando ? "Salvando…" : "Salvar arquivo"}
        </button>
      </div>

      {rascunho && (conflito || mudouPorFora) && (
        <div className="md-conflito" role="alert">
          <p>
            <strong>O arquivo mudou fora do HUB</strong> enquanto você editava (no Word, por exemplo).
            Salvar agora apagaria essa outra mudança.
          </p>
          <div className="md-conflito-acoes">
            <button className="botao botao-pequeno" onClick={() => (descartar(rpg, caminho), setConflito(false))}>
              Ficar com o do disco
            </button>
            <button className="botao botao-pequeno botao-perigo" onClick={sobrescrever}>
              Gravar o meu por cima
            </button>
          </div>
        </div>
      )}
      {erro && <p className="aviso-erro md-erro">{erro}</p>}

      {aberto && (
        <div
          className="md-ferramentas"
          role="toolbar"
          aria-label="Formatação"
          onMouseDown={(e) => e.target.closest("button") && e.preventDefault()}
        >
          <Botao titulo="Desfazer (Ctrl+Z)" acao={comando(undo)}>↶</Botao>
          <Botao titulo="Refazer (Ctrl+Y)" acao={comando(redo)}>↷</Botao>
          <span className="md-ferramentas-sep" />
          {estilos.length > 1 && (
            <>
              <select
                className="md-ferramentas-select"
                aria-label="Estilo do parágrafo"
                value={ativo.estilo}
                onChange={(e) =>
                  comando(trocarEstilo(aberto.base, e.target.value === aberto.base.estilos.padrao ? null : e.target.value))()
                }
              >
                {estilos.map((e) => (
                  <option key={e.id} value={e.id}>{e.nome}</option>
                ))}
              </select>
              <span className="md-ferramentas-sep" />
            </>
          )}
          {botoes.map(([nome, titulo, letra]) => (
            <Botao key={nome} titulo={titulo} ativo={!!ativo[nome]} acao={comando((e, d) => alternar(aberto.base, FORMATOS[nome])(e, d))}>
              {letra}
            </Botao>
          ))}
          <Botao titulo="Tirar a formatação do texto selecionado" acao={comando(limparFormato)}>Limpar</Botao>
        </div>
      )}

      {dica && <p className="md-visual-cabecalho" role="status">{dica}</p>}

      {!aberto && !erro && <p className="viewer-aviso">Abrindo o editor…</p>}
      <div className="docx-mesa" ref={raiz} hidden={!aberto} style={estiloDaMesa(aberto?.base)} />
    </div>
  );
}

function estiloDaMesa(base) {
  if (!base) return undefined;
  const css = juntarCss(base.estilos.base);
  return {
    "--docx-fonte": css.match(/font-family:([^;]+)/)?.[1],
    "--docx-tamanho": css.match(/font-size:([^;]+)/)?.[1],
  };
}

function Botao({ titulo, ativo, acao, children }) {
  return (
    <button
      type="button"
      className={`md-ferramenta${ativo ? " md-ferramenta-ativa" : ""}`}
      title={titulo}
      aria-label={titulo}
      aria-pressed={ativo}
      onClick={acao}
    >
      {children}
    </button>
  );
}
