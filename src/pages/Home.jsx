import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getRoot, getTree, listRpgs, loadData, pickRoot, saveData } from "../api";
import { deslocamento, ehJogador, juntarPortraits, montarInfo } from "../rpgInfo";
import BotaoIcone from "../components/BotaoIcone";
import { Perguntar } from "../components/Dialogo";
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
import { criarFichaExemplo } from "../ficha/exemplo";
import EscolherArquivos from "../som/EscolherArquivos";
import { EXTENSOES_IMAGEM } from "../viewers/arquivos";

const DICAS = [
  { alvo: "rpgs", texto: "Cada subpasta vira um RPG. Um clique mostra os detalhes; dois cliques entram." },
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
  // card aberto: { pasta, el (o quadrado), rect, em (hora do clique) }
  const [card, setCard] = useState(null);
  const pagina = useRef(null);
  const entrando = useRef(false);
  const ultimoEl = useRef(null); // quadrado que abriu o card, pra devolver o foco ao fechar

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

  function entrar(rpg) {
    if (entrando.current) return;
    entrando.current = true;
    abrirRpg(rpg);
  }

  function abrirCard(rpg, el) {
    ultimoEl.current = el;
    setCard({ pasta: rpg.pasta, el, rect: el.getBoundingClientRect(), em: performance.now() });
  }

  const fecharCard = useCallback(() => setCard(null), []);

  // com o card aberto, o resto da tela não recebe foco nem clique (prende o Tab no card).
  // Ao fechar, o foco volta ao quadrado só depois de tirar o inert (foco em elemento inert não pega).
  useEffect(() => {
    if (pagina.current) pagina.current.inert = !!card;
    if (!card && ultimoEl.current) {
      if (ultimoEl.current.isConnected) ultimoEl.current.focus();
      ultimoEl.current = null;
    }
  }, [card]);

  const rpgAberto = card && rpgs.find((r) => r.pasta === card.pasta);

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
    <div className="pagina" ref={pagina}>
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
          <div className="vazio-escudo" aria-hidden="true">
            <Escudo />
          </div>
          <h2>Escolha a pasta dos seus RPGs</h2>
          <span className="divisoria" aria-hidden="true" />
          <p className="apagado">
            Cada subpasta dela vira um RPG. O HUB nunca altera os arquivos dos seus RPGs.
          </p>
          {botaoPasta}
        </section>
      )}

      {raiz && rpgs.length === 0 && !erro && (
        <section className="vazio">
          <div className="vazio-escudo" aria-hidden="true">
            <Escudo />
          </div>
          <h2>Nenhum RPG nesta pasta</h2>
          <span className="divisoria" aria-hidden="true" />
          <p className="apagado">
            Crie uma subpasta para cada RPG (por exemplo, <code>Campanha Sombria</code>) ou escolha
            outra pasta.
          </p>
        </section>
      )}

      {rpgs.length > 0 && <Continuar rpgs={rpgs} />}
      {rpgs.length > 0 && <Dicas tela="inicio" passos={DICAS} />}

      {rpgs.length > 0 && (
        <ul className="grade grade-rpgs">
          {rpgs.map((rpg, i) => (
            <li key={rpg.pasta} data-dica={i === 0 ? "rpgs" : undefined} className="entra" style={{ "--ordem": Math.min(i, 12) }}>
              <button
                className="cartao cartao-rpg"
                style={{ "--destaque": corDe(rpg) }}
                aria-haspopup="dialog"
                title={rpg.nome}
                onClick={(e) => abrirCard(rpg, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault(); // Enter entra direto, sem abrir o card
                  entrar(rpg);
                }}
              >
                <Capa rpg={rpg} />
                <span className="cartao-rpg-nome">{rpg.nome}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {rpgAberto &&
        createPortal(
          <CardAberto
            key={card.pasta}
            rpg={rpgAberto}
            origem={card.rect}
            abertoEm={card.em}
            aoFechar={fecharCard}
            aoEntrar={() => entrar(rpgAberto)}
            aoSalvo={carregar}
          />,
          document.body,
        )}
    </div>
  );
}

const camposDe = (rpg) => ({
  nome: rpg.nome ?? "",
  descricao: rpg.descricao ?? "",
  sistema: rpg.sistema ?? "",
  mestre: rpg.mestre ?? "",
  jogadores: (rpg.jogadores ?? []).map((j) => ({ jogador: j.jogador ?? "", personagem: j.personagem ?? "" })),
  papel: ehJogador(rpg) ? "jogador" : "mestre",
  capa: rpg.capa ?? "",
});

/**
 * O card grande de um RPG: cresce a partir do quadrado (só transform e opacidade, só ao abrir),
 * mostra o que estiver preenchido e "Entrar no RPG". "Editar" troca por um formulário que só grava
 * no rpg.json ao clicar em Salvar, juntando com o que já está no arquivo.
 */
function CardAberto({ rpg, origem, abertoEm, aoFechar, aoEntrar, aoSalvo }) {
  const painel = useRef(null);
  const botaoEntrar = useRef(null);
  const [editando, setEditando] = useState(null); // null = vendo; senão, os campos do formulário
  const [inicial, setInicial] = useState(null);
  const [perguntando, setPerguntando] = useState(false);
  const [escolhendo, setEscolhendo] = useState(null); // árvore do RPG enquanto escolhe a capa
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(null);
  const [portraits, setPortraits] = useState(null);
  const sujo = editando !== null && JSON.stringify(editando) !== JSON.stringify(inicial);

  // "cresce" do quadrado: começa no lugar dele e a transição do CSS leva até o lugar final
  useLayoutEffect(() => {
    const el = painel.current;
    const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const inicio = deslocamento(origem, el.getBoundingClientRect(), reduzir);
    if (!inicio) return;
    el.style.transition = "none";
    el.style.transform = inicio;
    el.style.opacity = "0.3";
    void el.offsetWidth; // aplica o começo antes de soltar a transição
    el.style.transition = "";
    el.style.transform = "";
    el.style.opacity = "";
  }, [origem]);

  useEffect(() => {
    if (editando === null) botaoEntrar.current?.focus();
  }, [editando]);

  const pedirSaida = useCallback(() => {
    if (sujo) setPerguntando(true);
    else if (editando !== null) setEditando(null);
    else aoFechar();
  }, [sujo, editando, aoFechar]);

  useEffect(() => {
    const tecla = (e) => {
      // Tab dá a volta dentro do card, sem passar pelo fundo da página
      if (e.key === "Tab" && !perguntando && !escolhendo && painel.current) {
        const focaveis = [...painel.current.querySelectorAll("button, input, textarea, select, a[href], [tabindex]:not([tabindex='-1'])")]
          .filter((el) => !el.disabled && el.offsetParent !== null);
        if (!focaveis.length) return;
        const primeiro = focaveis[0];
        const ultimo = focaveis[focaveis.length - 1];
        const dentro = painel.current.contains(document.activeElement);
        if (e.shiftKey && (!dentro || document.activeElement === primeiro)) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && (!dentro || document.activeElement === ultimo)) {
          e.preventDefault();
          primeiro.focus();
        }
        return;
      }
      if (e.key !== "Escape" || perguntando || escolhendo) return; // a pergunta e a lista cuidam do próprio Esc
      e.preventDefault();
      pedirSaida();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [perguntando, escolhendo, pedirSaida]);

  function editar() {
    const c = camposDe(rpg);
    setInicial(c);
    setEditando(c);
    setErro(null);
    loadData(rpg.pasta, "portraits")
      .then((a) => setPortraits(Array.isArray(a?.portraits) && a.portraits.length ? a.portraits : null))
      .catch(() => setPortraits(null));
  }

  function clique(e) {
    // segundo clique logo depois do que abriu = dois cliques no quadrado: entra
    const emControle = e.target.closest("button, input, textarea, a, .modal-fundo");
    if (editando === null && !emControle && performance.now() - abertoEm < 400) return aoEntrar();
    if (e.target === e.currentTarget) pedirSaida();
  }

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const atual = await loadData(rpg.pasta, "rpg");
      await saveData(rpg.pasta, "rpg", montarInfo(atual, editando));
      // virou jogador agora: deixa uma ficha de exemplo pronta (não mexe se já houver uma)
      let semFicha = null;
      if (editando.papel === "jogador" && !ehJogador(rpg)) {
        semFicha = await criarFichaExemplo(rpg.pasta).then(
          () => null,
          (e) => `Salvo, mas a ficha de exemplo não foi criada: ${e?.message ?? e}`,
        );
      }
      setEditando(null);
      if (semFicha) setErro(semFicha);
      aoSalvo();
    } catch (e) {
      setErro(`Não deu pra salvar: ${e?.message ?? e}`);
    } finally {
      setSalvando(false);
    }
  }

  // a árvore só é pedida ao clicar em "Escolher…"
  function escolherCapa() {
    getTree(rpg.pasta).then(setEscolhendo, (e) => setErro(`Não deu pra listar as imagens: ${e?.message ?? e}`));
  }

  const mudar = (campo) => (e) => setEditando((c) => ({ ...c, [campo]: e.target.value }));
  const mudarJogador = (i, lado) => (e) =>
    setEditando((c) => ({ ...c, jogadores: c.jogadores.map((j, k) => (k === i ? { ...j, [lado]: e.target.value } : j)) }));

  return (
    <div className="card-fundo" onClick={clique}>
      <div
        ref={painel}
        className="card-aberto"
        role="dialog"
        aria-modal="true"
        aria-label={rpg.nome}
        style={{ "--destaque": corDe(rpg) }}
      >
        <Capa rpg={rpg} />
        {editando === null ? (
          <div className="card-corpo">
            <div className="card-topo">
              <h2 className="card-nome">
                {rpg.nome}
                {ehJogador(rpg) && (
                  <span className="etiqueta" title="Neste RPG você é jogador: a mesa de som e o combate ficam escondidos">
                    Jogador
                  </span>
                )}
              </h2>
              <BotaoIcone icone="editar" rotulo="Editar" dica="Editar as informações deste RPG" onClick={editar} />
            </div>
            {rpg.descricao && <p className="card-desc">{rpg.descricao}</p>}
            {(rpg.sistema || rpg.mestre) && (
              <dl className="card-dados">
                {rpg.sistema && (
                  <>
                    <dt>Sistema</dt>
                    <dd>{rpg.sistema}</dd>
                  </>
                )}
                {rpg.mestre && (
                  <>
                    <dt>Mestre</dt>
                    <dd>{rpg.mestre}</dd>
                  </>
                )}
              </dl>
            )}
            {rpg.jogadores?.length > 0 && (
              <div className="card-jogadores">
                <h3 className="secao">Jogadores</h3>
                <ul>
                  {rpg.jogadores.map((j, i) => (
                    <li key={i}>
                      {j.jogador && <span>{j.jogador}</span>}
                      {j.personagem && <span className="apagado">{j.personagem}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <button ref={botaoEntrar} className="botao botao-principal card-entrar" onClick={aoEntrar}>
              Entrar no RPG
            </button>
          </div>
        ) : (
          <div className="card-corpo card-form">
            <label>
              <span className="secao">Nome</span>
              <input className="campo" autoFocus value={editando.nome} onChange={mudar("nome")} maxLength={200} />
            </label>
            <label>
              <span className="secao">Descrição</span>
              <textarea className="campo" rows={3} value={editando.descricao} onChange={mudar("descricao")} maxLength={2000} />
            </label>
            <div className="card-papel">
              <span className="secao">Eu sou</span>
              <span className="alternador" role="group" aria-label="Eu sou">
                {[
                  ["mestre", "Mestre"],
                  ["jogador", "Jogador"],
                ].map(([valor, rotulo]) => (
                  <button
                    key={valor}
                    type="button"
                    aria-pressed={editando.papel === valor}
                    onClick={() => setEditando((c) => ({ ...c, papel: valor }))}
                    title={valor === "jogador" ? "Esconde a mesa de som, a tela da live, os portraits e o combate" : undefined}
                  >
                    {rotulo}
                  </button>
                ))}
              </span>
            </div>
            <div className="card-capa-form">
              <span className="secao">Capa</span>
              <div className="card-capa-linha">
                <Capa rpg={{ ...rpg, capa: editando.capa || undefined }} />
                <span className="card-capa-nome" title={editando.capa || undefined}>
                  {editando.capa || <span className="apagado">Sem capa (mostra a inicial)</span>}
                </span>
                <button type="button" className="botao" onClick={escolherCapa}>
                  Escolher…
                </button>
                {editando.capa && (
                  <button type="button" className="botao" onClick={() => setEditando((c) => ({ ...c, capa: "" }))}>
                    Tirar
                  </button>
                )}
              </div>
            </div>
            <label>
              <span className="secao">Sistema</span>
              <input className="campo" value={editando.sistema} onChange={mudar("sistema")} maxLength={200} />
            </label>
            <label>
              <span className="secao">Mestre</span>
              <input className="campo" value={editando.mestre} onChange={mudar("mestre")} maxLength={200} />
            </label>
            <div className="card-jogadores-form">
              <div className="card-topo">
                <span className="secao">Jogadores</span>
                {portraits && (
                  <button
                    type="button"
                    className="botao"
                    onClick={() => setEditando((c) => ({ ...c, jogadores: juntarPortraits(c.jogadores, portraits) }))}
                  >
                    Usar os dos portraits
                  </button>
                )}
                <BotaoIcone
                  icone="mais"
                  rotulo="Adicionar jogador"
                  disabled={editando.jogadores.length >= 30}
                  onClick={() => setEditando((c) => ({ ...c, jogadores: [...c.jogadores, { jogador: "", personagem: "" }] }))}
                />
              </div>
              {editando.jogadores.map((j, i) => (
                <div key={i} className="card-jogador-linha">
                  <input className="campo" placeholder="Jogador" aria-label="Jogador" value={j.jogador} onChange={mudarJogador(i, "jogador")} maxLength={200} />
                  <input className="campo" placeholder="Personagem" aria-label="Personagem" value={j.personagem} onChange={mudarJogador(i, "personagem")} maxLength={200} />
                  <BotaoIcone
                    icone="fechar"
                    rotulo="Tirar da lista"
                    onClick={() => setEditando((c) => ({ ...c, jogadores: c.jogadores.filter((_, k) => k !== i) }))}
                  />
                </div>
              ))}
            </div>
            {erro && <p className="aviso-erro">{erro}</p>}
            <div className="modal-acoes">
              <button type="button" className="botao" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="button" className="botao botao-principal" onClick={salvar} disabled={salvando}>
                {salvando ? "Salvando…" : "Salvar"}
              </button>
            </div>
          </div>
        )}
      </div>
      {escolhendo && (
        <EscolherArquivos
          titulo="Capa do RPG"
          arvore={escolhendo}
          extensoes={EXTENSOES_IMAGEM}
          vazio="Este RPG ainda não tem imagens."
          aoConfirmar={([a]) => {
            if (a) setEditando((c) => ({ ...c, capa: a.caminho }));
            setEscolhendo(null);
          }}
          aoCancelar={() => setEscolhendo(null)}
        />
      )}
      {perguntando && (
        <Perguntar
          titulo="Descartar as mudanças?"
          texto="O que você mudou neste card não foi salvo."
          opcoes={[{ rotulo: "Descartar", perigo: true, acao: () => (setPerguntando(false), setEditando(null)) }]}
          aoCancelar={() => setPerguntando(false)}
        />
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
  if (url) return <img className="cartao-capa capa" src={url} alt="" loading="lazy" decoding="async" />;
  return (
    <span className="cartao-capa" aria-hidden="true">
      {rpg.nome.trim().charAt(0).toUpperCase()}
    </span>
  );
}
