// Fase G: importar um pacote de ficha (.hubficha) no RPG. O Rust escolhe o arquivo, confere tudo e
// diz onde cada coisa vai ficar; só grava no "Importar" da prévia, sem sobrescrever nem apagar nada.
import { useEffect, useRef, useState } from "react";
import { cancelFicha, importFicha, previewFicha } from "../api";
import { esquecerEfeitos } from "../ficha/EfeitosFicha.jsx";
import Icone from "./Icone";
import { Modal } from "./Dialogo";

const linha = (d, rotulo) => (d.reusa ? `${rotulo}: ${d.destino} (já tem igual: usa o que existe)` : `${rotulo}: ${d.destino}${d.destino !== d.origem ? " (nome livre)" : ""}`);

/** Ficha importada na tela do RPG, esperando o próximo layout abrir pra ir pro Editar (por RPG). */
const paraAbrir = new Map();
/** O Workspace pega (e tira) a ficha importada pra abrir no Editar. */
export function pegarFichaImportada(rpg) {
  const c = paraAbrir.get(rpg) ?? null;
  paraAbrir.delete(rpg);
  return c;
}

/** Importando agora: a Prévia que some por causa do Importar não cancela o pacote. */
const importando = { current: false };

/** Escolher, prévia e importar. `aoImportado(caminho)` com a ficha que entrou. */
function useImportarFicha(rpg, aoImportado) {
  const [previa, setPrevia] = useState(null); // { id, plano }
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);
  const [levarPadroes, setLevarPadroes] = useState(true); // fase F2: a caixinha da prévia

  async function escolher() {
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const r = await previewFicha(rpg);
      if (r) {
        setLevarPadroes(true);
        setPrevia(r);
      }
      return !!r;
    } catch (e) {
      setErro(String(e));
      return true;
    } finally {
      setOcupado(false);
    }
  }

  function cancelar() {
    setPrevia(null);
    cancelFicha().catch(() => {});
  }

  async function importar() {
    if (!previa || ocupado) return;
    const { id } = previa;
    setOcupado(true);
    importando.current = true;
    setPrevia(null);
    try {
      const e = await importFicha(rpg, id, levarPadroes);
      if (e.padroes > 0) esquecerEfeitos(rpg); // a ficha aberta relê os padrões
      const entrou = [e.ficha && `a ficha "${e.ficha}"`, e.molde && `o molde "${e.molde}"`, ...e.fundos.map((f) => `o fundo "${f}"`)].filter(Boolean);
      if (e.padroes > 0) entrou.push(`${e.padroes} padrão(ões) de efeito`);
      const texto = `${entrou.length ? `Entrou: ${entrou.join(", ")}.` : "Nada novo entrou."}${e.reusados.length ? ` Já tinha: ${e.reusados.join(", ")}.` : ""}${
        e.erro_padroes ? ` Os padrões de efeito não entraram (${e.erro_padroes}).` : ""
      }`;
      if (e.erro) setErro(`Parou no meio (${e.erro}). ${texto} Nada foi apagado.`);
      else setAviso(texto);
      if (e.ficha) aoImportado(e.ficha);
    } catch (err) {
      setErro(String(err));
    } finally {
      importando.current = false;
      setOcupado(false);
    }
  }
  return { previa, ocupado, aviso, erro, escolher, cancelar, importar, levarPadroes, setLevarPadroes };
}

/** Fase F2: o que acontece com os padrões de efeito do pacote (só entram as linhas que faltam). */
function LinhaPadroes({ e, i }) {
  if (e.erro) return <li className="aviso-erro">Padrões de efeito: os deste RPG não puderam ser lidos ({e.erro}); os do pacote não entram.</li>;
  const partes = [];
  if (e.novos.length) partes.push(`${e.novos.length} novo(s) entram no fim da sua lista`);
  if (e.iguais) partes.push(`${e.iguais} você já tem`);
  if (e.sobram) partes.push(`${e.sobram} não cabem (até 100)`);
  return (
    <li>
      {e.novos.length > 0 ? (
        <label title={e.novos.join("\n")}>
          <input type="checkbox" checked={i.levarPadroes} onChange={(ev) => i.setLevarPadroes(ev.target.checked)} /> Padrões de efeito: {partes.join(", ")}.
        </label>
      ) : (
        <>Padrões de efeito: {partes.join(", ")}.</>
      )}
    </li>
  );
}

function Previa({ i }) {
  const p = i.previa?.plano;
  // saiu da tela com a prévia aberta (sem Cancelar nem Importar): o Rust solta o pacote
  const aberta = !!p;
  useEffect(() => {
    if (!aberta) return;
    return () => {
      if (!importando.current) cancelFicha().catch(() => {});
    };
  }, [aberta]);
  if (!p) return null;
  return (
    <Modal titulo="Importar ficha" aoCancelar={i.cancelar}>
      <p className="apagado">Nada é substituído nem apagado. Vai entrar:</p>
      <ul>
        <li>{linha(p.ficha, "Ficha")}</li>
        {p.molde && (
          <li>
            Molde: {p.molde.nome}
            {p.molde.reusa ? " (já tem igual: usa o que existe)" : ""}
          </li>
        )}
        {p.fundos.map((d) => (
          <li key={d.origem}>{linha(d, "Fundo")}</li>
        ))}
        {p.efeitos && <LinhaPadroes e={p.efeitos} i={i} />}
      </ul>
      <div className="pacote-acoes">
        <button className="botao botao-pequeno" onClick={i.cancelar}>
          Cancelar
        </button>
        <button className="botao botao-pequeno botao-principal" disabled={i.ocupado} onClick={i.importar}>
          Importar
        </button>
      </div>
    </Modal>
  );
}

/** Na tela do RPG: a ficha que entrar abre no Editar quando um layout abrir. */
export default function ImportarFicha({ rpg }) {
  const i = useImportarFicha(rpg, (caminho) => paraAbrir.set(rpg, caminho));
  return (
    <section className="pacote">
      <p className="apagado">Recebeu uma ficha pronta do mestre (arquivo .hubficha)? Importe aqui.</p>
      <div className="pacote-acoes">
        <button className="botao botao-pequeno" disabled={i.ocupado} onClick={i.escolher}>
          <Icone nome="pasta" />
          Importar ficha
        </button>
      </div>
      {i.aviso && (
        <p className="pacote-aviso" role="status">
          {i.aviso} Abra um layout: a ficha abre no Editar pra preencher.
        </p>
      )}
      {i.erro && <p className="aviso-erro">{i.erro}</p>}
      <Previa i={i} />
    </section>
  );
}

/** No Ctrl+K do layout: escolhe o arquivo na hora; a ficha que entrar abre no Editar (`aoImportado`). */
export function ImportarFichaAgora({ rpg, aoImportado, aoFechar }) {
  const i = useImportarFicha(rpg, aoImportado);
  const comecou = useRef(false); // uma escolha só (o StrictMode roda o efeito duas vezes)
  useEffect(() => {
    if (comecou.current) return;
    comecou.current = true;
    i.escolher().then((escolheu) => !escolheu && aoFechar());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (comecou.current && !i.ocupado && !i.previa && (i.aviso || i.erro)) aoFechar(i.erro ? { erro: i.erro } : { aviso: i.aviso });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i.ocupado, i.previa, i.aviso, i.erro]);
  const cancelar = () => (i.cancelar(), aoFechar());
  return <Previa i={{ ...i, cancelar }} />;
}
