import { useEffect, useState } from "react";
import { indicePara } from "../busca/indice";
import Icone, { iconePara } from "./Icone";

/**
 * Resultados da busca na sidebar: primeiro os arquivos cujo nome bate, depois os que têm o
 * termo no texto (.md e PDF), com trechos. Clicar abre; no conteúdo, abre já no trecho.
 * Com `pasta`, só procura dentro dela; `semPasta()` volta pro RPG inteiro.
 */
export default function ResultadosBusca({ rpg, termo, abrir, pasta = null, nomePasta, semPasta }) {
  const indice = indicePara(rpg);
  const [, setVersao] = useState(0);
  const [atrasado, setAtrasado] = useState(termo);

  useEffect(() => indice.ouvir(() => setVersao((v) => v + 1)), [indice]);
  useEffect(() => indice.preparar(), [indice]); // garante a leitura dos textos (o foco no campo já pede)
  // espera a pessoa parar de digitar um instante
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(termo), 120);
    return () => clearTimeout(t);
  }, [termo]);

  const r = indice.buscar(atrasado, pasta);
  const { lendo, pdfsFeitos, pdfsTotal } = indice.progresso;
  const abrirNo = (item, destaque) => abrir({ ...item, destaque: { termo: atrasado.trim(), ...destaque } });

  return (
    <div className="busca-resultados" aria-live="polite">
      {lendo && (
        <p className="busca-status apagado">
          Lendo PDFs pra busca… {pdfsFeitos}/{pdfsTotal}
        </p>
      )}

      {r.arquivos.length > 0 && (
        <section>
          <h3 className="busca-grupo">Arquivos</h3>
          <ul className="busca-lista">
            {r.arquivos.map((item) => (
              <li key={item.caminho}>
                <button className="busca-item" onClick={() => abrir(item)} title={item.caminho}>
                  <span className="busca-nome">
                    <Icone nome={iconePara(item.extensao)} />
                    {item.nome}
                    {item.extensao && item.extensao !== "md" && <span className="arvore-ext">{item.extensao}</span>}
                  </span>
                  <span className="busca-caminho">{item.caminho}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.conteudo.length > 0 && (
        <section>
          <h3 className="busca-grupo">No texto</h3>
          <ul className="busca-lista">
            {r.conteudo.map(({ item, total, trechos, paginas }) => (
              <li key={item.caminho} className="busca-doc">
                <button
                  className="busca-item"
                  onClick={() => abrirNo(item, { pagina: paginas[0] ?? null, paginas })}
                  title={item.caminho}
                >
                  <span className="busca-nome">
                    <Icone nome={iconePara(item.extensao)} />
                    {item.nome}
                    {item.extensao === "pdf" && <span className="arvore-ext">pdf</span>}
                    <span className="busca-total">{total}×</span>
                  </span>
                  <span className="busca-caminho">{item.caminho}</span>
                </button>
                {trechos.map((t, i) => (
                  <button
                    key={i}
                    className="busca-trecho"
                    onClick={() => abrirNo(item, { pagina: t.pagina ?? null, paginas })}
                  >
                    {t.pagina && <span className="busca-pagina">p. {t.pagina}</span>}
                    {t.antes}
                    <mark>{t.achado}</mark>
                    {t.depois}
                  </button>
                ))}
              </li>
            ))}
          </ul>
          {r.maisConteudo > 0 && <p className="busca-status apagado">E mais {r.maisConteudo} arquivos.</p>}
        </section>
      )}

      {!r.arquivos.length && !r.conteudo.length && atrasado.trim() && (
        <p className="busca-status apagado">
          {lendo ? "Ainda lendo os arquivos…" : pasta ? `Nada em ${nomePasta}.` : "Nada encontrado."}
        </p>
      )}
      {!r.arquivos.length && !r.conteudo.length && atrasado.trim() && pasta && !lendo && (
        <button className="botao botao-pequeno busca-tudo" onClick={semPasta}>
          Buscar no RPG inteiro
        </button>
      )}
    </div>
  );
}
