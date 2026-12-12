import { useEffect, useMemo, useRef, useState } from "react";
import { exportFicha, readRaw, writeFile } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import { Perguntar } from "../components/Dialogo";
import CartoesFicha from "./CartoesFicha.jsx";
import { calcular, formatar, lerCampos } from "./campos.js";
import { linhaDaRolagem, noHistorico, rolar } from "./dados.js";
import EditorFicha from "./EditorFicha.jsx";
import { criarRascunho, definirMolde, emBranco, moldeDe, paraObjeto, planejar, resumo, salvarRascunho } from "./editarCabecalho.js";
import FichaNoMolde from "./FichaNoMolde.jsx";
import { usarHistorico } from "./historico.js";
import MoldeEditarFicha from "./MoldeEditarFicha.jsx";
import ModoMolde, { useMolde, useRascunhoMolde } from "./ModoMolde.jsx";
import { caixasOrfas } from "./moldes.js";
import { CartaoEfeitos, QuadroPadroes, useEfeitos } from "./EfeitosFicha.jsx";
import { ligados } from "./efeitos.js";
import { alternarEfeito, gravado, largarCampos, limparOrfaos, moverCampos, mudarNotas, porCondicao, tirarCondicao } from "./estado.js";
import { mensagemDoResultado, mudancasParaGravar, textoDaConfirmacao, trocarValores } from "./gravarNaFicha.js";
import { carregarEstado, chaveDe, descarregarEstados, mudarEstado, resetarEstado, useEstados } from "./useEstados.js";

export { formatar };
export { CampoNumero } from "./CampoNumero.jsx";

// rascunhos do modo Editar, por ficha: só na memória (trocar de arquivo e voltar não perde o que foi feito)
const rascunhos = new Map();
// fichas com molde que o mestre pôs pra ver em cartões (só na memória)
const emCartoes = new Set();

/** Texto do resumo do Salvar, numa linha. */
function textoDoResumo(res) {
  const partes = [];
  if (res.adicionados.length) partes.push(`Adicionar: ${res.adicionados.join(", ")}.`);
  if (res.renomeados.length) partes.push(`Renomear: ${res.renomeados.join(", ")}.`);
  if (res.mudados.length) partes.push(`Mudar: ${res.mudados.join(", ")}.`);
  if (res.tirados.length) partes.push(`Tirar: ${res.tirados.join(", ")}.`);
  if (res.quebrados.length) partes.push(`Estas contas vão parar de funcionar: ${res.quebrados.join(", ")}.`);
  if (res.perdas.length) partes.push(`Atenção: ${res.perdas.join("; ")}.`);
  partes.push("A versão anterior fica guardada.");
  return partes.join(" ");
}

/**
 * Faixa "Em jogo" em cima de uma ficha .md (etapa 10 + ficha modular, fase A): os campos do
 * cabeçalho em cartões (−/+, bônus, dados que rolam), condições e anotações. O que muda vai pro
 * estado da ficha (`.hub/estado/`); o .md só muda no "Gravar na ficha", com confirmação.
 */
export default function PainelFicha({ rpg, ficha, cabecalho, ordem, caminhos, aoFechar, modoInicial = "usar", aoSujo }) {
  const campos = useMemo(() => lerCampos(cabecalho, caminhos, ordem), [cabecalho, caminhos, ordem]);
  const f = useEstados((s) => s.fichas[chaveDe(rpg, ficha)]);
  const dados = f?.dados;
  const ef = useEfeitos(rpg, campos, ficha);
  const desligados = dados?.desligados;
  const ativos = useMemo(() => ligados(ef.achados.efeitos, desligados), [ef.achados, desligados]);
  const calc = useMemo(() => calcular(campos, dados, ativos), [campos, dados, ativos]);
  const [verPadroes, setVerPadroes] = useState(false);
  const [resetando, setResetando] = useState(false);
  const [condicao, setCondicao] = useState("");
  const [historico, setHistorico] = useState([]); // rolagens: só na memória, some ao trocar de ficha
  const [verHistorico, setVerHistorico] = useState(false);
  const [gravar, setGravar] = useState(null); // null | [mudanças] (pedindo confirmação)
  const [gravando, setGravando] = useState(false);
  const [mensagem, setMensagem] = useState(null);
  const esperando = useRef([]); // caminhos gravados no .md, esperando a ficha recarregar
  const chave = chaveDe(rpg, ficha);
  const [modo, setModo] = useState(modoInicial); // "usar" | "editar" | "molde"
  const nomeMolde = typeof cabecalho?.molde === "string" ? cabecalho.molde.trim() : "";
  const m = useMolde(rpg, nomeMolde);
  const rm = useRascunhoMolde(rpg, ficha, m);
  const [cartoes, setCartoes] = useState(() => emCartoes.has(chave));
  const [falhaImagem, setFalhaImagem] = useState(null);
  useEffect(() => {
    setCartoes(emCartoes.has(chave));
    setFalhaImagem(null);
  }, [chave, m.molde]);
  const verMolde = modo === "usar" && !!nomeMolde && !!m.molde && !cartoes && !falhaImagem;
  const avisoMolde = !nomeMolde
    ? null
    : (m.erro && `O molde "${nomeMolde}" não pôde ser lido (${m.erro}).`) ||
      m.aviso ||
      falhaImagem ||
      (m.molde && caixasOrfas(m.molde, campos) > 0 && `${caixasOrfas(m.molde, campos)} caixa(s) do molde apontam pra campos que esta ficha não tem.`) ||
      null;
  const [rascunho, setRascunho] = useState(() => rascunhos.get(chave) ?? null);
  const [erroEditar, setErroEditar] = useState(null);
  const [pedirSalvar, setPedirSalvar] = useState(false);
  const [descartar, setDescartar] = useState(null); // null | "cancelar" | "fechar"
  const [exportar, setExportar] = useState(null); // fase G: { branco } enquanto escolhe (antes do `if (!f) return`)
  const res = useMemo(() => (rascunho ? resumo(rascunho) : null), [rascunho]);
  const sujo = !!res && !res.vazio;
  const setR = (novo) => {
    rascunhos.set(chave, novo);
    setRascunho(novo);
  };
  // T3: desfazer/refazer da ficha no molde (Editar). Mudança por fora (formulário, Cancelar, Salvar)
  // zera o histórico; nada disso grava: o arquivo só muda no Salvar do Editar.
  const histR = usarHistorico(rascunho, setR);
  const [noMolde, setNoMolde] = useState(false);
  function atalhosR(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || pedirSalvar || descartar) return;
    if (e.target.closest?.("input, textarea, select, [contenteditable='true']")) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) histR.desfazer();
    else if (k === "y" || (k === "z" && e.shiftKey)) histR.refazer();
    else return;
    e.preventDefault();
  }

  useEffect(() => {
    setRascunho(rascunhos.get(chave) ?? null);
    setErroEditar(null);
    setNoMolde(false);
  }, [chave]);

  // a tela de texto do mesmo arquivo fica desligada enquanto há rascunho (os dois nunca disputam)
  useEffect(() => {
    aoSujo?.(sujo);
  }, [sujo, aoSujo]);
  useEffect(() => () => aoSujo?.(false), [aoSujo]);

  // entrar no Editar lê o arquivo uma vez (sem rascunho guardado)
  useEffect(() => {
    if (modo !== "editar" || rascunhos.has(chave)) return;
    let vivo = true;
    readRaw(rpg, ficha).then(
      ({ texto }) => {
        if (!vivo) return;
        const r = criarRascunho(texto, cabecalho, caminhos, ordem);
        rascunhos.set(chave, r);
        setRascunho(r);
      },
      (e) => vivo && setErroEditar(`Não deu pra abrir a ficha: ${e?.message ?? e}`),
    );
    return () => {
      vivo = false;
    };
    // só ao entrar no Editar (ou trocar de ficha): o cabeçalho novo não refaz o rascunho
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, chave]);

  /** Põe `molde: nome` no rascunho do Editar (o .md só muda no Salvar de lá). */
  async function escolherMolde(nome) {
    try {
      let r = rascunhos.get(chave);
      if (!r) r = criarRascunho((await readRaw(rpg, ficha)).texto, cabecalho, caminhos, ordem);
      const novo = definirMolde(r, nome);
      if (moldeDe(novo) !== nome) throw new Error('o "molde:" desta ficha está escrito de um jeito que o HUB não reescreve; troque no editor de texto');
      setR(novo);
      setModo("editar");
      setMensagem({ texto: `"molde: ${nome}" foi posto no Editar. Clique em Salvar pra gravar na ficha.`, erro: false });
    } catch (e) {
      setMensagem({ texto: `Não deu pra pôr o molde: ${e?.message ?? e}`, erro: true });
    }
  }

  function largarRascunho() {
    rascunhos.delete(chave);
    setRascunho(null);
    setNoMolde(false); // o próximo Editar abre no formulário
    setModo("usar");
  }

  async function salvarEdicao() {
    setPedirSalvar(false);
    setGravando(true);
    try {
      await descarregarEstados(rpg, ficha);
      const mapa = await salvarRascunho({ writeFile }, rpg, ficha, rascunho);
      // o .md já foi; agora o que estava mexido em jogo segue os nomes novos
      const levou = !mapa.size || f.situacao === "ok";
      if (mapa.size && levou) mudarEstado(rpg, ficha, (d) => moverCampos(d, mapa));
      // fase D: valor fixo não tem estado em jogo; o que havia nele sai (voltar a número não o traz de volta)
      const fixos = lerCampos(paraObjeto(rascunho.raiz)).lista.filter((n) => n.tipo === "valor").map((n) => n.caminho);
      if (fixos.length && f.situacao === "ok") mudarEstado(rpg, ficha, (d) => largarCampos(d, fixos));
      largarRascunho();
      setMensagem({ texto: levou ? "Ficha salva." : "Ficha salva. O que estava em jogo nos campos renomeados não foi levado (o estado guardado não pôde ser lido).", erro: !levou });
    } catch (e) {
      const t = String(e?.message ?? e);
      setMensagem({
        texto: t.includes("conflito") ? "O arquivo da ficha mudou fora do HUB: nada foi gravado. O rascunho continua aqui." : `Não salvou: ${t}`,
        erro: true,
      });
    } finally {
      setGravando(false);
    }
  }

  // sem mudança, o rascunho não fica guardado: o .md pode mudar (Gravar na ficha, editor de texto) e o
  // próximo Editar tem que ler o arquivo de novo
  function voltarPraUsar() {
    if (!sujo) {
      rascunhos.delete(chave);
      setRascunho(null);
    }
    setModo("usar");
  }

  const fechar = () => (sujo || rm.sujo ? setDescartar("fechar") : (largarRascunho(), rm.trocar(null), aoFechar()));

  useEffect(() => {
    carregarEstado(rpg, ficha);
    setHistorico([]);
    setVerHistorico(false);
    setMensagem(null);
    esperando.current = [];
    return () => void descarregarEstados(rpg, ficha);
  }, [rpg, ficha]);

  // a ficha recarregou depois do "Gravar": quem agora já diz o valor em jogo perde atual/base
  useEffect(() => {
    if (!esperando.current.length) return;
    const prontos = esperando.current.filter(({ caminho, valor }) => {
      const n = campos.porCaminho.get(caminho);
      return n && (n.tipo === "numero" ? n.valor : n.atual) === valor;
    });
    if (!prontos.length) return;
    esperando.current = esperando.current.filter((x) => !prontos.includes(x));
    mudarEstado(rpg, ficha, (d) => prontos.reduce((e, { caminho }) => gravado(e, caminho), d));
  }, [campos, rpg, ficha]);

  if (!f) return null;
  const mudar = (fn) => mudarEstado(rpg, ficha, fn);
  const travado = f.situacao !== "ok";
  const situacao =
    f.situacao === "carregando"
      ? "carregando…"
      : f.situacao === "so-leitura"
        ? "só leitura"
        : f.gravacao === "erro"
          ? "não salvou"
          : f.gravacao === "salvo"
            ? "salvo"
            : null;

  function aoRolar(titulo, caminho) {
    const r = calc.get(caminho);
    if (r?.tipo !== "dados") return;
    setHistorico((h) => noHistorico(h, linhaDaRolagem(titulo, rolar(r.partes))));
  }

  /** Fase G: exporta o pacote (ficha em branco ou como está + molde + fundos). Só lê; o Rust pergunta onde salvar. */
  async function exportarPacote() {
    const branco = exportar?.branco;
    setExportar(null);
    setGravando(true);
    try {
      const { texto } = await readRaw(rpg, ficha);
      let saida = texto;
      if (branco) {
        const p = planejar(emBranco(criarRascunho(texto, cabecalho, caminhos, ordem)));
        if (p.erro) throw new Error(p.erro);
        saida = p.texto;
      }
      const nome = await exportFicha(rpg, ficha, saida, nomeMolde && m.achado ? m.achado.arquivo : null);
      if (nome) setMensagem({ texto: `Pacote exportado em "${nome}".`, erro: false });
    } catch (e) {
      setMensagem({ texto: `Não exportou: ${e?.message ?? e}`, erro: true });
    } finally {
      setGravando(false);
    }
  }

  /** Fase D: rolagem de uma caixa do molde (partes já prontas, nada muda na ficha). */
  function aoRolarPartes(titulo, partes) {
    setHistorico((h) => noHistorico(h, linhaDaRolagem(titulo, rolar(partes))));
  }

  async function confirmarGravar() {
    const mudancas = gravar;
    setGravar(null);
    setGravando(true);
    try {
      await descarregarEstados(rpg, ficha);
      const { texto } = await readRaw(rpg, ficha);
      const r = trocarValores(texto, mudancas);
      if (r.gravados.length) {
        await writeFile(rpg, ficha, r.texto, texto);
        const valores = new Map(mudancas.map((m) => [m.caminho, m.depois]));
        esperando.current = r.gravados.map((caminho) => ({ caminho, valor: valores.get(caminho) }));
      }
      setMensagem({ texto: mensagemDoResultado(campos, r), erro: r.fora.length > 0 });
    } catch (e) {
      const t = String(e?.message ?? e);
      setMensagem({
        texto: t.includes("conflito") ? "O arquivo da ficha mudou fora do HUB: nada foi gravado. Confira e tente de novo." : `Não gravou: ${t}`,
        erro: true,
      });
    } finally {
      setGravando(false);
    }
  }

  const mudancas = f.situacao === "ok" ? mudancasParaGravar(campos, f.dados) : [];

  function addCondicao(e) {
    e.preventDefault();
    mudar((d) => porCondicao(d, condicao));
    setCondicao("");
  }

  return (
    <section className="ficha-faixa" aria-label="Controlar a ficha">
      <div className="ficha-topo">
        <span className="secao">Em jogo</span>
        {situacao && (
          <span
            className={f.gravacao === "erro" || travado ? "ficha-situacao ficha-situacao-erro" : "ficha-situacao"}
            role="status"
            title={f.gravacao === "erro" ? f.erroGravar : "O que muda em jogo fica guardado à parte; o arquivo da ficha só muda no Gravar na ficha"}
          >
            {situacao}
          </span>
        )}
        <span className="ficha-modo" role="group" aria-label="Modo">
          <button className="botao botao-pequeno" aria-pressed={modo === "usar"} onClick={voltarPraUsar}>
            Usar
          </button>
          <button
            className="botao botao-pequeno"
            aria-pressed={modo === "editar"}
            title="Montar a ficha: o arquivo só muda no Salvar"
            onClick={() => (setMensagem(null), setModo("editar"))}
          >
            Editar{sujo ? " •" : ""}
          </button>
          <button
            className="botao botao-pequeno"
            aria-pressed={modo === "molde"}
            title="A ficha desenhada em cima de uma imagem do RPG"
            onClick={() => (setMensagem(null), setModo("molde"))}
          >
            Molde{rm.sujo ? " •" : ""}
          </button>
        </span>
        {modo === "molde" ? null : modo === "editar" ? (
          <>
            <button className="botao botao-pequeno botao-principal" disabled={!sujo || !!res?.erro || gravando} onClick={() => setPedirSalvar(true)}>
              Salvar
            </button>
            <button className="botao botao-pequeno" disabled={!rascunho || gravando} onClick={() => (sujo ? setDescartar("cancelar") : largarRascunho())}>
              Cancelar
            </button>
          </>
        ) : (
          <>
        <button
          className="botao botao-pequeno"
          title="Leva os valores em jogo (sem os bônus) pro arquivo da ficha"
          onClick={() => (setMensagem(null), setGravar(mudancas))}
          disabled={travado || gravando || mudancas.length === 0}
        >
          Gravar na ficha
        </button>
        <button className="botao botao-pequeno ficha-resetar" onClick={() => setResetando(true)} disabled={f.situacao === "carregando"}>
          Resetar
        </button>
        <button
          className="botao botao-pequeno"
          title="Padrões que leem as habilidades da ficha e somam nos campos (valem pro RPG todo)"
          onClick={() => (setMensagem(null), setVerPadroes(true))}
        >
          Efeitos
        </button>
        {nomeMolde && m.molde && !falhaImagem && (
          <button
            className="botao botao-pequeno"
            aria-pressed={cartoes}
            onClick={() => {
              if (cartoes) emCartoes.delete(chave);
              else emCartoes.add(chave);
              setCartoes(!cartoes);
            }}
          >
            {cartoes ? "Ver no molde" : "Cartões"}
          </button>
        )}
        {exportar ? (
          <span className="ficha-adicionar">
            <label>
              <input type="checkbox" checked={exportar.branco} onChange={(e) => setExportar({ branco: e.target.checked })} /> em branco
            </label>
            <button className="botao botao-pequeno botao-principal" disabled={gravando} onClick={exportarPacote}>
              Exportar
            </button>
            <button className="botao botao-pequeno" onClick={() => setExportar(null)}>
              Cancelar
            </button>
          </span>
        ) : (
          <button
            className="botao botao-pequeno"
            title="Um arquivo com a ficha, o molde e o fundo, pra mandar pro jogador"
            disabled={gravando || f.situacao === "carregando"}
            onClick={() => (setMensagem(null), setExportar({ branco: true }))}
          >
            Exportar pacote
          </button>
        )}
          </>
        )}
        <BotaoIcone icone="fechar" rotulo="Fechar a faixa" onClick={fechar} />
      </div>

      {f.situacao === "so-leitura" && (
        <p className="aviso-erro">
          O que estava guardado desta ficha não pôde ser lido ({f.erro}). Nada vai ser gravado até você usar "Resetar".
        </p>
      )}
      {campos.cortados && <p className="apagado">A ficha tem campos demais: aparecem só os 200 primeiros.</p>}
      {campos.avisos.map((a) => (
        <p key={a} className="apagado">
          {a}
        </p>
      ))}
      {mensagem && (
        <p className={mensagem.erro ? "aviso-erro" : "apagado"} role="status">
          {mensagem.texto}
        </p>
      )}
      {modo === "molde" && (
        <ModoMolde
          rpg={rpg}
          nome={nomeMolde}
          campos={campos}
          m={m}
          rm={rm}
          aoEscolher={escolherMolde}
          aoMensagem={setMensagem}
          aoSair={() => setModo("usar")}
        />
      )}
      {modo === "usar" && avisoMolde && <p className="apagado">{avisoMolde}</p>}
      {modo === "usar" && ef.erro && <p className="apagado">Os padrões de efeito não puderam ser lidos ({ef.erro}): a ficha aparece sem efeitos.</p>}
      {modo === "editar" && (
        <>
          {erroEditar && <p className="aviso-erro">{erroEditar}</p>}
          {res?.erro && <p className="aviso-erro">{res.erro}</p>}
          {!rascunho && !erroEditar && <p className="apagado">carregando…</p>}
          {rascunho && m.molde && (
            <div className="ficha-adicionar">
              <button className="botao botao-pequeno" aria-pressed={noMolde} onClick={() => setNoMolde(!noMolde)} title="Mudar os valores direto nas caixas do molde">
                {noMolde ? "Ver o formulário" : "Ver no molde"}
              </button>
              {noMolde && (
                <>
                  <button className="botao botao-pequeno" disabled={!histR.podeDesfazer} onMouseDown={(e) => e.preventDefault()} onClick={histR.desfazer} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
                    ↶
                  </button>
                  <button className="botao botao-pequeno" disabled={!histR.podeRefazer} onMouseDown={(e) => e.preventDefault()} onClick={histR.refazer} title="Refazer (Ctrl+Y)" aria-label="Refazer">
                    ↷
                  </button>
                  <span className="apagado">Clique numa caixa pra mudar. Conta e dado ficam no formulário. Nada vai pro arquivo até o Salvar.</span>
                </>
              )}
            </div>
          )}
          {rascunho &&
            (noMolde && m.molde ? (
              <div tabIndex={-1} className="molde-editor" onKeyDown={atalhosR} onPointerUpCapture={histR.soltar} onBlurCapture={histR.soltar}>
                <MoldeEditarFicha rpg={rpg} molde={m.molde} r={rascunho} aoMudar={histR.mudar} />
              </div>
            ) : (
              <EditorFicha rpg={rpg} ficha={ficha} r={rascunho} setR={setR} />
            ))}
        </>
      )}
      {modo === "usar" && historico.length > 0 && (
        <div className="ficha-rolagem" role="status" aria-label="Rolagens">
          <Rolagem linha={historico[0]} />
          {historico.length > 1 && (
            <BotaoIcone
              icone={verHistorico ? "subir" : "descer"}
              rotulo={verHistorico ? "Esconder as rolagens anteriores" : "Ver as rolagens anteriores"}
              onClick={() => setVerHistorico(!verHistorico)}
            />
          )}
          {verHistorico && (
            <ol className="ficha-rolagens">
              {historico.slice(1).map((l, i) => (
                <li key={i}>
                  <Rolagem linha={l} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {modo === "usar" && (
        <>
      {sujo && <p className="apagado">Há mudanças no Editar ainda não salvas.</p>}
      {verMolde ? (
        <FichaNoMolde
          rpg={rpg}
          molde={m.molde}
          campos={campos}
          calc={calc}
          travado={travado}
          mudar={mudar}
          aoRolar={aoRolar}
          aoRolarPartes={aoRolarPartes}
          aoErro={(e) => setFalhaImagem(`A imagem do molde não abriu (${e}): a ficha aparece em cartões.`)}
        />
      ) : (
        <CartoesFicha campos={campos} calc={calc} dados={f.dados} travado={travado} mudar={mudar} aoRolar={aoRolar} />
      )}

      <CartaoEfeitos
        achados={ef.achados}
        desligados={desligados}
        travado={travado}
        aoAlternar={(id, sim) => mudar((d) => limparOrfaos(alternarEfeito(d, id, sim), ef.achados.efeitos.map((x) => x.id)))}
      />

      <div className="ficha-condicoes">
        {f.dados.condicoes.map((c, i) => (
          <span key={`${c}-${i}`} className="ficha-condicao">
            {c}
            <BotaoIcone icone="fechar" rotulo={`Tirar ${c}`} disabled={travado} onClick={() => mudar((d) => tirarCondicao(d, i))} />
          </span>
        ))}
        <form onSubmit={addCondicao}>
          <input
            className="campo campo-pequeno"
            placeholder="+ condição"
            aria-label="Nova condição"
            value={condicao}
            maxLength={60}
            disabled={travado}
            onChange={(e) => setCondicao(e.target.value)}
          />
        </form>
      </div>

      <textarea
        className="campo ficha-notas"
        rows={2}
        placeholder="Anotações"
        aria-label="Anotações"
        maxLength={4000}
        disabled={travado}
        value={f.dados.notas}
        onChange={(e) => mudar((d) => mudarNotas(d, e.target.value))}
      />
        </>
      )}

      {verPadroes && <QuadroPadroes ef={ef} campos={campos} aoFechar={() => setVerPadroes(false)} />}
      {resetando && (
        <Perguntar
          titulo="Resetar a ficha?"
          texto="Os números voltam aos da ficha, os bônus somem e as condições e anotações são apagadas. O arquivo da ficha não muda."
          opcoes={[{ rotulo: "Resetar", perigo: true, acao: () => (setResetando(false), resetarEstado(rpg, ficha)) }]}
          aoCancelar={() => setResetando(false)}
        />
      )}
      {gravar && (
        <Perguntar
          titulo="Gravar na ficha?"
          texto={`Estes valores vão pro arquivo da ficha (os bônus não vão; a versão anterior fica guardada): ${textoDaConfirmacao(campos, gravar)}`}
          opcoes={[{ rotulo: "Gravar", principal: true, acao: confirmarGravar }]}
          aoCancelar={() => setGravar(null)}
        />
      )}
      {pedirSalvar && res && (
        <Perguntar
          titulo="Salvar a ficha?"
          texto={textoDoResumo(res)}
          opcoes={[
            res.quebrados.length
              ? { rotulo: "Salvar mesmo assim", perigo: true, acao: salvarEdicao }
              : { rotulo: "Salvar", principal: true, acao: salvarEdicao },
          ]}
          aoCancelar={() => setPedirSalvar(false)}
        />
      )}
      {descartar && (
        <Perguntar
          titulo={descartar === "fechar" ? "Fechar sem salvar?" : "Descartar as mudanças do Editar?"}
          texto="O que você montou no Editar ou no molde e ainda não salvou vai sumir. Nenhum arquivo muda."
          opcoes={[
            {
              rotulo: "Descartar",
              perigo: true,
              acao: () => {
                const fecharTambem = descartar === "fechar";
                setDescartar(null);
                largarRascunho();
                if (fecharTambem) rm.trocar(null);
                if (fecharTambem) aoFechar();
              },
            },
          ]}
          aoCancelar={() => setDescartar(null)}
        />
      )}
    </section>
  );
}

function Rolagem({ linha }) {
  const classe = linha.marca ? `ficha-rolagem-linha rolagem-${linha.marca}` : "ficha-rolagem-linha";
  return (
    <span className={classe}>
      {linha.marca && <strong className="rolagem-marca">{linha.marca === "critico" ? "Crítico!" : "Falha crítica"}</strong>}
      <span>{linha.titulo}</span> <span className="apagado">{linha.expressao}</span> <span className="apagado">{linha.detalhe}</span>{" "}
      <strong>= {linha.total}</strong>
    </span>
  );
}
