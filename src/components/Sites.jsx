import { useEffect, useRef, useState } from "react";
import { loadData, openSite, saveData } from "../api";
import { pastasDe, trocarPasta as trocarPastaDe } from "../pastas";
import { Modal } from "./Dialogo";
import BotaoIcone from "./BotaoIcone";
import Icone from "./Icone";

// sugestões de quem ainda não tem lista própria
const INICIAIS = [
  { nome: "Tabletop Audio", url: "https://tabletopaudio.com/" },
  { nome: "Roll20", url: "https://app.roll20.net/" },
];

/** "www.site.com/x" → "https://www.site.com/x". null se não for endereço de site. */
function lerEndereco(texto) {
  const t = texto.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Botão "Sites": favoritos do RPG. Com `aoAbrir(site)`, o clique abre num painel e o ↗ abre numa
 * janela separada; sem, abre sempre em janela. `aberto`/`aoMudar` (opcionais) deixam quem usa abrir
 * de fora (busca de ações); `criando` abre já com o campo de pasta nova.
 */
export default function BotaoSites({ rpg, aoAbrir, aberto: deFora, aoMudar, criando = false }) {
  const [interno, setInterno] = useState(false);
  const aberto = deFora ?? interno;
  const mudar = aoMudar ?? setInterno;
  return (
    <>
      <BotaoIcone icone="globo" rotulo="Sites" data-dica="sites" onClick={() => mudar(true)} />
      {aberto && <Sites rpg={rpg} aoAbrir={aoAbrir} aoFechar={() => mudar(false)} comecarCriando={criando} />}
    </>
  );
}

/**
 * O arquivo é uma lista só: site = { nome, url, pasta? }; pasta criada = { pasta }, sem url (assim
 * ela existe mesmo vazia). Site sem `pasta` fica solto, no começo. As contas das pastas: `src/pastas.js`.
 */

function Sites({ rpg, aoAbrir, aoFechar, comecarCriando = false }) {
  const [itens, setItens] = useState(null); // null = carregando (ou arquivo estragado: não grava por cima)
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState(null); // url do site, ou "pasta:Nome"
  const [criando, setCriando] = useState(comecarCriando); // só vale ao abrir
  const [fechadas, setFechadas] = useState(() => new Set());
  const [alvo, setAlvo] = useState(null); // onde o site arrastado vai cair
  const [erro, setErro] = useState(null);
  const arrastado = useRef(null);

  useEffect(() => {
    loadData(rpg, "sites")
      .then((s) => setItens(s ?? INICIAIS))
      .catch((e) => setErro(String(e)));
  }, [rpg]);

  function mudar(novos) {
    setItens(novos);
    setEditando(null);
    saveData(rpg, "sites", novos).catch((e) => setErro(`Não deu pra salvar: ${e}`));
  }

  const abrirJanela = (url) =>
    openSite(url)
      .then(aoFechar)
      .catch((e) => setErro(`Não deu pra abrir: ${e}`));

  function abrir(site) {
    if (!aoAbrir) return abrirJanela(site.url);
    aoAbrir(site);
    aoFechar();
  }

  function adicionar(e) {
    e.preventDefault();
    const url = lerEndereco(texto);
    if (!url) return setErro("Esse endereço não parece de um site. Exemplo: tabletopaudio.com");
    setErro(null);
    setTexto("");
    if (!itens.some((s) => s.url === url)) mudar([...itens, { nome: new URL(url).hostname.replace(/^www\./, ""), url }]);
  }

  const pastas = pastasDe(itens ?? []);

  function criarPasta(nome) {
    setCriando(false);
    if (!pastas.includes(nome)) mudar([...itens, { pasta: nome }]);
  }
  // renomear pra uma que já existe junta as duas; sem nome novo, desfaz a pasta e solta os sites
  const trocarPasta = (antiga, nova) => mudar(trocarPastaDe(itens, antiga, nova, (s) => s.url));

  function soltar(e, pasta, antesDe) {
    e.preventDefault();
    e.stopPropagation();
    const url = arrastado.current;
    setAlvo(null);
    if (!url || url === antesDe) return;
    const resto = itens.filter((s) => s.url !== url);
    const i = antesDe ? resto.findIndex((s) => s.url === antesDe) : resto.length;
    mudar(resto.toSpliced(i, 0, { ...itens.find((s) => s.url === url), pasta }));
  }
  const receber = (chave, pasta, antesDe) => ({
    onDragOver: (e) => {
      if (!arrastado.current) return;
      e.preventDefault();
      e.stopPropagation();
      setAlvo(chave);
    },
    onDrop: (e) => soltar(e, pasta, antesDe),
  });

  const linha = (s) =>
    editando === s.url ? (
      <li key={s.url}>
        <Editar
          nome={s.nome}
          pasta={s.pasta}
          pastas={pastas}
          aoCancelar={() => setEditando(null)}
          aoSalvar={(nome, pasta) => mudar(itens.map((x) => (x === s ? { ...x, nome, pasta } : x)))}
        />
      </li>
    ) : (
      <li
        key={s.url}
        className={alvo === s.url ? "site linha-hover site-alvo" : "site linha-hover"}
        draggable
        onDragStart={(e) => {
          arrastado.current = s.url;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", s.url);
        }}
        onDragEnd={() => {
          arrastado.current = null;
          setAlvo(null);
        }}
        {...receber(s.url, s.pasta, s.url)}
      >
        <button type="button" onClick={() => abrir(s)} title={s.url}>
          <span>{s.nome}</span>
          <span className="apagado site-endereco">{s.url}</span>
        </button>
        {aoAbrir && <Acao icone="fora" rotulo="Abrir em janela separada" de={s.nome} aoClicar={() => abrirJanela(s.url)} />}
        <Acao icone="editar" rotulo="Mudar nome ou pasta" de={s.nome} aoClicar={() => setEditando(s.url)} />
        <Acao icone="fechar" rotulo="Tirar da lista" de={s.nome} aoClicar={() => mudar(itens.filter((x) => x !== s))} />
      </li>
    );

  const sites = itens?.filter((s) => s.url) ?? [];
  return (
    <Modal titulo="Sites" aoCancelar={aoFechar}>
      {erro && <p className="aviso-erro">{erro}</p>}
      {itens && (
        <>
          <div className="sites-lista">
            <ul className="lista-escolha" {...receber("solto", undefined)}>
              {itens.length === 0 && <li className="apagado">Nenhum site salvo.</li>}
              {sites.filter((s) => !s.pasta).map(linha)}
              {alvo && pastas.length > 0 && (
                <li className={alvo === "solto" ? "apagado site-alvo" : "apagado"}>Solte aqui pra deixar fora das pastas</li>
              )}
            </ul>
            {pastas.map((p) => {
              const dentro = sites.filter((s) => s.pasta === p);
              const aberta = !fechadas.has(p);
              const chave = `pasta:${p}`;
              return (
                <section key={p} className="site-pasta" {...receber(chave, p)}>
                  {editando === chave ? (
                    <Editar nome={p} aoCancelar={() => setEditando(null)} aoSalvar={(nome) => trocarPasta(p, nome)} />
                  ) : (
                    <div className={alvo === chave ? "site linha-hover site-alvo" : "site linha-hover"}>
                      <button
                        type="button"
                        className="site-pasta-nome"
                        aria-expanded={aberta}
                        onClick={() => setFechadas((f) => (aberta ? new Set(f).add(p) : new Set([...f].filter((x) => x !== p))))}
                      >
                        <Icone nome="pasta" />
                        {p}
                        <span className="apagado">{dentro.length}</span>
                      </button>
                      <Acao icone="editar" rotulo="Renomear pasta" de={p} aoClicar={() => setEditando(chave)} />
                      <Acao icone="fechar" rotulo="Desfazer pasta (os sites ficam)" de={p} aoClicar={() => trocarPasta(p)} />
                    </div>
                  )}
                  {aberta && (
                    <ul className="lista-escolha">
                      {dentro.map(linha)}
                      {dentro.length === 0 && <li className="apagado">Vazia. Arraste um site pra cá.</li>}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
          <form className="site-novo" onSubmit={adicionar}>
            <input
              className="campo"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder="Endereço do site"
              aria-label="Endereço do site"
            />
            <button className="botao" disabled={!texto.trim()}>
              Adicionar
            </button>
          </form>
          {criando && <Editar nome="" aoCancelar={() => setCriando(false)} aoSalvar={criarPasta} />}
        </>
      )}
      <div className="modal-acoes">
        {itens && !criando && (
          <button className="botao" onClick={() => setCriando(true)}>
            <Icone nome="pasta" />
            Nova pasta
          </button>
        )}
        <button className="botao" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  );
}

function Acao({ icone, rotulo, de, aoClicar }) {
  return (
    <button type="button" className="site-tirar acao-hover" onClick={aoClicar} aria-label={`${rotulo}: ${de}`} title={rotulo}>
      <Icone nome={icone} />
    </button>
  );
}

/** Troca o nome e, com `pastas`, também a pasta. */
function Editar({ nome, pasta = "", pastas, aoSalvar, aoCancelar }) {
  const [novo, setNovo] = useState(nome);
  const [onde, setOnde] = useState(pasta);
  return (
    <form
      className="site-novo"
      onSubmit={(e) => {
        e.preventDefault();
        if (novo.trim()) aoSalvar(novo.trim(), onde || undefined);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation(); // sem isto fecharia o diálogo todo
        aoCancelar();
      }}
    >
      <input
        className="campo"
        autoFocus
        onFocus={(e) => e.target.select()}
        value={novo}
        onChange={(e) => setNovo(e.target.value)}
        placeholder={nome ? "" : "Nome da pasta"}
        maxLength={100}
        aria-label="Nome"
      />
      {pastas?.length > 0 && (
        <select className="campo" value={onde} onChange={(e) => setOnde(e.target.value)} aria-label="Pasta">
          <option value="">Sem pasta</option>
          {pastas.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      )}
      <button className="botao" disabled={!novo.trim()}>
        Salvar
      </button>
    </form>
  );
}
