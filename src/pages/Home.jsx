import { useCallback, useEffect, useState } from "react";
import { getRoot, listRpgs, pickRoot } from "../api";
import { useNav } from "../store";
import { useVersao } from "../mudancas";
import { useUrlArquivo } from "../viewers/arquivos";
import { extensao } from "../viewers/caminhos";

/** Tela inicial: lista de RPGs da pasta raiz + "Trocar pasta". */
export default function Home() {
  const abrirRpg = useNav((s) => s.abrirRpg);
  const [raiz, setRaiz] = useState(undefined); // undefined = carregando
  const [rpgs, setRpgs] = useState([]);
  const [erro, setErro] = useState(null);
  const [escolhendo, setEscolhendo] = useState(false);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await getRoot();
      setRaiz(r);
      setRpgs(r ? await listRpgs() : []);
    } catch (e) {
      setRpgs([]); // não deixa a lista da pasta anterior na tela junto com o erro
      setErro(String(e));
    }
  }, []);

  // RPG novo, renomeado ou rpg.json editado: recarrega a lista
  const versao = useVersao(() => true);
  useEffect(() => {
    carregar();
  }, [carregar, versao]);

  async function trocarPasta() {
    setEscolhendo(true);
    try {
      const nova = await pickRoot();
      if (nova) await carregar();
    } catch (e) {
      setErro(String(e));
    } finally {
      setEscolhendo(false);
    }
  }

  const botaoPasta = (
    <button
      className={raiz ? "botao" : "botao botao-principal"}
      onClick={trocarPasta}
      disabled={escolhendo}
    >
      {escolhendo ? "Escolhendo…" : raiz ? "Trocar pasta" : "Escolher pasta"}
    </button>
  );

  return (
    <div className="pagina">
      <header className="cabecalho">
        <div>
          <h1 className="titulo">HUB de RPG</h1>
          {raiz && (
            <p className="subtitulo" title={raiz}>
              {raiz}
            </p>
          )}
        </div>
        {raiz && botaoPasta}
      </header>

      {erro && <p className="aviso-erro">{erro}</p>}

      {raiz === undefined && !erro && <p className="apagado">Carregando…</p>}

      {raiz === null && (
        <section className="vazio">
          <h2>Escolha a pasta dos seus RPGs</h2>
          <p className="apagado">
            Cada subpasta dela vira um RPG. O HUB nunca altera os arquivos dos seus RPGs.
          </p>
          {botaoPasta}
        </section>
      )}

      {raiz && rpgs.length === 0 && !erro && (
        <section className="vazio">
          <h2>Nenhum RPG nesta pasta</h2>
          <p className="apagado">
            Crie uma subpasta para cada RPG (por exemplo, <code>Campanha Sombria</code>) ou escolha
            outra pasta.
          </p>
        </section>
      )}

      {rpgs.length > 0 && (
        <ul className="grade">
          {rpgs.map((rpg, i) => (
            <li key={rpg.pasta} className="entra" style={{ "--ordem": Math.min(i, 12) }}>
              <button className="cartao" onClick={() => abrirRpg(rpg)}>
                <Capa rpg={rpg} />
                <span className="cartao-texto">
                  <span className="cartao-nome">{rpg.nome}</span>
                  {rpg.descricao && <span className="cartao-desc">{rpg.descricao}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Capa do `rpg.json` (imagem do próprio RPG) ou, sem ela, a inicial do nome. */
function Capa({ rpg }) {
  const ext = rpg.capa ? extensao(rpg.capa) : "";
  const { url } = useUrlArquivo(rpg.pasta, rpg.capa ?? null, ext);
  if (url) return <img className="monograma capa" src={url} alt="" />;
  return (
    <span className="monograma" aria-hidden="true">
      {rpg.nome.trim().charAt(0).toUpperCase()}
    </span>
  );
}
