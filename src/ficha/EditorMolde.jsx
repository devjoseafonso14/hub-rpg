import { useContext, useEffect, useRef, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { ArvoreContexto } from "./arvoreContexto.js";
import { FundoDaFolha } from "./FichaNoMolde.jsx";
import { LIM, caixaDoArrasto, ehPdf, emPorcento, fundoServe, moverCaixa, redimensionar } from "./moldes.js";
import { contarPaginas } from "./PaginaPdf.jsx";

/** As imagens e PDFs do RPG que servem de fundo de folha (da árvore da lateral). */
export function fundosDaArvore(nos, out = []) {
  for (const no of nos ?? []) {
    if (no.tipo === "pasta") fundosDaArvore(no.filhos, out);
    else if (fundoServe(no.caminho)) out.push(no.caminho);
  }
  return out;
}

/** Escolher o fundo de uma folha: imagem ou PDF do RPG (lista da árvore). */
export function EscolherFundo({ valor, aoMudar, rotulo = "Imagem ou PDF" }) {
  const arvore = useContext(ArvoreContexto);
  const imagens = fundosDaArvore(arvore);
  return (
    <select className="campo campo-pequeno" aria-label={rotulo} value={valor} onChange={(e) => aoMudar(e.target.value)}>
      <option value="">{imagens.length ? "imagem ou PDF…" : "(o RPG não tem PNG/JPG/PDF)"}</option>
      {imagens.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

/** "Página" de um PDF: de 1 ao número de páginas (contado uma vez ao escolher o PDF). */
export function EscolherPagina({ rpg, arquivo, valor, aoMudar }) {
  const [total, setTotal] = useState(null); // número | { erro }
  useEffect(() => {
    if (!ehPdf(arquivo)) return;
    let vivo = true;
    setTotal(null);
    contarPaginas(rpg, arquivo).then(
      (n) => vivo && setTotal(n),
      (e) => vivo && setTotal({ erro: String(e?.message ?? e) }),
    );
    return () => {
      vivo = false;
    };
  }, [rpg, arquivo]);
  if (!ehPdf(arquivo)) return null;
  if (total === null) return <span className="apagado">contando as páginas…</span>;
  if (typeof total !== "number") return <span className="ficha-texto-aviso">{total.erro}</span>;
  const n = Math.min(total, LIM.pagina);
  return (
    <label className="apagado">
      Página{" "}
      <select className="campo campo-pequeno" value={valor} onChange={(e) => aoMudar(Number(e.target.value))}>
        {valor > n && <option value={valor}>{valor} (o PDF não tem)</option>}
        {Array.from({ length: n }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            {i + 1}
          </option>
        ))}
      </select>
    </label>
  );
}

const lugar = (c) => ({ left: `${c.x}%`, top: `${c.y}%`, width: `${c.l}%`, height: `${c.a}%` });

/**
 * Editor de caixas de um molde (fase B). Mexe só no rascunho (`molde`/`setMolde`); o arquivo só muda
 * no Salvar da faixa. Arrastar no vazio cria uma caixa; arrastar a caixa move; o canto muda o tamanho;
 * setas movem 0,5% e Delete tira. Os ouvintes de ponteiro só existem durante o arrasto.
 */
export default function EditorMolde({ rpg, molde, setMolde, campos }) {
  const [sel, setSel] = useState(null); // { f, k } da caixa escolhida
  const [nova, setNova] = useState(null); // { f, caixa } esperando o campo
  const [folhaNova, setFolhaNova] = useState("");
  const [paginaNova, setPaginaNova] = useState(1);
  const mudarPagina = (f, pagina) => setMolde({ ...molde, folhas: molde.folhas.map((x, i) => (i === f ? { ...x, pagina } : x)) });
  const opcoes = campos.lista.filter((n) => n.tipo !== "grupo").map((n) => n.caminho);

  const mudarCaixas = (f, fn) => setMolde({ ...molde, folhas: molde.folhas.map((x, i) => (i === f ? { ...x, caixas: fn(x.caixas) } : x)) });
  const caixaSel = sel && molde.folhas[sel.f]?.caixas[sel.k];

  function tirarSel() {
    if (!caixaSel) return;
    mudarCaixas(sel.f, (cs) => cs.filter((_, i) => i !== sel.k));
    setSel(null);
  }

  return (
    <div className="molde-editor">
      <p className="apagado">
        Arraste na imagem pra criar uma caixa e escolha o campo. Arraste a caixa pra mover, o canto pra mudar o tamanho; setas movem e Delete tira.
      </p>
      {molde.folhas.map((folha, f) => (
        <div key={`${f}:${folha.arquivo}:${folha.pagina}`}>
          {(molde.folhas.length > 1 || ehPdf(folha.arquivo)) && (
            <div className="ficha-adicionar">
              <span className="apagado">
                Folha {f + 1}: {folha.arquivo}
              </span>
              <EscolherPagina rpg={rpg} arquivo={folha.arquivo} valor={folha.pagina} aoMudar={(p) => (setSel(null), setNova(null), mudarPagina(f, p))} />
              {molde.folhas.length > 1 && (
              <button
                className="botao botao-pequeno"
                onClick={() => (setSel(null), setNova(null), setMolde({ ...molde, folhas: molde.folhas.filter((_, i) => i !== f) }))}
              >
                Tirar a folha
              </button>
              )}
            </div>
          )}
          <FolhaEditar
            rpg={rpg}
            folha={folha}
            sel={sel?.f === f ? sel.k : null}
            nova={nova?.f === f ? nova.caixa : null}
            aoEscolher={(k) => (setNova(null), setSel(k === null ? null : { f, k }))}
            aoCriar={(caixa) => (setSel(null), setNova({ f, caixa }))}
            aoMudarCaixa={(k, c) => mudarCaixas(f, (cs) => cs.map((x, i) => (i === k ? c : x)))}
            aoTirar={tirarSel}
          />
        </div>
      ))}

      {nova && (
        <div className="ficha-adicionar">
          Caixa nova:
          <EscolherCampo
            opcoes={opcoes}
            valor=""
            aoMudar={(campo) => {
              if (!campo) return;
              if (molde.folhas[nova.f].caixas.length >= LIM.caixas) return setNova(null);
              mudarCaixas(nova.f, (cs) => [...cs, { campo, ...nova.caixa }]);
              setSel({ f: nova.f, k: molde.folhas[nova.f].caixas.length });
              setNova(null);
            }}
          />
          <button className="botao botao-pequeno" onClick={() => setNova(null)}>
            Cancelar
          </button>
        </div>
      )}
      {caixaSel && (
        <div className="ficha-adicionar">
          Caixa:
          <EscolherCampo opcoes={opcoes} valor={caixaSel.campo} aoMudar={(campo) => campo && mudarCaixas(sel.f, (cs) => cs.map((x, i) => (i === sel.k ? { ...x, campo } : x)))} />
          {!campos.porCaminho.has(caixaSel.campo) && <span className="ficha-texto-aviso">esta ficha não tem esse campo</span>}
          <BotaoIcone icone="lixeira" rotulo="Tirar a caixa" onClick={tirarSel} />
        </div>
      )}
      {molde.folhas.length < LIM.folhas && (
        <div className="ficha-adicionar">
          <EscolherFundo valor={folhaNova} aoMudar={(v) => (setFolhaNova(v), setPaginaNova(1))} rotulo="Fundo da folha nova" />
          <EscolherPagina rpg={rpg} arquivo={folhaNova} valor={paginaNova} aoMudar={setPaginaNova} />
          <button
            className="botao botao-pequeno"
            disabled={!folhaNova}
            onClick={() => (setMolde({ ...molde, folhas: [...molde.folhas, { arquivo: folhaNova, pagina: paginaNova, caixas: [] }] }), setFolhaNova(""), setPaginaNova(1))}
          >
            + folha
          </button>
        </div>
      )}
    </div>
  );
}

/** Campo da caixa: os da ficha aberta, ou um caminho digitado (o molde serve pra várias fichas). */
function EscolherCampo({ opcoes, valor, aoMudar }) {
  const [livre, setLivre] = useState(null);
  if (livre !== null)
    return (
      <form className="ficha-adicionar" onSubmit={(e) => (e.preventDefault(), livre.trim() && aoMudar(livre.trim()), setLivre(null))}>
        <input className="campo campo-pequeno" autoFocus aria-label="Caminho do campo" placeholder="grupo.campo" maxLength={LIM.campo} value={livre} onChange={(e) => setLivre(e.target.value)} />
        <button className="botao botao-pequeno" type="submit">
          Usar
        </button>
      </form>
    );
  return (
    <select className="campo campo-pequeno" aria-label="Campo da caixa" value={valor} onChange={(e) => (e.target.value === "\u0000" ? setLivre(valor) : aoMudar(e.target.value))}>
      <option value="">campo…</option>
      {valor && !opcoes.includes(valor) && <option value={valor}>{valor.replaceAll(".", " › ")}</option>}
      {opcoes.map((c) => (
        <option key={c} value={c}>
          {c.replaceAll(".", " › ")}
        </option>
      ))}
      <option value={"\u0000"}>outro (digitar)…</option>
    </select>
  );
}

/** Uma folha no editor: o arrasto mexe no estilo direto (ref) e só grava no rascunho ao soltar. */
function FolhaEditar({ rpg, folha, sel, nova, aoEscolher, aoCriar, aoMudarCaixa, aoTirar }) {
  const fantasma = useRef(null);

  function arrastar(e, modo, k) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const folhaEl = e.currentTarget.closest(".molde-folha");
    const rect = folhaEl.getBoundingClientRect();
    const inicio = emPorcento(e.clientX, e.clientY, rect);
    const alvo = modo === "criar" ? fantasma.current : e.currentTarget.closest(".molde-caixa");
    const original = k !== undefined ? folha.caixas[k] : null;
    if (k !== undefined) aoEscolher(k);
    let fim = inicio;
    const calcular = () => {
      if (modo === "criar") return caixaDoArrasto(inicio, fim);
      if (modo === "mover") return moverCaixa(original, fim.x - inicio.x, fim.y - inicio.y);
      return redimensionar(original, fim.x, fim.y);
    };
    if (modo === "criar") alvo.hidden = false;
    const mexer = (ev) => {
      fim = emPorcento(ev.clientX, ev.clientY, rect);
      const c = calcular() ?? { x: inicio.x, y: inicio.y, l: 0, a: 0 };
      Object.assign(alvo.style, lugar(c));
    };
    const soltar = () => {
      folhaEl.removeEventListener("pointermove", mexer);
      folhaEl.removeEventListener("pointerup", soltar);
      folhaEl.removeEventListener("pointercancel", soltar);
      if (modo === "criar") alvo.hidden = true;
      const c = calcular();
      if (!c) return;
      if (modo === "criar") aoCriar(c);
      else if (c.x !== original.x || c.y !== original.y || c.l !== original.l || c.a !== original.a) aoMudarCaixa(k, c);
    };
    folhaEl.setPointerCapture?.(e.pointerId);
    folhaEl.addEventListener("pointermove", mexer);
    folhaEl.addEventListener("pointerup", soltar);
    folhaEl.addEventListener("pointercancel", soltar);
  }

  function teclas(e, k) {
    const passo = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
    if (passo) {
      e.preventDefault();
      aoMudarCaixa(k, moverCaixa(folha.caixas[k], ...passo));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      aoTirar();
    }
  }

  return (
    <FundoDaFolha rpg={rpg} folha={folha} onPointerDown={(e) => (aoEscolher(null), arrastar(e, "criar"))}>
      {folha.caixas.map((c, k) => (
        <div
          key={k}
          className={k === sel ? "molde-caixa molde-caixa-editar molde-escolhida" : "molde-caixa molde-caixa-editar"}
          style={lugar(c)}
          tabIndex={0}
          role="button"
          aria-label={`Caixa ${c.campo}`}
          title={c.campo}
          onPointerDown={(e) => arrastar(e, "mover", k)}
          onFocus={() => aoEscolher(k)}
          onKeyDown={(e) => teclas(e, k)}
        >
          <span className="molde-texto">{c.campo.split(".").at(-1)}</span>
          {k === sel && <span className="molde-canto" onPointerDown={(e) => arrastar(e, "tamanho", k)} />}
        </div>
      ))}
      {nova && <div className="molde-caixa molde-caixa-editar molde-escolhida" style={lugar(nova)} />}
      <div ref={fantasma} className="molde-caixa molde-caixa-editar molde-fantasma" hidden />
    </FundoDaFolha>
  );
}
