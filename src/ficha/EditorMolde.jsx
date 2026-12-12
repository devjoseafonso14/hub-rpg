import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { listMoldes, loadMolde } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import { acharCaixas, escalaParaAchar, semRepetir } from "./acharCaixas.js";
import { ArvoreContexto } from "./arvoreContexto.js";
import { FundoDaFolha, lugarComLetra } from "./FichaNoMolde.jsx";
import { usarHistorico } from "./historico.js";
import { useVersaoArquivo } from "../mudancas";
import { Perguntar } from "../components/Dialogo";
import { normalizar } from "./campos.js";
import {
  LIM, LIM_D, LIM_E, aprenderDe, comTodasAsPaginas, pdfDoMolde, aplicarTema, caixaDoArrasto, caixasComEstilo, caixasComFonte, comFonte, comVisual, LIM_V, TEMAS, dividir, ehPdf, emPorcento, estiloDoNome, fundoServe, moverCaixa, nomeNaCaixa, redimensionar, rotuloDaCaixa, semFonteNasCaixas, sugerirCampo,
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

/**
 * "Página" de um PDF: de 1 ao número de páginas (contado uma vez ao escolher o PDF). Com `comTodas`,
 * a 1ª opção é "Todas" (valor 0: o PDF inteiro). `aoTotal(n)` avisa quantas páginas o PDF tem.
 */
export function EscolherPagina({ rpg, arquivo, valor, aoMudar, comTodas = false, aoTotal }) {
  const [total, setTotal] = useState(null); // número | { erro }
  const versao = useVersaoArquivo(rpg, arquivo);
  useEffect(() => {
    if (!ehPdf(arquivo)) return;
    let vivo = true;
    setTotal(null);
    contarPaginas(rpg, arquivo, versao).then(
      (n) => {
        if (!vivo) return;
        setTotal(n);
        aoTotal?.(n);
      },
      (e) => vivo && setTotal({ erro: String(e?.message ?? e) }),
    );
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rpg, arquivo, versao]);
  if (!ehPdf(arquivo)) return null;
  if (total === null) return <span className="apagado">contando as páginas…</span>;
  if (typeof total !== "number") return <span className="ficha-texto-aviso">{total.erro}</span>;
  const n = Math.min(total, LIM.pagina);
  return (
    <label className="apagado">
      Página{" "}
      <select className="campo campo-pequeno" value={valor} onChange={(e) => aoMudar(Number(e.target.value))}>
        {comTodas && <option value={0}>Todas ({Math.min(n, LIM.folhas)})</option>}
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

/**
 * PDF inteiro: "+ as outras páginas" põe no fim, num passo só do desfazer, as páginas do PDF do
 * molde que ainda não têm folha (até `LIM.folhas`). Desligado com o motivo quando não dá.
 */
function OutrasPaginas({ molde, total, aoPor }) {
  const pdf = pdfDoMolde(molde);
  const r = pdf && total?.arquivo === pdf ? comTodasAsPaginas(molde, pdf, total.n) : null;
  const motivo = !pdf
    ? "o molde tem mais de um PDF: use o + folha"
    : !r
      ? "contando as páginas…"
      : r.molde !== molde
        ? null
        : r.cortou
          ? `o molde já tem ${LIM.folhas} folhas`
          : "todas as páginas do PDF já estão no molde";
  return (
    <div className="ficha-adicionar molde-rodape">
      <button className="botao botao-pequeno" disabled={!!motivo} title={motivo ?? `Põe as páginas de ${pdf} que faltam`} onClick={() => aoPor(r)}>
        + as outras páginas
      </button>
      {motivo && pdf && r && <span className="apagado">{motivo}</span>}
    </div>
  );
}

const lugar = (c) => ({ left: `${c.x}%`, top: `${c.y}%`, width: `${c.l}%`, height: `${c.a}%` });

/**
 * Editor de caixas de um molde (fase B). Mexe só no rascunho (`molde`/`setMolde`); o arquivo só muda
 * no Salvar da faixa. Arrastar no vazio cria uma caixa; arrastar a caixa move; o canto muda o tamanho;
 * setas movem 0,5% e Delete tira. Os ouvintes de ponteiro só existem durante o arrasto.
 */
export default function EditorMolde({ rpg, molde, setMolde: trocarMolde, campos }) {
  // T2: toda mudança passa pelo histórico (Ctrl+Z / Ctrl+Y); fechar o editor descarta o histórico
  const hist = usarHistorico(molde, trocarMolde);
  const setMolde = hist.mudar;
  const [sel, setSel] = useState(null); // { f, k } da caixa escolhida
  const [tema, setTema] = useState(null); // T2: tema esperando a confirmação
  const [caixaAberta, setCaixaAberta] = useState(false); // T2: "Caixa…" aberto na barra
  const [nova, setNova] = useState(null); // { f, caixa } esperando o campo
  const [folhaNova, setFolhaNova] = useState("");
  const [paginaNova, setPaginaNova] = useState(1);
  const [sugestoes, setSugestoes] = useState(null); // fase E1: { f, lista: [caixa] } tracejadas
  const [procurando, setProcurando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [textos, setTextos] = useState({}); // fase E2: rótulos do PDF por folha (índice)
  const [totalDoPdf, setTotalDoPdf] = useState(null); // PDF inteiro: { arquivo, n } pro "+ as outras páginas"
  const [letraCopiada, setLetraCopiada] = useState(null); // T1: { fonte } copiada (só na memória)
  const [todasDoMolde, setTodasDoMolde] = useState(false); // T1: confirmando "Todas usam a do molde"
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

  const mudarCaixas = (f, fn, chave) => setMolde({ ...molde, folhas: molde.folhas.map((x, i) => (i === f ? { ...x, caixas: fn(x.caixas) } : x)) }, chave);
  const caixaSel = sel && molde.folhas[sel.f]?.caixas[sel.k];
  // `chave`: mudanças seguidas na mesma coisa (arrastar a cor) viram um passo só no desfazer
  const mudarSel = (fn, chave) => mudarCaixas(sel.f, (cs) => cs.map((x, i) => (i === sel.k ? fn(x) : x)), chave && `c${sel.f}.${sel.k}.${chave}`);
  const mudarMolde = (fn, chave) => setMolde(fn(molde), chave && `m.${chave}`);
  function escolherTema(t) {
    if (caixasComEstilo(molde) > 0) setTema(t);
    else setMolde(aplicarTema(molde, t));
  }
  // T2: Ctrl+Z / Ctrl+Y (e Ctrl+Shift+Z) no editor, menos em campo de texto ou com pergunta aberta
  function atalhos(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || tema || todasDoMolde) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) hist.desfazer();
    else if (k === "y" || (k === "z" && e.shiftKey)) hist.refazer();
    else return;
    e.preventDefault();
  }
  const usados = useMemo(() => new Set(molde.folhas.flatMap((f) => f.caixas.map((c) => c.campo))), [molde]);
  // o que pode ser somado num dado da caixa: números, valores, contas e saldos
  const numeros = useMemo(() => campos.lista.filter((n) => ["numero", "valor", "formula", "recurso"].includes(n.tipo)).map((n) => n.caminho), [campos]);

  function tirarSel() {
    if (!caixaSel) return;
    mudarCaixas(sel.f, (cs) => cs.filter((_, i) => i !== sel.k));
    setSel(null);
  }

  return (
    // soltar o mouse ou sair de um campo fecha o gesto: a cor arrastada depois vira um passo novo
    <div className="molde-editor" tabIndex={-1} onKeyDown={atalhos} onPointerUpCapture={hist.soltar} onBlurCapture={hist.soltar}>
      <div className="ficha-adicionar">
        <span className="apagado">
          Arraste na imagem pra criar uma caixa e escolha o campo. Arraste a caixa pra mover, o canto pra mudar o tamanho; setas movem e Delete tira.
        </span>
        <button className="botao botao-pequeno molde-historico" disabled={!hist.podeDesfazer} onMouseDown={(e) => e.preventDefault()} onClick={hist.desfazer} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
          ↶
        </button>
        <button className="botao botao-pequeno molde-historico" disabled={!hist.podeRefazer} onMouseDown={(e) => e.preventDefault()} onClick={hist.refazer} title="Refazer (Ctrl+Y)" aria-label="Refazer">
          ↷
        </button>
      </div>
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
              <EscolherPagina
                rpg={rpg}
                arquivo={folha.arquivo}
                valor={folha.pagina}
                aoMudar={(p) => (setSel(null), setNova(null), mudarPagina(f, p))}
                aoTotal={(n) => setTotalDoPdf({ arquivo: folha.arquivo, n })}
              />
              {molde.folhas.length > 1 && (
              <button
                className="botao botao-pequeno"
                onClick={() => {
                  // rótulos e sugestões vão pelo índice: as folhas de antes ficam (não remontam); as de
                  // depois remontam com outro índice e mandam os rótulos de novo ao desenhar
                  setSel(null);
                  setNova(null);
                  setSugestoes((s0) => (s0 && s0.f < f ? s0 : null));
                  setTextos((t) => Object.fromEntries(Object.entries(t).filter(([i]) => Number(i) < f)));
                  setMolde({ ...molde, folhas: molde.folhas.filter((_, i) => i !== f) });
                }}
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
            fonte={molde.fonte}
            visual={molde.visual}
            barra={
              caixaSel && sel.f === f ? (
                <BarraDaCaixa
                  caixa={caixaSel}
                  aberta={caixaAberta}
                  aoAbrir={() => setCaixaAberta((a) => !a)}
                  aoMudar={mudarSel}
                />
              ) : null
            }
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
              <EscolherFonte dono={caixaSel} herdada rotulo="Letra desta caixa" aoMudar={mudarSel} />
              <EscolherVisual dono={caixaSel} herdada rotulo="Visual desta caixa" aoMudar={mudarSel} />
              <div className="ficha-adicionar">
                <button
                  className="botao botao-pequeno"
                  onClick={() => setLetraCopiada({ fonte: caixaSel.fonte, visual: caixaSel.visual })}
                  title="Guarda a letra e o visual desta caixa pra colar em outras"
                >
                  Copiar letra e visual
                </button>
                <button
                  className="botao botao-pequeno"
                  disabled={!letraCopiada}
                  title="Põe nesta caixa a letra e o visual copiados"
                  onClick={() => mudarSel((x) => colarEstilo(x, letraCopiada))}
                >
                  Colar letra e visual
                </button>
              </div>
              <EscolherRolar rolar={caixaSel.rolar} numeros={numeros} aoMudar={(r) => mudarSel((x) => comRolar(x, r))} />
              <Dividir aoDividir={dividirSel} />
              <BotaoIcone icone="lixeira" rotulo="Tirar a caixa" onClick={tirarSel} />
            </>
          ) : (
            <>
              <span className="apagado">Clique numa caixa pra escolher o campo, a letra e o dado dela.</span>
              <fieldset className="ficha-adicionar molde-temas">
                <legend>Tema da ficha toda</legend>
                {TEMAS.map((t) => (
                  <button key={t.nome} className="botao botao-pequeno" onClick={() => escolherTema(t)}>
                    {t.nome}
                  </button>
                ))}
              </fieldset>
              <EscolherFonte dono={molde} rotulo="Letra do molde todo" aoMudar={mudarMolde} />
              <EscolherVisual dono={molde} rotulo="Visual das caixas (molde todo)" aoMudar={mudarMolde} />
              {caixasComFonte(molde) > 0 && (
                <button className="botao botao-pequeno" onClick={() => setTodasDoMolde(true)} title="Tira a letra própria de cada caixa">
                  Todas usam a do molde ({caixasComFonte(molde)})
                </button>
              )}
            </>
          )}
        </aside>
      </div>
      {molde.folhas.some((x) => ehPdf(x.arquivo)) && (
        <OutrasPaginas
          molde={molde}
          total={totalDoPdf}
          aoPor={(r) => {
            setMolde(r.molde);
            setAviso(r.cortou ? `O molde vai até ${LIM.folhas} folhas: as outras páginas ficaram de fora.` : null);
          }}
        />
      )}
      {molde.folhas.length < LIM.folhas && (
        <div className="ficha-adicionar molde-rodape">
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
      {tema && (
        <Perguntar
          titulo={`Usar o tema "${tema.nome}"?`}
          texto={`${caixasComEstilo(molde)} caixa(s) com letra ou visual próprio voltam ao do tema. Dá pra desfazer com Ctrl+Z; só vale depois do Salvar.`}
          aoCancelar={() => setTema(null)}
          opcoes={[{ rotulo: "Usar o tema", principal: true, acao: () => (setTema(null), setMolde(aplicarTema(molde, tema))) }]}
        />
      )}
      {todasDoMolde && (
        <Perguntar
          titulo="Todas as caixas usam a letra do molde?"
          texto={`${caixasComFonte(molde)} caixa(s) perdem a letra própria (tamanho, posição, giro e cor). Só vale depois do Salvar.`}
          aoCancelar={() => setTodasDoMolde(false)}
          opcoes={[{ rotulo: "Usar a do molde", principal: true, acao: () => (setTodasDoMolde(false), setMolde(semFonteNasCaixas(molde))) }]}
        />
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

/** Põe na caixa a letra e o visual copiados (o que não veio volta ao do molde). */
function colarEstilo(c, copiado) {
  const { fonte: _f, visual: _v, ...resto } = c;
  return { ...resto, ...(copiado.fonte ? { fonte: copiado.fonte } : {}), ...(copiado.visual ? { visual: copiado.visual } : {}) };
}

const PCT = [30, 45, 60, 75, 90];
const PTS = [8, 10, 12, 14, 18, 24, 36];
const semTamanho = (d) => comFonte(comFonte(d, "tamanho", undefined), "pt", undefined);

/**
 * A letra (T1): tamanho máximo (automático, % da altura da caixa ou pontos; o texto encolhe até
 * caber), peso, posição, giro e cor. `herdada`: "do molde" no lugar do padrão. `aoMudar(fn)` recebe
 * o dono → dono novo.
 */
function EscolherFonte({ dono, rotulo, herdada, aoMudar, compacto }) {
  const f = dono.fonte ?? {};
  const tam = typeof f.pt === "number" ? `t${f.pt}` : f.tamanho === "auto" ? "auto" : typeof f.tamanho === "number" ? `p${f.tamanho}` : "";
  const herda = (padrao) => (herdada ? "do molde" : padrao);
  const pôr = (chave) => (e) => {
    const v = e.target.value;
    aoMudar((d) => comFonte(d, chave, v === "" ? undefined : chave === "giro" || chave === "peso" ? Number(v) : v));
  };
  function mudarTamanho(e) {
    const v = e.target.value;
    if (v === "") aoMudar(semTamanho);
    else if (v === "auto") aoMudar((d) => comFonte(d, "tamanho", "auto"));
    else aoMudar((d) => comFonte(d, v[0] === "t" ? "pt" : "tamanho", Number(v.slice(1))));
  }
  return (
    <Grupo compacto={compacto} rotulo={rotulo}>
      <Rotulado nome="tamanho" dica="Tamanho máximo da letra: texto longo encolhe até caber">
      <select className="campo campo-pequeno" aria-label="Tamanho da letra (o máximo; texto longo encolhe)" value={tam} onChange={mudarTamanho}>
        <option value="">{herda("automático")}</option>
        {herdada && <option value="auto">automático</option>}
        {PTS.map((n) => (
          <option key={`t${n}`} value={`t${n}`}>
            {n} pt
          </option>
        ))}
        {typeof f.pt === "number" && !PTS.includes(f.pt) && <option value={tam}>{f.pt} pt</option>}
        {PCT.map((n) => (
          <option key={`p${n}`} value={`p${n}`}>
            {n}% da caixa
          </option>
        ))}
        {typeof f.tamanho === "number" && !PCT.includes(f.tamanho) && <option value={tam}>{f.tamanho}% da caixa</option>}
      </select>
      </Rotulado>
      {compacto ? (
        <Rotulado nome="negrito" dica="Letra em negrito (clique pra ligar ou desligar)" comoTexto>
        <button
          className="botao botao-pequeno molde-barra-b"
          aria-pressed={f.peso === 700}
          aria-label="Negrito"
          onClick={() => aoMudar((d) => comFonte(d, "peso", f.peso === 700 ? undefined : 700))}
        >
          B
        </button>
        </Rotulado>
      ) : (
        <Rotulado nome="peso" dica="Peso da letra: normal ou negrito">
        <select className="campo campo-pequeno" aria-label="Peso da letra" value={f.peso === undefined ? "" : String(f.peso)} onChange={pôr("peso")}>
          <option value="">{herda("normal")}</option>
          <option value="400">normal</option>
          <option value="700">negrito</option>
        </select>
        </Rotulado>
      )}
      <Rotulado nome="alinhar" dica="Onde o texto fica na horizontal: esquerda, centro ou direita">
      <select className="campo campo-pequeno" aria-label="Alinhar o texto na horizontal" value={f.alinhar ?? ""} onChange={pôr("alinhar")}>
        <option value="">{herda("no centro")}</option>
        <option value="esquerda">à esquerda</option>
        <option value="centro">no centro</option>
        <option value="direita">à direita</option>
      </select>
      </Rotulado>
      <Rotulado nome="vertical" dica="Onde o texto fica na vertical: em cima, no meio ou embaixo">
      <select className="campo campo-pequeno" aria-label="Vertical: alinhar o texto em cima, no meio ou embaixo" value={f.vertical ?? ""} onChange={pôr("vertical")}>
        <option value="">{herda("no meio")}</option>
        <option value="cima">em cima</option>
        <option value="meio">no meio</option>
        <option value="baixo">embaixo</option>
      </select>
      </Rotulado>
      <Rotulado nome="direção" dica="Texto normal ou girado de lado">
      <select className="campo campo-pequeno" aria-label="Direção do texto" value={f.giro === undefined ? "" : String(f.giro)} onChange={pôr("giro")}>
        <option value="">{herda("normal")}</option>
        <option value="0">normal</option>
        <option value="90">girado pra baixo</option>
        <option value="270">girado pra cima</option>
      </select>
      </Rotulado>
      <Rotulado nome="cor" dica="Cor da letra">
        <input type="color" className="campo-cor" aria-label="Cor da letra" value={f.cor ?? "#111111"} onChange={(e) => aoMudar((d) => comFonte(d, "cor", e.target.value), "cor")} />
      </Rotulado>
      {f.cor && !compacto && (
        <button className="botao botao-pequeno" onClick={() => aoMudar((d) => comFonte(d, "cor", undefined))}>
          {herdada ? "cor do molde" : "sem cor"}
        </button>
      )}
    </Grupo>
  );
}

/** Um grupo de opções: com título no painel; sem nada na barra da caixa. */
function Grupo({ compacto, rotulo, children }) {
  if (compacto) return children;
  return (
    <fieldset className="ficha-adicionar molde-grupo">
      <legend>{rotulo}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Um nome curto em cima da opção (o que ela faz) e a explicação no passar do mouse. Em volta de um
 * campo é um <label>; em volta de um botão (`comoTexto`) é só texto e o botão mantém o aria-label.
 */
function Rotulado({ nome, dica, comoTexto, children }) {
  const Tag = comoTexto ? "span" : "label";
  return (
    <Tag className="molde-rotulo" title={dica}>
      <span className="molde-rotulo-nome" aria-hidden={comoTexto ? "true" : undefined}>
        {nome}
      </span>
      {children}
    </Tag>
  );
}

const NOMES_BORDA = ["nenhuma", "fina", "média", "grossa"];
const NOMES_CANTOS = ["retos", "pouco arredondados", "arredondados", "pílula"];
const NOMES_ESPACO = ["nenhum", "pouco", "médio"];

/**
 * T2: o visual da caixa (fundo e transparência, borda e cor, cantos, sombra, espaço por dentro).
 * `herdada`: "do molde" no lugar do padrão. `aoMudar(fn, chave?)`: a chave junta o arrastar da cor
 * e da transparência num passo só do desfazer.
 */
function EscolherVisual({ dono, rotulo, herdada, aoMudar }) {
  const v = dono.visual ?? {};
  const herda = (padrao) => (herdada ? "do molde" : padrao);
  const pôr = (chave, valor, junta) => aoMudar((d) => comVisual(d, chave, valor), junta);
  const numero = (chave) => (e) => pôr(chave, e.target.value === "" ? undefined : Number(e.target.value));
  const opcoes = (nomes) => nomes.map((n, i) => (
    <option key={i} value={i}>
      {n}
    </option>
  ));
  return (
    <fieldset className="ficha-adicionar molde-grupo">
      <legend>{rotulo}</legend>
      <Rotulado nome="fundo" dica="Cor do fundo da caixa">
        <input type="color" className="campo-cor" aria-label="Fundo: cor do fundo da caixa" value={v.fundo ?? "#ffffff"} onChange={(e) => pôr("fundo", e.target.value, "fundo")} />
      </Rotulado>
      {v.fundo && (
        <>
          <Rotulado nome="cobre" dica="Quanto o fundo cobre a folha (0 = transparente)">
          <input
            type="range"
            min={LIM_V.opacoMin}
            max={LIM_V.opacoMax}
            step={5}
            aria-label="Quanto o fundo cobre (0 = transparente)"
            title={`Quanto o fundo cobre: ${v.opaco ?? 100}% (0 = transparente)`}
            value={v.opaco ?? 100}
            onChange={(e) => pôr("opaco", Number(e.target.value), "opaco")}
          />
          </Rotulado>
          <button className="botao botao-pequeno" onClick={() => aoMudar((d) => comVisual(comVisual(d, "fundo", undefined), "opaco", undefined))}>
            {herdada ? "fundo do molde" : "sem fundo"}
          </button>
        </>
      )}
      <Rotulado nome="borda" dica="Espessura da borda da caixa">
      <select className="campo campo-pequeno" aria-label="Borda da caixa" value={v.borda === undefined ? "" : String(v.borda)} onChange={numero("borda")}>
        <option value="">{herda("nenhuma")}</option>
        {opcoes(NOMES_BORDA)}
      </select>
      </Rotulado>
      {!!v.borda && (
        <Rotulado nome="cor da borda" dica="Cor da borda da caixa">
          <input type="color" className="campo-cor" aria-label="Cor da borda" value={v.corBorda ?? "#333333"} onChange={(e) => pôr("corBorda", e.target.value, "corBorda")} />
        </Rotulado>
      )}
      <Rotulado nome="cantos" dica="Cantos da caixa: retos ou arredondados">
      <select className="campo campo-pequeno" aria-label="Cantos da caixa" value={v.cantos === undefined ? "" : String(v.cantos)} onChange={numero("cantos")}>
        <option value="">{herda("retos")}</option>
        {opcoes(NOMES_CANTOS)}
      </select>
      </Rotulado>
      <Rotulado nome="sombra" dica="Sombra embaixo da caixa">
      <select
        className="campo campo-pequeno"
        aria-label="Sombra da caixa"
        value={v.sombra === undefined ? "" : v.sombra ? "1" : "0"}
        onChange={(e) => pôr("sombra", e.target.value === "" ? undefined : e.target.value === "1")}
      >
        <option value="">{herda("nenhuma")}</option>
        <option value="0">nenhuma</option>
        <option value="1">suave</option>
      </select>
      </Rotulado>
      <Rotulado nome="espaço" dica="Espaço entre a borda da caixa e o texto">
      <select className="campo campo-pequeno" aria-label="Espaço por dentro da caixa" value={v.espaco === undefined ? "" : String(v.espaco)} onChange={numero("espaco")}>
        <option value="">{herda("nenhum")}</option>
        {opcoes(NOMES_ESPACO)}
      </select>
      </Rotulado>
    </fieldset>
  );
}

/**
 * T2: onde a barra fica: colada em cima da caixa (embaixo, se a caixa está no topo da folha), presa
 * dentro da folha também na horizontal. Só pelas % da caixa, sem medir a tela.
 */
function LugarDaBarra({ caixa, children }) {
  const embaixo = caixa.y < 12;
  const pelaDireita = caixa.x + caixa.l / 2 > 50;
  // presa na folha no eixo X: a barra nunca passa da borda (quebra em mais linhas se precisar)
  const direita = Math.max(0, 100 - caixa.x - caixa.l);
  const style = {
    ...(embaixo ? { top: `${caixa.y + caixa.a}%` } : { bottom: `${100 - caixa.y}%` }),
    ...(pelaDireita ? { right: `${direita}%`, maxWidth: `${100 - direita}%` } : { left: `${caixa.x}%`, maxWidth: `${100 - caixa.x}%` }),
  };
  return (
    <div className="molde-barra-lugar" style={style}>
      {children}
    </div>
  );
}

/**
 * T2: a barra da caixa escolhida: tamanho, negrito, posição, giro, cor e "Caixa…" (o visual). Não
 * pega o foco ao aparecer; setas andam entre os botões; Esc volta o foco à caixa. Clicar nela não
 * cria nem tira a escolha da caixa.
 */
function BarraDaCaixa({ caixa, aberta, aoAbrir, aoMudar }) {
  function teclas(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.currentTarget.closest(".molde-folha")?.querySelector(".molde-escolhida")?.focus();
      return;
    }
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.target.tagName !== "BUTTON") return;
    const itens = [...e.currentTarget.querySelectorAll(".molde-barra-linha button, .molde-barra-linha select, .molde-barra-linha input")];
    const i = itens.indexOf(e.target);
    const prox = itens[(i + (e.key === "ArrowRight" ? 1 : -1) + itens.length) % itens.length];
    if (prox) {
      e.preventDefault();
      prox.focus();
    }
  }
  return (
    <div className="molde-barra" role="toolbar" aria-label="Letra e visual da caixa" onPointerDown={(e) => e.stopPropagation()} onKeyDown={teclas}>
      <div className="molde-barra-linha">
        <EscolherFonte dono={caixa} herdada compacto aoMudar={aoMudar} />
        <button className="botao botao-pequeno" aria-pressed={aberta} aria-expanded={aberta} onClick={aoAbrir} title="Fundo, borda, cantos, sombra e espaço da caixa">
          Fundo e borda…
        </button>
      </div>
      {aberta && <EscolherVisual dono={caixa} herdada rotulo="Visual desta caixa" aoMudar={aoMudar} />}
    </div>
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
function FolhaEditar({ rpg, folha, sel, nova, aoEscolher, aoCriar, aoMudarCaixa, aoTirar, sugestoes, aoTirarSugestao, aoTexto, fonte, visual, barra }) {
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
          style={lugarComLetra(fonte, visual, c)}
          tabIndex={0}
          role="button"
          aria-label={`Caixa ${nomeNaCaixa(c.campo)}`}
          title={c.campo}
          onPointerDown={(e) => arrastar(e, "mover", k)}
          onFocus={() => aoEscolher(k)}
          onKeyDown={(e) => teclas(e, k)}
        >
          <span className="molde-nome-campo" style={estiloDoNome(fonte, c.fonte)}>
            {nomeNaCaixa(c.campo)}
          </span>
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
          <span className="molde-nome-campo">{nomeNaCaixa(c.campo)}</span>
        </button>
      ))}
      <div ref={fantasma} className="molde-caixa molde-caixa-editar molde-fantasma" hidden />
      {sel !== null && folha.caixas[sel] && barra && <LugarDaBarra caixa={folha.caixas[sel]}>{barra}</LugarDaBarra>}
    </FundoDaFolha>
  );
}
