import { useEffect, useState } from "react";
import { listMoldes, loadMolde, saveMolde } from "../api";
import EditorMolde, { EscolherFundo, EscolherPagina } from "./EditorMolde.jsx";
import { LIM, acharMolde, ehPdf, mesmoMolde, moldeNovo, rascunhoDepoisDeSalvar, validarMolde } from "./moldes.js";

// rascunhos do editor de molde, por RPG e molde: só na memória (trocar de aba não perde nada)
const rascunhosMolde = new Map();
const chaveMolde = (rpg, arquivo, ficha) => `${rpg}\n${arquivo ?? `novo:${ficha}`}`;

/**
 * Os moldes do RPG e o que a ficha pede (`molde:`): { lista, achado, aviso, molde, erro, recarregar }.
 * Lê só ao abrir a faixa, ao trocar o nome e depois de salvar (nada fica olhando o disco).
 */
export function useMolde(rpg, nome) {
  const [versao, setVersao] = useState(0);
  const [lista, setLista] = useState(null);
  const [lido, setLido] = useState(null); // { arquivo, molde } | { arquivo, erro }
  useEffect(() => {
    let vivo = true;
    listMoldes(rpg).then(
      (l) => vivo && setLista(l),
      () => vivo && setLista([]),
    );
    return () => {
      vivo = false;
    };
  }, [rpg, versao]);
  const { molde: achado, aviso } = acharMolde(lista, nome);
  const arquivo = achado?.arquivo ?? null;
  useEffect(() => {
    if (!arquivo) return setLido(null);
    let vivo = true;
    loadMolde(rpg, arquivo).then(
      (m) => vivo && setLido({ arquivo, molde: m }),
      (e) => vivo && setLido({ arquivo, erro: String(e?.message ?? e) }),
    );
    return () => {
      vivo = false;
    };
  }, [rpg, arquivo, versao]);
  const atual = lido?.arquivo === arquivo ? lido : null;
  return {
    lista,
    achado,
    aviso: lista && nome ? aviso : null,
    molde: atual?.molde ?? null,
    erro: atual?.erro ?? null,
    recarregar: () => setVersao((v) => v + 1),
  };
}

/** O rascunho do molde desta ficha (ou do molde novo dela) e se tem mudança. */
export function useRascunhoMolde(rpg, ficha, m) {
  const chave = chaveMolde(rpg, m.achado?.arquivo, ficha);
  const [, setVersao] = useState(0);
  const atual = rascunhosMolde.get(chave) ?? null;
  const trocar = (r) => {
    if (r) rascunhosMolde.set(chave, r);
    else rascunhosMolde.delete(chave);
    setVersao((v) => v + 1);
  };
  const sujo = !!atual && !mesmoMolde(atual.molde, atual.original);
  return { r: atual, trocar, sujo };
}

/**
 * Modo "Molde" da faixa: com molde, o editor de caixas (Salvar explícito); sem, escolher um que já
 * existe (vai pro Editar da ficha, salvo no Salvar de lá) ou criar um novo com uma imagem do RPG.
 */
export default function ModoMolde({ rpg, nome, campos, m, rm, aoEscolher, aoMensagem, aoSair }) {
  const [novoNome, setNovoNome] = useState(nome || "");
  const [imagem, setImagem] = useState("");
  const [pagina, setPagina] = useState(0); // 0 = "Todas" (PDF inteiro); imagem ignora
  const [total, setTotal] = useState(null); // páginas do PDF escolhido (null = ainda não contou ou falhou)
  const [escolhido, setEscolhido] = useState("");
  const [salvando, setSalvando] = useState(false);

  // molde existente: o rascunho começa igual ao arquivo
  useEffect(() => {
    if (!rm.r && m.molde && m.achado) rm.trocar({ arquivo: m.achado.arquivo, original: m.molde, molde: m.molde });
  });

  if (m.lista === null) return <p className="apagado">carregando…</p>;
  if (m.erro && !rm.r) return <p className="aviso-erro">O molde "{nome}" não pôde ser lido ({m.erro}). Arrume ou tire o arquivo em .hub/moldes; nada é gravado por cima dele.</p>;

  if (rm.r) {
    const motivo = validarMolde(rm.r.molde);
    async function salvar() {
      setSalvando(true);
      try {
        const feito = await saveMolde(rpg, rm.r.molde, rm.r.arquivo);
        rm.trocar(rascunhoDepoisDeSalvar(rm.r, feito));
        m.recarregar();
        aoMensagem({ texto: `Molde "${feito.nome}" salvo.`, erro: false });
        if (!m.achado || m.achado.arquivo !== feito.arquivo) aoEscolher(feito.nome);
      } catch (e) {
        aoMensagem({ texto: `Não salvou o molde: ${e?.message ?? e}`, erro: true });
      } finally {
        setSalvando(false);
      }
    }
    return (
      <>
        <div className="ficha-adicionar molde-cabecalho">
          <span className="secao">Molde: {rm.r.molde.nome}</span>
          <button className="botao botao-pequeno botao-principal" disabled={!rm.sujo || !!motivo || salvando} title={motivo ?? undefined} onClick={salvar}>
            Salvar o molde
          </button>
          <button className="botao botao-pequeno" disabled={salvando} onClick={() => (rm.trocar(null), aoSair())}>
            {rm.sujo ? "Descartar" : "Fechar"}
          </button>
          {motivo && rm.sujo && <span className="ficha-texto-aviso">{motivo}</span>}
        </div>
        <EditorMolde rpg={rpg} molde={rm.r.molde} setMolde={(molde) => rm.trocar({ ...rm.r, molde })} campos={campos} />
      </>
    );
  }

  const outros = m.lista;
  return (
    <div className="molde-escolher">
      {m.aviso && <p className="apagado">{m.aviso}</p>}
      {outros.length > 0 && (
        <div className="ficha-adicionar">
          <select className="campo campo-pequeno" aria-label="Molde que já existe" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
            <option value="">molde que já existe…</option>
            {outros.map((x) => (
              <option key={x.arquivo} value={x.nome}>
                {x.nome}
              </option>
            ))}
          </select>
          <button className="botao botao-pequeno" disabled={!escolhido} onClick={() => aoEscolher(escolhido)}>
            Usar nesta ficha
          </button>
        </div>
      )}
      <form
        className="ficha-adicionar"
        onSubmit={(e) => {
          e.preventDefault();
          // "Todas" sem saber o total (contando ou falhou) fica na página 1, nunca um molde vazio
          const novo = ehPdf(imagem) ? moldeNovo(novoNome, imagem, total ? pagina : pagina || 1, total ?? 0) : moldeNovo(novoNome, imagem);
          if (validarMolde(novo)) return;
          rm.trocar({ arquivo: null, original: null, molde: novo });
        }}
      >
        Novo molde:
        <input className="campo campo-pequeno" aria-label="Nome do molde" placeholder="Nome" maxLength={60} value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
        <EscolherFundo valor={imagem} aoMudar={(v) => (setImagem(v), setPagina(0), setTotal(null))} />
        <EscolherPagina rpg={rpg} arquivo={imagem} valor={pagina} aoMudar={setPagina} comTodas aoTotal={setTotal} />
        {ehPdf(imagem) && pagina === 0 && total > LIM.folhas && <span className="ficha-texto-aviso">O molde pega as {LIM.folhas} primeiras páginas.</span>}
        <button className="botao botao-pequeno" type="submit" disabled={!novoNome.trim() || !imagem}>
          Criar
        </button>
      </form>
      <p className="apagado">O molde novo só vira arquivo (em .hub/moldes) no "Salvar o molde".</p>
    </div>
  );
}
