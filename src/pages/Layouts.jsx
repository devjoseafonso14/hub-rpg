import { useCallback, useEffect, useState } from "react";
import { deleteLayout, listLayouts } from "../api";
import { useNav } from "../store";
import { afeta, useVersao } from "../mudancas";
import { Perguntar } from "../components/Dialogo";

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

/** Tela de um RPG: layouts salvos + "Criar layout". */
export default function Layouts() {
  const { rpg, irInicio, abrirLayout } = useNav();
  const [layouts, setLayouts] = useState(undefined); // undefined = carregando
  const [erro, setErro] = useState(null);
  const [apagando, setApagando] = useState(null); // layout que espera confirmação

  const carregar = useCallback(() => {
    return listLayouts(rpg.pasta)
      .then(setLayouts)
      .catch((e) => setErro(String(e)));
  }, [rpg.pasta]);

  // lista recarrega sozinha quando um layout é criado/apagado fora daqui
  const versao = useVersao((aviso) => afeta(aviso, rpg.pasta, (c) => c.startsWith(".hub/layouts")));
  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  async function apagar(layout) {
    setApagando(null);
    try {
      await deleteLayout(rpg.pasta, layout.arquivo);
      await carregar();
    } catch (e) {
      setErro(`Não deu pra apagar: ${e}`);
    }
  }

  const criar = () => abrirLayout({ nome: "Novo layout" });
  const vazio = layouts && layouts.length === 0;

  return (
    <div className="pagina">
      <button className="voltar" onClick={irInicio}>
        ← RPGs
      </button>
      <header className="cabecalho">
        <div>
          <h1 className="titulo">{rpg.nome}</h1>
          {rpg.descricao && <p className="subtitulo">{rpg.descricao}</p>}
        </div>
        {layouts && !vazio && (
          <button className="botao botao-principal" onClick={criar}>
            Criar layout
          </button>
        )}
      </header>

      {erro && <p className="aviso-erro">{erro}</p>}
      {layouts === undefined && !erro && <p className="apagado">Carregando…</p>}

      {vazio && (
        <section className="vazio">
          <h2>Nenhum layout ainda</h2>
          <p className="apagado">
            Um layout é um arranjo de painéis (fichas, mapas, regras) que você monta uma vez e
            abre de uma vez na sessão.
          </p>
          <button className="botao botao-principal botao-grande" onClick={criar}>
            Criar layout
          </button>
        </section>
      )}

      {layouts && layouts.length > 0 && (
        <>
          <h2 className="secao">Layouts</h2>
          <ul className="lista">
            {layouts.map((l, i) => (
              <li key={l.arquivo} className="lista-item entra" style={{ "--ordem": Math.min(i, 12) }}>
                <button className="linha" onClick={() => abrirLayout(l)}>
                  <span className="linha-nome">{l.nome}</span>
                  {l.modificado && (
                    <span className="apagado">
                      editado em {formatoData.format(new Date(l.modificado))}
                    </span>
                  )}
                </button>
                <button
                  className="linha-acao"
                  onClick={() => setApagando(l)}
                  aria-label={`Apagar o layout ${l.nome}`}
                  title="Apagar layout"
                >
                  Apagar
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {apagando && (
        <Perguntar
          titulo={`Apagar “${apagando.nome}”?`}
          texto="Só o layout é apagado; os arquivos do RPG não são tocados. Não dá pra desfazer."
          aoCancelar={() => setApagando(null)}
          opcoes={[{ rotulo: "Apagar", perigo: true, acao: () => apagar(apagando) }]}
        />
      )}
    </div>
  );
}
