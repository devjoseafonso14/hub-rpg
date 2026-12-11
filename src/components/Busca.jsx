import { useEffect, useState } from "react";
import { procurarAcoes, soAcoes } from "../busca/acoes";
import { indicePara } from "../busca/indice";
import { acharPasta, separarPasta } from "../busca/procura";
import Icone, { iconePara } from "./Icone";

/**
 * Resultados da busca na sidebar: primeiro os arquivos cujo nome bate, depois os que têm o
 * termo no texto (.md e PDF), com trechos. Clicar abre; no conteúdo, abre já no trecho.
 * Com `pasta`, só procura dentro dela; `semPasta()` volta pro RPG inteiro.
 * `acoes` (busca de ações, ver `busca/acoes.js`) aparecem no topo; com ">", só elas. Fazer uma chama `aoFazer`.
 */
export default function ResultadosBusca({ rpg, termo, abrir, pasta = null, nomePasta, semPasta, acoes = [], aoFazer }) {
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

  // ações: termo atual, sem esperar (são poucas); com ">", nada de arquivos
  const achadas = procurarAcoes(acoes, termo);
  // "pasta:reinos dragão" = buscar "dragão" só na pasta reinos (a lupa da sidebar tem preferência)
  const filtro = separarPasta(atrasado);
  const pastaDigitada = !pasta && filtro.pasta !== null ? acharPasta(indice.itens, filtro.pasta) : null;
  const semPastaDigitada = !pasta && filtro.pasta !== null && !pastaDigitada;
  const r =
    soAcoes(atrasado) || semPastaDigitada
      ? { arquivos: [], conteudo: [] }
      : indice.buscar(filtro.termo, pasta ?? pastaDigitada);
  const { lendo, pdfsFeitos, pdfsTotal } = indice.progresso;
  const abrirNo = (item, destaque) => abrir({ ...item, destaque: { termo: filtro.termo, ...destaque } });

  // ↑/↓ andam pelos resultados (↑ no primeiro volta pro campo); Esc volta pro campo
  const teclas = (e) => {
    const campo = document.getElementById("busca-campo");
    if (e.key === "Escape") {
      e.stopPropagation();
      campo?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const todos = [...e.currentTarget.querySelectorAll(":is(.busca-item:not(:disabled), .busca-trecho)")];
    const i = todos.indexOf(document.activeElement);
    const alvo = e.key === "ArrowDown" ? todos[i + 1] : i <= 0 ? campo : todos[i - 1];
    alvo?.focus();
  };
  const fazer = (acao) => {
    aoFazer?.();
    acao.fazer();
  };

  return (
    <div className="busca-resultados" aria-live="polite" onKeyDown={teclas}>
      {lendo && (
        <p className="busca-status apagado">
          Lendo PDFs pra busca… {pdfsFeitos}/{pdfsTotal}
        </p>
      )}

      {achadas.length > 0 && (
        <section>
          <h3 className="busca-grupo">Ações</h3>
          <ul className="busca-lista">
            {achadas.map((a) => (
              <li key={a.id}>
                <button className="busca-item busca-acao" onClick={() => fazer(a)} disabled={a.desabilitada} title={a.dica}>
                  <span className="busca-nome">
                    <Icone nome={a.icone} />
                    {a.nome}
                    {a.atalho && <span className="busca-total">{a.atalho}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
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

      {!r.arquivos.length && !r.conteudo.length && !achadas.length && atrasado.trim() && (
        <p className="busca-status apagado">
          {lendo
            ? "Ainda lendo os arquivos…"
            : pasta
              ? `Nada em ${nomePasta}.`
              : semPastaDigitada
                ? `Nenhuma pasta “${filtro.pasta}”.`
                : pastaDigitada
                  ? `Nada em ${pastaDigitada}.`
                  : "Nada encontrado."}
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
