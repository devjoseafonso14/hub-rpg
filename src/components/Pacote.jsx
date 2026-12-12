// Exportar e importar o que o mestre montou no HUB (layouts, mesa de som, sites, portraits, cor, card e
// estado das fichas) num .json só.
// Os arquivos do RPG não entram. Quem abre o seletor, confere e grava é o Rust (pacote.rs).
import { useState } from "react";
import { exportRpg, importRpg, pickImport } from "../api";
import { recarregarMesa } from "../som/canal";
import { avisoExportado, cardMuda, contar, detalheCard, detalheEstados, entrouNovo, totalEstados } from "../pacote";
import Icone from "./Icone";
import { Modal } from "./Dialogo";

/** aoImportar({ cor, card }) depois que algo entrou. */
export default function Pacote({ rpg, aoImportar }) {
  const [tela, setTela] = useState(null); // "exportar" | { conteudo, previa }
  const [aviso, setAviso] = useState(null);
  const [erro, setErro] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  async function rodar(fn) {
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      await fn();
    } catch (e) {
      setErro(String(e));
    } finally {
      setOcupado(false);
    }
  }

  const exportar = (partes) =>
    rodar(async () => {
      setTela(null);
      const r = await exportRpg(rpg, partes);
      if (r) setAviso(avisoExportado(r));
    });

  const escolher = () =>
    rodar(async () => {
      const r = await pickImport(rpg);
      if (r) setTela(r);
    });

  const importar = (partes) =>
    rodar(async () => {
      const { conteudo } = tela;
      setTela(null);
      const e = await importRpg(rpg, conteudo, partes);
      const entrou = [
        e.layouts && contar(e.layouts, "layout", "layouts"),
        e.listas && contar(e.listas, "lista de som", "listas de som"),
        e.sites && contar(e.sites, "site", "sites"),
        e.portraits && contar(e.portraits, "portrait", "portraits"),
        e.arranjos && contar(e.arranjos, "arranjo de portraits", "arranjos de portraits"),
        e.cor && "a cor",
        ...entrouNovo(e),
      ].filter(Boolean);
      setAviso(entrou.length ? `Entrou: ${entrou.join(", ")}.` : "Nada novo: você já tem tudo isso.");
      if (partes.mesa || partes.portraits) recarregarMesa(rpg);
      aoImportar(e);
    });

  return (
    <section className="pacote">
      <p className="apagado">
        Leve seus layouts, listas de som, sites, o card e o estado das fichas pra outro PC, ou mande pra um amigo.
      </p>
      <div className="pacote-acoes">
        <button className="botao botao-pequeno" disabled={ocupado} onClick={() => setTela("exportar")}>
          <Icone nome="salvar" />
          Exportar
        </button>
        <button className="botao botao-pequeno" disabled={ocupado} onClick={escolher}>
          <Icone nome="pasta" />
          Importar
        </button>
      </div>
      {aviso && <p className="pacote-aviso" role="status">{aviso}</p>}
      {erro && <p className="aviso-erro">{erro}</p>}

      {tela === "exportar" && <Exportar aoCancelar={() => setTela(null)} aoConfirmar={exportar} />}
      {tela?.previa && <Importar previa={tela.previa} aoCancelar={() => setTela(null)} aoConfirmar={importar} />}
    </section>
  );
}

const PARTES = [
  { id: "layouts", nome: "Layouts" },
  { id: "mesa", nome: "Mesa de som" },
  { id: "sites", nome: "Sites favoritos" },
  { id: "portraits", nome: "Portraits da live" },
  { id: "card", nome: "Card do RPG" },
  { id: "estado", nome: "Estado das fichas" },
  { id: "cor", nome: "Cor do RPG" },
];

/** Detalhe das caixinhas novas na exportação. */
const NA_EXPORTACAO = {
  card: "descrição, sistema, mestre, jogadores e capa",
  estado: "números, condições e anotações de cada ficha",
};

// Os links das câmeras dão acesso à câmera de cada jogador: só vão (ou entram) se o mestre marcar.
const LINKS = { id: "links_camera", nome: "Links das câmeras", detalhe: "quem tiver o arquivo pode ver a câmera dos jogadores" };
/** As escolhas, com "Links das câmeras" logo depois de "Portraits" (só com os portraits marcados). */
const comLinks = (opcoes, partes) =>
  opcoes.flatMap((p) => (p.id === "portraits" && partes.portraits ? [p, LINKS] : [p]));
/** Sem portraits marcados, os links não vão. */
const limpar = (partes) => ({ ...partes, links_camera: Boolean(partes.portraits && partes.links_camera) });

function Exportar({ aoCancelar, aoConfirmar }) {
  const [partes, setPartes] = useState({ layouts: true, mesa: true, sites: true, portraits: true, links_camera: false, card: true, estado: true, cor: true });
  const final = limpar(partes);
  const opcoes = PARTES.map((p) => ({ ...p, detalhe: NA_EXPORTACAO[p.id] }));
  return (
    <Modal titulo="Exportar" aoCancelar={aoCancelar}>
      <p className="apagado">
        Vai tudo num arquivo só. Os textos, imagens e áudios do RPG não vão junto: quem importar precisa ter a mesma pasta.
      </p>
      <Escolhas partes={partes} setPartes={setPartes} opcoes={comLinks(opcoes, partes)} />
      <Acoes
        rotulo="Escolher onde salvar"
        parado={!Object.values(final).some(Boolean)}
        aoCancelar={aoCancelar}
        aoConfirmar={() => aoConfirmar(final)}
      />
    </Modal>
  );
}

function Importar({ previa, aoCancelar, aoConfirmar }) {
  const novos = (lista) => lista.filter((i) => !i.igual);
  const opcoes = PARTES.map((p) => {
    if (p.id === "cor") return { ...p, existe: !!previa.cor, detalhe: "troca a cor atual" };
    if (p.id === "card") return { ...p, existe: !!previa.card, detalhe: detalheCard(previa.card) };
    if (p.id === "estado") return { ...p, existe: totalEstados(previa.estados) > 0, detalhe: detalheEstados(previa.estados) };
    const lista = previa[p.id === "mesa" ? "listas" : p.id];
    const n = novos(lista);
    return {
      ...p,
      existe: lista.length > 0,
      detalhe: n.length ? n.map((i) => i.nome).join(", ") : "você já tem tudo",
    };
  }).filter((p) => p.existe);
  const [partes, setPartes] = useState({
    layouts: previa.layouts.length > 0,
    mesa: previa.listas.length > 0,
    sites: previa.sites.length > 0,
    portraits: previa.portraits.length > 0,
    links_camera: false,
    card: cardMuda(previa.card),
    estado: previa.estados.novos.length > 0,
    cor: false,
  });
  const { estados } = previa;
  const final = limpar(partes);
  const comOsLinks = previa.links_camera ? comLinks(opcoes, partes) : opcoes;
  return (
    <Modal titulo={`Importar de “${previa.rpg}”`} aoCancelar={aoCancelar}>
      <p className="apagado">Nada do que você já tem é apagado ou trocado. Nome repetido ganha um número.</p>
      {opcoes.length === 0 && <p>Este arquivo está vazio.</p>}
      {estados.ignorados > 0 && (
        <p className="apagado">{contar(estados.ignorados, "estado de ficha com problema fica", "estados de fichas com problema ficam")} de fora.</p>
      )}
      <Escolhas partes={partes} setPartes={setPartes} opcoes={comOsLinks} />
      {previa.sites_nos_layouts.length > 0 && (
        <Detalhes titulo={`Os layouts abrem ${contar(previa.sites_nos_layouts.length, "site", "sites")}`} itens={previa.sites_nos_layouts} />
      )}
      {previa.faltando.length > 0 && (
        <Detalhes
          titulo={`${contar(previa.faltando.length, "arquivo não está", "arquivos não estão")} neste RPG`}
          itens={previa.faltando}
        />
      )}
      {previa.capa_faltando && <Detalhes titulo="A capa não está neste RPG e não entra" itens={[previa.capa_faltando]} />}
      {estados.ja_tem.length > 0 && (
        <Detalhes
          titulo={`${contar(estados.ja_tem.length, "ficha já tem", "fichas já têm")} estado aqui e fica como está`}
          itens={estados.ja_tem}
        />
      )}
      {estados.sem_ficha.length > 0 && (
        <Detalhes
          titulo={`${contar(estados.sem_ficha.length, "ficha não está", "fichas não estão")} neste RPG: o estado não entra`}
          itens={estados.sem_ficha}
        />
      )}
      <Acoes
        rotulo="Importar"
        parado={!Object.values(final).some(Boolean)}
        aoCancelar={aoCancelar}
        aoConfirmar={() => aoConfirmar(final)}
      />
    </Modal>
  );
}

function Escolhas({ partes, setPartes, opcoes }) {
  return (
    <div className="pacote-partes">
      {opcoes.map((p) => (
        <label key={p.id}>
          <input
            type="checkbox"
            checked={partes[p.id]}
            onChange={(e) => setPartes({ ...partes, [p.id]: e.target.checked })}
          />
          <span>
            {p.nome}
            {p.detalhe && <small className="apagado">{p.detalhe}</small>}
          </span>
        </label>
      ))}
    </div>
  );
}

function Detalhes({ titulo, itens }) {
  return (
    <details className="pacote-detalhes">
      <summary>{titulo}</summary>
      <ul>
        {itens.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </details>
  );
}

function Acoes({ rotulo, parado, aoCancelar, aoConfirmar }) {
  return (
    <div className="modal-acoes">
      <button className="botao" onClick={aoCancelar}>
        Cancelar
      </button>
      <button className="botao botao-principal" disabled={parado} onClick={aoConfirmar}>
        {rotulo}
      </button>
    </div>
  );
}
