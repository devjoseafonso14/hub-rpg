import { useEffect, useMemo, useState } from "react";
import { loadData, saveData } from "../api";
import { Modal } from "../components/Dialogo";
import { acharEfeitos, compilar, lerPadroes, padroesDoTexto, rotuloDoEfeito } from "./efeitos.js";

// Fase F: os padrões de efeito do RPG (`.hub/efeitos.json`), lidos uma vez por RPG e guardados na
// memória; relidos só depois do "Salvar" do quadro. Sem timer.
const cache = new Map(); // rpg → { padroes, erro }

/** Fase F2: o importar acrescentou padrões neste RPG; a próxima ficha aberta relê. */
export const esquecerEfeitos = (rpg) => cache.delete(rpg);

/** → { padroes, erro, achados: { efeitos, avisos }, salvar(dados) } */
export function useEfeitos(rpg, campos, ficha) {
  const [info, setInfo] = useState(() => cache.get(rpg) ?? null);
  useEffect(() => {
    if (cache.has(rpg)) {
      setInfo(cache.get(rpg));
      return;
    }
    let vivo = true;
    setInfo(null);
    loadData(rpg, "efeitos").then(
      (d) => {
        const i = { padroes: lerPadroes(d), erro: null };
        cache.set(rpg, i);
        if (vivo) setInfo(i);
      },
      (e) => {
        // estragado: a ficha abre sem efeitos e o quadro não grava por cima; fora do cache, pra
        // reler na próxima ficha depois que o mestre arrumar o arquivo
        if (vivo) setInfo({ padroes: [], erro: String(e?.message ?? e) });
      },
    );
    return () => {
      vivo = false;
    };
    // trocar de ficha confere o cache de novo (o importar pode ter acrescentado padrões)
  }, [rpg, ficha]);
  const padroes = info?.padroes;
  const compilados = useMemo(() => compilar(padroes ?? []), [padroes]);
  const achados = useMemo(() => acharEfeitos(campos, compilados), [campos, compilados]);
  async function salvar(dados) {
    await saveData(rpg, "efeitos", dados);
    const i = { padroes: lerPadroes(dados), erro: null };
    cache.set(rpg, i);
    setInfo(i);
  }
  return { padroes: padroes ?? [], erro: info?.erro ?? null, carregando: !info, achados, salvar };
}

/** Cartão "Efeitos": cada efeito achado com a caixinha de ligar, e os que não bateram em cinza. */
export function CartaoEfeitos({ achados, desligados, travado, aoAlternar }) {
  const fora = new Set(desligados ?? []);
  if (!achados.efeitos.length && !achados.avisos.length) return null;
  return (
    <section className="ficha-efeitos" aria-label="Efeitos de habilidade">
      <h3 className="ficha-cartao-titulo">Efeitos</h3>
      <ul>
        {achados.efeitos.map((e) => (
          <li key={e.id}>
            <label title={`Padrão: ${e.padrao}`}>
              <input type="checkbox" checked={!fora.has(e.id)} disabled={travado} onChange={(ev) => aoAlternar(e.id, ev.target.checked)} />{" "}
              {rotuloDoEfeito(e)} <span className="apagado">em {e.alvo}</span>
            </label>
          </li>
        ))}
        {achados.avisos.map((a) => (
          <li key={a.id} className="apagado" title={`Padrão: ${a.padrao}`}>
            {a.texto}: {a.motivo} (não mexe em nada)
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Quadro "Padrões de efeito": um por linha; só grava no Salvar. */
export function QuadroPadroes({ ef, campos, aoFechar }) {
  const [texto, setTexto] = useState(() => ef.padroes.join("\n"));
  const [erroGravar, setErroGravar] = useState(null);
  const [gravando, setGravando] = useState(false);
  const { dados, erros } = useMemo(() => padroesDoTexto(texto), [texto]);
  const previa = useMemo(() => acharEfeitos(campos, compilar(dados.padroes)), [campos, dados]);
  async function salvar() {
    setGravando(true);
    try {
      await ef.salvar(dados);
      aoFechar();
    } catch (e) {
      setErroGravar(`Não salvou: ${e?.message ?? e}`);
    } finally {
      setGravando(false);
    }
  }
  return (
    <Modal titulo="Padrões de efeito" largo aoCancelar={aoFechar}>
      <p className="apagado">
        Um por linha, valendo pra todas as fichas deste RPG. Use {"{campo}"} pro nome do campo e {"{n}"} pra um número ou {"{dado}"} pra um dado
        (1d sem lados = do mesmo tipo). Ex.: Aumenta {"{campo}"} em +{"{n}"}. O efeito só vale se o campo existir na ficha, e a ficha não muda.
      </p>
      {ef.erro && <p className="aviso-erro">O arquivo de padrões não pôde ser lido ({ef.erro}). Arrume ou tire .hub/efeitos.json; nada é gravado por cima dele.</p>}
      <textarea className="campo" rows={8} aria-label="Padrões de efeito" value={texto} maxLength={21000} onChange={(e) => setTexto(e.target.value)} />
      {erros.map((e) => (
        <p key={e} className="aviso-erro">
          {e}
        </p>
      ))}
      <p className="apagado">
        Nesta ficha: {previa.efeitos.length} efeito(s){previa.avisos.length ? `, ${previa.avisos.length} sem campo` : ""}.
      </p>
      {erroGravar && <p className="aviso-erro">{erroGravar}</p>}
      <div className="modal-acoes">
        <button className="botao" onClick={aoFechar}>
          Cancelar
        </button>
        <button className="botao botao-principal" disabled={!!ef.erro || erros.length > 0 || gravando || ef.carregando} onClick={salvar}>
          Salvar
        </button>
      </div>
    </Modal>
  );
}
