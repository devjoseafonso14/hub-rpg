import { useEffect, useState } from "react";
import { loadData, openSite, saveData } from "../api";
import { Modal } from "./Dialogo";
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
 * janela separada; sem, abre sempre em janela.
 */
export default function BotaoSites({ rpg, className, aoAbrir }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className={className} data-dica="sites" title="Sites" onClick={() => setAberto(true)}>
        <Icone nome="globo" />
        Sites
      </button>
      {aberto && <Sites rpg={rpg} aoAbrir={aoAbrir} aoFechar={() => setAberto(false)} />}
    </>
  );
}

function Sites({ rpg, aoAbrir, aoFechar }) {
  const [sites, setSites] = useState(null); // null = carregando (ou arquivo estragado: não grava por cima)
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState(null);

  useEffect(() => {
    loadData(rpg, "sites")
      .then((s) => setSites(s ?? INICIAIS))
      .catch((e) => setErro(String(e)));
  }, [rpg]);

  function mudar(novos) {
    setSites(novos);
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
    if (!sites.some((s) => s.url === url)) mudar([...sites, { nome: new URL(url).hostname.replace(/^www\./, ""), url }]);
  }

  return (
    <Modal titulo="Sites" aoCancelar={aoFechar}>
      {erro && <p className="aviso-erro">{erro}</p>}
      {sites && (
        <>
          <ul className="lista-escolha">
            {sites.length === 0 && <li className="apagado">Nenhum site salvo.</li>}
            {sites.map((s) => (
              <li key={s.url} className="site">
                <button type="button" onClick={() => abrir(s)}>
                  <span>{s.nome}</span>
                  <span className="apagado">{s.url}</span>
                </button>
                {aoAbrir && (
                  <button
                    type="button"
                    className="site-tirar"
                    onClick={() => abrirJanela(s.url)}
                    aria-label={`Abrir ${s.nome} em janela separada`}
                    title="Abrir em janela separada"
                  >
                    <Icone nome="fora" />
                  </button>
                )}
                <button
                  type="button"
                  className="site-tirar"
                  onClick={() => mudar(sites.filter((x) => x.url !== s.url))}
                  aria-label={`Tirar ${s.nome}`}
                  title="Tirar da lista"
                >
                  <Icone nome="fechar" />
                </button>
              </li>
            ))}
          </ul>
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
        </>
      )}
      <div className="modal-acoes">
        <button className="botao" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  );
}
