import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { listMoldes, loadMolde } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import { acharCaixas, escalaParaAchar, semRepetir } from "./acharCaixas.js";
import { ArvoreContexto } from "./arvoreContexto.js";
import { FundoDaFolha } from "./FichaNoMolde.jsx";
import { normalizar } from "./campos.js";
import {
  LIM, LIM_D, LIM_E, aprenderDe, caixaDoArrasto, comFonte, dividir, ehPdf, emPorcento, fundoServe, moverCaixa, redimensionar, rotuloDaCaixa, sugerirCampo,
} from "./moldes.js";

/**
 * Fase E1: os pixels da folha já desenhada (a <img> ou o <canvas> do PDF), num canvas temporário de
 * até 2 Mpx, zerado no fim. Lança erro com texto curto (carregando, canvas bloqueado).
 */
function pixelsDa(el) {
  const w0 = el?.naturalWidth || el?.width;
  const h0 = el?.naturalHeight || el?.height;
  if (!w0 || !h0) throw new Error("a folha ainda está carregando");
  const { w, h } = escalaParaAchar(w0, h0);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  try {
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(el, 0, 0, w, h);
    return { px: ctx.getImageData(0, 0, w, h).data, w, h };
  } catch {
    throw new Error("o HUB não conseguiu ler os pixels da folha");
  } finally {
    c.width = 0;
    c.height = 0;
  }
}

/**
 * Fase E2: os pares rótulo → campo dos moldes já salvos do RPG (até 30, lidos 4 por vez, uma vez ao
 * abrir o editor). Molde quebrado é pulado; enquanto lê, a sugestão usa só os campos da ficha.
 */
function useAprendidos(rpg) {
  const [aprendidos, setAprendidos] = useState(() => new Map());
  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const lista = (await listMoldes(rpg)).slice(0, LIM_E.moldes);
        const lidos = [];
        for (let i = 0; i < lista.length && vivo; i += LIM_E.lote) {
          const parte = await Promise.all(lista.slice(i, i + LIM_E.lote).map((m) => loadMolde(rpg, m.arquivo).catch(() => null)));
          lidos.push(...parte.filter(Boolean));
        }
        if (vivo) setAprendidos(aprenderDe(lidos));
      } catch {
        // sem lista: fica sem aprendidos
      }
    })();
    return () => {
      vivo = false;
    };
  }, [rpg]);
  return aprendidos;
}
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
  const [sugestoes, setSugestoes] = useState(null); // fase E1: { f, lista: [caixa] } tracejadas
  const [procurando, setProcurando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [textos, setTextos] = useState({}); // fase E2: rótulos do PDF por folha (índice)
  const aprendidos = useAprendidos(rpg);
  const rotulosDa = (f) => textos[f] ?? [];
  /** Caixa (sem campo) → com o rótulo do PDF ao lado e o campo sugerido, se houver. */
  const comSugestao = (f, c) => {
    const rotulo = rotuloDaCaixa(c, rotulosDa(f));
    const campo = rotulo ? sugerirCampo(rotulo, campos, aprendidos) : null;
    return { ...c, campo: c.campo || campo || "", ...(rotulo ? { rotulo } : {}) };
  };

  function achar(e, f) {
    if (procurando) return;
    setProcurando(true);
    setAviso(null);
    setSel(null);
    setNova(null);
    try {
      const el = e.currentTarget.closest(".molde-folha-bloco")?.querySelector(".molde-folha > img, .molde-folha > canvas");
      const { px, w, h } = pixelsDa(el);
      const achadas = semRepetir(acharCaixas(px, w, h), molde.folhas[f].caixas, LIM.caixas);
      if (!achadas.length) setAviso("Nenhuma caixa nova achada nesta folha.");
      setSugestoes(achadas.length ? { f, lista: achadas.map((c) => comSugestao(f, c)) } : null);
    } catch (err) {
      setAviso(`Não deu pra achar caixas: ${err?.message ?? err}.`);
    } finally {
      setProcurando(false);
    }
  }

  function ficarComTodas() {
    if (!sugestoes) return;
    const { f, lista } = sugestoes;
    mudarCaixas(f, (cs) => [...cs, ...lista].slice(0, LIM.caixas));
    const semCampo = lista.filter((c) => !c.campo).length;
    setAviso(semCampo ? `${lista.length} caixa(s) criadas; ${semCampo} sem campo: clique nelas pra escolher antes de salvar.` : `${lista.length} caixa(s) criadas.`);
    setSugestoes(null);
  }

  function dividirSel(linhas, colunas, larguras, alturas) {
    const r = dividir(caixaSel, linhas, colunas, larguras, alturas);
    if (r.erro) return setAviso(`Não dividiu: ${r.erro}.`);
    const total = molde.folhas[sel.f].caixas.length - 1 + r.caixas.length;
    if (total > LIM.caixas) return setAviso(`Não dividiu: a folha passaria de ${LIM.caixas} caixas.`);
    const novas = r.caixas.map((c, i) => (i === 0 ? c : comSugestao(sel.f, c)));
    mudarCaixas(sel.f, (cs) => [...cs.slice(0, sel.k), ...novas, ...cs.slice(sel.k + 1)]);
    setAviso(r.caixas.length > 1 ? `A caixa virou ${r.caixas.length}. As novas sem campo esperam a escolha.` : null);
  }
  const mudarPagina = (f, pagina) => setMolde({ ...molde, folhas: molde.folhas.map((x, i) => (i === f ? { ...x, pagina } : x)) });
  const opcoes = useMemo(() => campos.lista.filter((n) => n.tipo !== "grupo").map((n) => n.caminho), [campos]);

  const mudarCaixas = (f, fn) => setMolde({ ...molde, folhas: molde.folhas.map((x, i) => (i === f ? { ...x, caixas: fn(x.caixas) } : x)) });
  const caixaSel = sel && molde.folhas[sel.f]?.caixas[sel.k];
  const mudarSel = (fn) => mudarCaixas(sel.f, (cs) => cs.map((x, i) => (i === sel.k ? fn(x) : x)));
  const usados = useMemo(() => new Set(molde.folhas.flatMap((f) => f.caixas.map((c) => c.campo))), [molde]);
  // o que pode ser somado num dado da caixa: números, valores, contas e saldos
  const numeros = useMemo(() => campos.lista.filter((n) => ["numero", "valor", "formula", "recurso"].includes(n.tipo)).map((n) => n.caminho), [campos]);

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
      <div className="molde-editor-corpo">
        <div className="molde">
      {molde.folhas.map((folha, f) => (
        <div key={`${f}:${folha.arquivo}:${folha.pagina}`} className="molde-folha-bloco">
          <div className="ficha-adicionar">
            <button className="botao botao-pequeno" disabled={procurando || folha.caixas.length >= LIM.caixas} onClick={(e) => achar(e, f)}>
              {procurando ? "procurando…" : "Achar caixas"}
            </button>
            {sugestoes?.f === f && (
              <>
                <span className="apagado">{sugestoes.lista.length} sugestão(ões): clique numa pra tirar.</span>
                <button className="botao botao-pequeno" onClick={ficarComTodas}>
                  Ficar com todas
                </button>
                <button className="botao botao-pequeno" onClick={() => setSugestoes(null)}>
                  Descartar
                </button>
              </>
            )}
          </div>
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
            aoCriar={(caixa) => (setSel(null), setSugestoes(null), setNova({ f, caixa: comSugestao(f, caixa) }))}
            aoMudarCaixa={(k, c) => mudarCaixas(f, (cs) => cs.map((x, i) => (i === k ? c : x)))}
            aoTirar={tirarSel}
            sugestoes={sugestoes?.f === f ? sugestoes.lista : null}
            aoTirarSugestao={(i) => setSugestoes((s0) => (s0.lista.length > 1 ? { ...s0, lista: s0.lista.filter((_, k) => k !== i) } : null))}
            aoTexto={ehPdf(folha.arquivo) ? (rs) => setTextos((t) => ({ ...t, [f]: rs })) : undefined}
          />
        </div>
      ))}

        </div>
        <aside className="molde-painel" aria-label="Caixa escolhida">
          {aviso && <p className="apagado">{aviso}</p>}
          {nova ? (
            <>
              <strong>Caixa nova: escolha o campo</strong>
              {nova.caixa.rotulo && <span className="apagado">No PDF: "{nova.caixa.rotulo}"</span>}
              <ListaCampos
                opcoes={opcoes}
                usados={usados}
                valor=""
                sugerido={nova.caixa.campo}
                aoMudar={(campo) => {
                  if (molde.folhas[nova.f].caixas.length >= LIM.caixas) return setNova(null);
                  mudarCaixas(nova.f, (cs) => [...cs, { ...nova.caixa, campo }]);
                  setSel({ f: nova.f, k: molde.folhas[nova.f].caixas.length });
                  setNova(null);
                }}
              />
              <button className="botao botao-pequeno" onClick={() => setNova(null)}>
                Cancelar
              </button>
            </>
          ) : caixaSel ? (
            <>
              <strong title={caixaSel.campo}>Caixa: {caixaSel.campo ? caixaSel.campo.replaceAll(".", " › ") : "(sem campo)"}</strong>
              {caixaSel.rotulo && <span className="apagado">No PDF: "{caixaSel.rotulo}"</span>}
              {caixaSel.campo && !campos.porCaminho.has(caixaSel.campo) && <span className="ficha-texto-aviso">esta ficha não tem esse campo</span>}
              <ListaCampos
                opcoes={opcoes}
                usados={usados}
                valor={caixaSel.campo}
                sugerido={caixaSel.rotulo ? sugerirCampo(caixaSel.rotulo, campos, aprendidos) : null}
                aoMudar={(campo) => mudarSel((x) => ({ ...x, campo }))} />
              <EscolherFonte dono={caixaSel} herdada rotulo="Letra desta caixa" aoMudar={(ch, v) => mudarSel((x) => comFonte(x, ch, v))} />
              <EscolherRolar rolar={caixaSel.rolar} numeros={numeros} aoMudar={(r) => mudarSel((x) => comRolar(x, r))} />
              <Dividir aoDividir={dividirSel} />
              <BotaoIcone icone="lixeira" rotulo="Tirar a caixa" onClick={tirarSel} />
            </>
          ) : (
            <>
              <span className="apagado">Clique numa caixa pra escolher o campo, a letra e o dado dela.</span>
              <EscolherFonte dono={molde} rotulo="Letra do molde todo" aoMudar={(ch, v) => setMolde(comFonte(molde, ch, v))} />
            </>
          )}
        </aside>
      </div>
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

/** Põe (ou tira, com null) o `rolar` da caixa. */
const comRolar = (c, r) => {
  const novo = { ...c };
  if (r) novo.rolar = r;
  else delete novo.rolar;
  return novo;
};

const numerosDe = (t) => (t.trim() ? t.split(/[\s;]+/).filter(Boolean).map((x) => Number(x.replace(",", "."))) : undefined);

/** Fase E1: dividir a caixa em linhas × colunas, iguais ou com os % de cada uma. */
function Dividir({ aoDividir }) {
  const [linhas, setLinhas] = useState(1);
  const [colunas, setColunas] = useState(2);
  const [larguras, setLarguras] = useState("");
  const [alturas, setAlturas] = useState("");
  const n = (v) => Math.min(LIM_E.partes, Math.max(1, Math.trunc(Number(v) || 1)));
  return (
    <fieldset className="ficha-adicionar">
      <legend>Dividir esta caixa</legend>
      <input className="campo campo-pequeno" type="number" aria-label="Linhas" min={1} max={LIM_E.partes} value={linhas} onChange={(e) => setLinhas(n(e.target.value))} />
      ×
      <input className="campo campo-pequeno" type="number" aria-label="Colunas" min={1} max={LIM_E.partes} value={colunas} onChange={(e) => setColunas(n(e.target.value))} />
      <input className="campo campo-pequeno" aria-label="Largura de cada coluna em %" placeholder="larguras % (vazio = iguais)" value={larguras} onChange={(e) => setLarguras(e.target.value)} />
      <input className="campo campo-pequeno" aria-label="Altura de cada linha em %" placeholder="alturas % (vazio = iguais)" value={alturas} onChange={(e) => setAlturas(e.target.value)} />
      <button className="botao botao-pequeno" onClick={() => aoDividir(linhas, colunas, numerosDe(larguras), numerosDe(alturas))}>
        Dividir
      </button>
    </fieldset>
  );
}

/**
 * Campo da caixa (fase D): lista com busca dos campos da ficha aberta (os já usados no molde ficam
 * marcados), ou um caminho digitado (o molde serve pra várias fichas). Só os achados aparecem.
 */
function ListaCampos({ opcoes, usados, valor, sugerido, aoMudar }) {
  const [busca, setBusca] = useState("");
  const achados = useMemo(() => {
    const b = normalizar(busca);
    const lista = b ? opcoes.filter((c) => normalizar(c).includes(b)) : opcoes;
    // fase E2: a sugestão do rótulo do PDF vem no topo
    const ord = sugerido && lista.includes(sugerido) ? [sugerido, ...lista.filter((c) => c !== sugerido)] : lista;
    return ord.slice(0, LIM.caixas);
  }, [opcoes, busca, sugerido]);
  const livre = busca.trim();
  return (
    <>
      <input className="campo campo-pequeno" aria-label="Buscar campo" placeholder="buscar campo…" maxLength={LIM.campo} value={busca} onChange={(e) => setBusca(e.target.value)} />
      <ul className="molde-painel-lista">
        {achados.map((c) => (
          <li key={c}>
            <button className="botao botao-pequeno" aria-pressed={c === valor} title={c} onClick={() => aoMudar(c)}>
              {c === sugerido && c !== valor ? "sugerido: " : ""}
              {c.replaceAll(".", " › ")}
              {usados.has(c) && c !== valor ? " ·" : ""}
            </button>
          </li>
        ))}
      </ul>
      {livre && !opcoes.includes(livre) && (
        <button className="botao botao-pequeno" onClick={() => aoMudar(livre)}>
          Usar "{livre}" (campo que esta ficha não tem)
        </button>
      )}
    </>
  );
}

/** Tamanho (automático ou % da altura da caixa) e peso da letra. `herdada`: "do molde" no lugar de automático. */
function EscolherFonte({ dono, rotulo, herdada, aoMudar }) {
  const t = dono.fonte?.tamanho;
  const p = dono.fonte?.peso;
  const vazio = herdada ? "do molde" : "automático";
  return (
    <fieldset className="ficha-adicionar">
      <legend>{rotulo}</legend>
      <select
        className="campo campo-pequeno"
        aria-label="Tamanho da letra"
        value={t === undefined ? "" : String(t)}
        onChange={(e) => aoMudar("tamanho", e.target.value === "" ? undefined : e.target.value === "auto" ? "auto" : Number(e.target.value))}
      >
        <option value="">{vazio}</option>
        {herdada && <option value="auto">automático</option>}
        {[30, 45, 60, 75, 90].map((n) => (
          <option key={n} value={n}>
            {n}% da caixa
          </option>
        ))}
        {typeof t === "number" && ![30, 45, 60, 75, 90].includes(t) && <option value={t}>{t}% da caixa</option>}
      </select>
      <select className="campo campo-pequeno" aria-label="Peso da letra" value={p === undefined ? "" : String(p)} onChange={(e) => aoMudar("peso", e.target.value === "" ? undefined : Number(e.target.value))}>
        <option value="">{herdada ? "do molde" : "normal"}</option>
        <option value="400">normal</option>
        <option value="700">negrito</option>
      </select>
    </fieldset>
  );
}

const limitar = (n, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(n) || 0)));

/** "Ao clicar, rolar": qtd d lados + campo somado + bônus. Nada muda na ficha ao rolar. */
function EscolherRolar({ rolar, numeros, aoMudar }) {
  if (!rolar)
    return (
      <button className="botao botao-pequeno" onClick={() => aoMudar({ qtd: 1, lados: 20, soma: null })}>
        + ao clicar, rolar um dado
      </button>
    );
  const mudar = (ch, v) => aoMudar({ ...rolar, [ch]: v });
  return (
    <fieldset className="ficha-adicionar">
      <legend>Ao clicar, rolar</legend>
      <input
        className="campo campo-pequeno"
        type="number"
        aria-label="Quantos dados"
        min={LIM_D.qtdMin}
        max={LIM_D.qtdMax}
        value={rolar.qtd}
        onChange={(e) => mudar("qtd", limitar(e.target.value, LIM_D.qtdMin, LIM_D.qtdMax))}
      />
      d
      <input
        className="campo campo-pequeno"
        type="number"
        aria-label="Lados do dado"
        min={LIM_D.ladosMin}
        max={LIM_D.ladosMax}
        value={rolar.lados}
        onChange={(e) => mudar("lados", limitar(e.target.value, LIM_D.ladosMin, LIM_D.ladosMax))}
      />
      +
      <select className="campo campo-pequeno" aria-label="Somar o campo" value={rolar.soma ?? ""} onChange={(e) => mudar("soma", e.target.value || null)}>
        <option value="">nenhum campo</option>
        {rolar.soma && !numeros.includes(rolar.soma) && <option value={rolar.soma}>{rolar.soma} (esta ficha não tem)</option>}
        {numeros.map((c) => (
          <option key={c} value={c}>
            {c.replaceAll(".", " › ")}
          </option>
        ))}
      </select>
      +
      <input
        className="campo campo-pequeno"
        type="number"
        aria-label="Bônus fixo"
        min={-LIM_D.bonus}
        max={LIM_D.bonus}
        value={rolar.bonus ?? 0}
        onChange={(e) => {
          const b = limitar(e.target.value, -LIM_D.bonus, LIM_D.bonus);
          const { bonus: _, ...resto } = rolar;
          aoMudar(b ? { ...resto, bonus: b } : resto);
        }}
      />
      <button className="botao botao-pequeno" onClick={() => aoMudar(null)}>
        Não rolar
      </button>
    </fieldset>
  );
}

/** Uma folha no editor: o arrasto mexe no estilo direto (ref) e só grava no rascunho ao soltar. */
function FolhaEditar({ rpg, folha, sel, nova, aoEscolher, aoCriar, aoMudarCaixa, aoTirar, sugestoes, aoTirarSugestao, aoTexto }) {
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
    <FundoDaFolha rpg={rpg} folha={folha} aoTexto={aoTexto} onPointerDown={(e) => (aoEscolher(null), arrastar(e, "criar"))}>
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
          <span className="molde-texto">{c.campo ? c.campo.split(".").at(-1) : "?"}</span>
          {k === sel && <span className="molde-canto" onPointerDown={(e) => arrastar(e, "tamanho", k)} />}
        </div>
      ))}
      {nova && <div className="molde-caixa molde-caixa-editar molde-escolhida" style={lugar(nova)} />}
      {sugestoes?.map((c, i) => (
        <button
          key={`s${i}`}
          className="molde-caixa molde-sugestao"
          style={lugar(c)}
          title={c.campo ? `Sugestão: ${c.campo} (clique pra tirar)` : "Sugestão (clique pra tirar)"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => aoTirarSugestao(i)}
        >
          <span className="molde-texto">{c.campo ? c.campo.split(".").at(-1) : ""}</span>
        </button>
      ))}
      <div ref={fantasma} className="molde-caixa molde-caixa-editar molde-fantasma" hidden />
    </FundoDaFolha>
  );
}
