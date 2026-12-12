import { useCallback, useEffect, useState } from "react";
import { deleteLayout, listLayouts } from "../api";
import { useNav } from "../store";
import { abrirMesa, atualizarMesa } from "../som/canal";
import { ehJogador } from "../rpgInfo";
import { salvarCor } from "../cores";
import BotaoCor from "../components/BotaoCor";
import { afeta, useVersao } from "../mudancas";
import { Perguntar } from "../components/Dialogo";
import BotaoSites from "../components/Sites";
import Icone, { Escudo } from "../components/Icone";
import Pacote from "../components/Pacote";
import ImportarFicha from "../components/ImportarFicha";
import BotaoConfig from "../components/Configuracoes";
import BotaoAjuda from "../ajuda/Ajuda";
import Desenho from "../ajuda/Desenho";
import Dicas from "../ajuda/Dicas";
import Minimapa, { useLayoutSalvo } from "../components/Minimapa";

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
});

const DICAS = [
  { alvo: "criar", texto: "Um layout guarda como os painéis ficam na tela. Faça um pra cada tipo de cena." },
  { alvo: "mesa", texto: "Aqui você toca músicas e efeitos, e escolhe o que aparece na tela da live." },
  { alvo: "sites", texto: "Seus sites ficam aqui: abra o Tabletop Audio, o Roll20 ou outro sem sair do HUB." },
];

/** Tela de um RPG: layouts salvos + "Criar layout". */
export default function Layouts() {
  const { rpg, irInicio, abrirLayout, mudarRpg } = useNav();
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

  async function trocarCor(cor) {
    try {
      await salvarCor(rpg.pasta, cor);
      mudarRpg({ cor });
      atualizarMesa({ ...rpg, cor });
    } catch (e) {
      setErro(`Não deu pra trocar a cor: ${e}`);
    }
  }

  function aoImportar({ cor, card }) {
    if (cor) {
      mudarRpg({ cor });
      atualizarMesa({ ...rpg, cor });
    }
    if (card) mudarRpg(card);
    carregar();
  }

  const criar = () => abrirLayout({ nome: "Novo layout" });
  const vazio = layouts && layouts.length === 0;

  return (
    <div className="pagina">
      <button className="voltar" onClick={irInicio}>
        <Icone nome="voltar" />
        RPGs
      </button>
      <header className="cabecalho">
        <div>
          <h1 className="titulo">{rpg.nome}</h1>
          {rpg.descricao && <p className="subtitulo">{rpg.descricao}</p>}
        </div>
        <div className="cabecalho-acoes">
          <BotaoCor rpg={rpg} aoEscolher={trocarCor} />
          <BotaoSites rpg={rpg.pasta} />
          {!ehJogador(rpg) && (
            <button className="botao" data-dica="mesa" onClick={() => abrirMesa(rpg).catch((e) => setErro(String(e)))}>
              <Icone nome="mesa" />
              Mesa de som
            </button>
          )}
          {layouts && !vazio && (
            <button className="botao botao-principal" data-dica="criar" onClick={criar}>
              <Icone nome="mais" />
              Criar layout
            </button>
          )}
          <BotaoConfig />
          <BotaoAjuda tema="paineis" />
        </div>
      </header>

      {erro && <p className="aviso-erro">{erro}</p>}
      {layouts === undefined && !erro && <p className="apagado">Carregando…</p>}

      {vazio && (
        <section className="vazio">
          <div className="vazio-escudo" aria-hidden="true">
            <Escudo />
          </div>
          <h2>Nenhum layout ainda</h2>
          <span className="divisoria" aria-hidden="true" />
          <p className="apagado">
            Um layout é um arranjo de painéis (fichas, mapas, regras) que você monta uma vez e
            abre de uma vez na sessão.
          </p>
          <ol className="passos">
            <li>
              <Desenho nome="arrastar" />
              Arraste os arquivos que você usa
            </li>
            <li>
              <Desenho nome="dividir" />
              Arrume do jeito que quiser
            </li>
            <li>
              <Desenho nome="tamanho" />
              Ajuste os tamanhos e salve
            </li>
          </ol>
          <button className="botao botao-principal botao-grande" data-dica="criar" onClick={criar}>
            <Icone nome="mais" />
            Criar layout
          </button>
        </section>
      )}

      {layouts && layouts.length > 0 && (
        <>
          <h2 className="secao">Layouts</h2>
          <ul className="grade">
            {layouts.map((l, i) => (
              <li key={l.arquivo} className="layout entra" style={{ "--ordem": Math.min(i, 12) }}>
                <CartaoLayout rpg={rpg.pasta} layout={l} aoAbrir={() => abrirLayout(l)} />
                <button
                  className="layout-apagar"
                  onClick={() => setApagando(l)}
                  aria-label={`Apagar o layout ${l.nome}`}
                  title="Apagar layout"
                >
                  <Icone nome="lixeira" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {layouts && <Pacote rpg={rpg.pasta} aoImportar={aoImportar} />}
      {layouts && <ImportarFicha rpg={rpg.pasta} />}

      {layouts && <Dicas tela="layouts" passos={DICAS} />}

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

function CartaoLayout({ rpg, layout, aoAbrir }) {
  const dados = useLayoutSalvo(rpg, layout.arquivo, layout.modificado);
  return (
    <button className="cartao" onClick={aoAbrir}>
      <Minimapa dados={dados} />
      <span className="cartao-texto">
        <span className="cartao-nome">{layout.nome}</span>
        {layout.modificado && (
          <span className="cartao-desc">editado em {formatoData.format(new Date(layout.modificado))}</span>
        )}
      </span>
    </button>
  );
}
