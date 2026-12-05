import { useCallback, useEffect, useState } from "react";
import { getRoot, listRpgs, pickRoot } from "../api";
import { corDe } from "../cores";
import { lerUltimo, useNav } from "../store";
import Icone, { Escudo } from "../components/Icone";
import BotaoConfig from "../components/Configuracoes";
import BotaoAjuda from "../ajuda/Ajuda";
import Dicas from "../ajuda/Dicas";
import Minimapa, { useLayoutSalvo } from "../components/Minimapa";
import { useVersao } from "../mudancas";
import { useUrlArquivo } from "../viewers/arquivos";
import { extensao } from "../viewers/caminhos";

const DICAS = [
  { alvo: "rpgs", texto: "Cada subpasta da sua pasta vira um RPG aqui. Clique pra abrir." },
  { alvo: "pasta", texto: "Seus RPGs estão em outro lugar? Troque a pasta por aqui." },
  { alvo: "ajuda", texto: "Ficou na dúvida? O guia está sempre neste botão, em todas as telas." },
];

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
      data-dica="pasta"
      disabled={escolhendo}
    >
      <Icone nome="pasta" />
      {escolhendo ? "Escolhendo…" : raiz ? "Trocar pasta" : "Escolher pasta"}
    </button>
  );

  return (
    <div className="pagina">
      <header className="cabecalho">
        <Escudo />
        <div>
          <h1 className="titulo">HUB de RPG</h1>
          {raiz && (
            <p className="subtitulo" title={raiz}>
              {raiz}
            </p>
          )}
        </div>
        <div className="cabecalho-acoes">
          {raiz && botaoPasta}
          <BotaoConfig />
          <BotaoAjuda />
        </div>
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

      {rpgs.length > 0 && <Continuar rpgs={rpgs} />}
      {rpgs.length > 0 && <Dicas tela="inicio" passos={DICAS} />}

      {rpgs.length > 0 && (
        <ul className="grade">
          {rpgs.map((rpg, i) => (
            <li key={rpg.pasta} data-dica={i === 0 ? "rpgs" : undefined} className="entra" style={{ "--ordem": Math.min(i, 12) }}>
              <button className="cartao" style={{ "--destaque": corDe(rpg) }} onClick={() => abrirRpg(rpg)}>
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

/** Atalho pro último layout aberto (some se ele ou o RPG não existirem mais). */
function Continuar({ rpgs }) {
  const continuar = useNav((s) => s.continuar);
  const [ultimo] = useState(lerUltimo);
  const rpg = rpgs.find((r) => r.pasta === ultimo?.pasta);
  const dados = useLayoutSalvo(rpg?.pasta, ultimo?.arquivo);
  if (!rpg || dados === null) return null;
  const nome = dados?.nome ?? ultimo.nome;
  return (
    <button
      className="continuar"
      style={{ "--destaque": corDe(rpg) }}
      onClick={() => continuar(rpg, { arquivo: ultimo.arquivo, nome })}
    >
      <Minimapa dados={dados} />
      <span className="cartao-texto">
        <span className="secao">Continuar</span>
        <span className="continuar-nome">{nome}</span>
        <span className="apagado">{rpg.nome}</span>
      </span>
    </button>
  );
}

/** Capa do `rpg.json` (imagem do próprio RPG) ou, sem ela, a inicial do nome. */
function Capa({ rpg }) {
  const ext = rpg.capa ? extensao(rpg.capa) : "";
  const { url } = useUrlArquivo(rpg.pasta, rpg.capa ?? null, ext);
  if (url) return <img className="cartao-capa capa" src={url} alt="" />;
  return (
    <span className="cartao-capa" aria-hidden="true">
      {rpg.nome.trim().charAt(0).toUpperCase()}
    </span>
  );
}
