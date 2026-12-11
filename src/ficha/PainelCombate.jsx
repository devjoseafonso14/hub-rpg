import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { readFile } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import { TIPO_ITEM } from "../dnd";
import { afeta, useVersao } from "../mudancas";
import { ehJogador } from "../rpgInfo";
import { useNav } from "../store";
import { nomeBase } from "../viewers/caminhos";
import { adicionar, limparParams, mdDaArvore, mudarIniciativa, novoCombate, ordenar, proximo, sugerir, tirar } from "./combate.js";
import { calcular, lerCampos, numerosDaFicha, rotuloDoCaminho } from "./campos.js";
import { mexer } from "./estado.js";
import { CampoNumero, formatar } from "./PainelFicha";
import { carregarEstado, chaveDe, descarregarEstados, mudarEstado, useEstados } from "./useEstados.js";

import { ArvoreContexto } from "./arvoreContexto.js";

export { ArvoreContexto };

const temItem = (e) => e.dataTransfer?.types?.includes(TIPO_ITEM);

/**
 * Painel "Combate" (etapa 10, parte C): fichas .md em ordem de iniciativa, com a vida ligada ao
 * estado da ficha. Fica nos `params` do painel, então sai com o layout salvo.
 */
export default function Combate({ params, api }) {
  const rpgAtual = useNav((s) => s.rpg);
  const rpg = rpgAtual.pasta;
  const arvore = useContext(ArvoreContexto);
  const p = useMemo(() => limparParams(params), [params]);
  const atual = useRef(p); // o mais novo, pra quem termina depois de um await
  atual.current = p;
  const caminhos = p.fichas.map((f) => f.caminho).join("\n");
  const versao = useVersao((aviso) => afeta(aviso, rpg, (c) => p.fichas.some((f) => f.caminho === c)));
  const [cabecalhos, setCabecalhos] = useState({}); // caminho → { numeros, titulo } | { erro }

  // lê o cabeçalho de cada ficha (de novo só se alguma mudar no disco)
  useEffect(() => {
    let vivo = true;
    const lista = caminhos ? caminhos.split("\n") : [];
    Promise.all(
      lista.map((c) =>
        readFile(rpg, c).then(
          (a) => {
            const campos = lerCampos(a.cabecalho, a.caminhos, a.ordem);
            return [c, { campos, numeros: numerosDaFicha(campos), titulo: typeof a.cabecalho?.titulo === "string" ? a.cabecalho.titulo : null }];
          },
          () => [c, { erro: true }],
        ),
      ),
    ).then((pares) => vivo && setCabecalhos(Object.fromEntries(pares)));
    return () => {
      vivo = false;
    };
  }, [rpg, caminhos, versao]);

  if (ehJogador(rpgAtual)) {
    return <p className="viewer-aviso">O combate não está disponível em RPG de jogador.</p>;
  }

  const salvar = (novo) => api.updateParameters(novo);
  const nomes = [...new Set(Object.values(cabecalhos).flatMap((c) => (c.numeros ?? []).map((n) => n.nome)))];
  // null = o mestre escolheu "(nenhum)"; só sem escolha (undefined) o painel sugere
  const campoOrdem = p.campoOrdem === undefined ? sugerir(nomes, "iniciativa") : p.campoOrdem;
  const campoVida = p.campoVida === undefined ? sugerir(nomes, "pv") : p.campoVida;
  const valida = (c) => cabecalhos[c] && !cabecalhos[c].erro;
  const ordem = ordenar(p.fichas);
  const nomeDe = (c) => cabecalhos[c]?.titulo ?? nomeBase(c).replace(/\.md$/i, "");
  const disponiveis = mdDaArvore(arvore).filter((f) => !p.fichas.some((x) => x.caminho === f.caminho));

  async function entrar(caminho) {
    let iniciativa = 0;
    // null = "(nenhum)" escolhido; sem escolha, a sugestão sai da própria ficha se o combate ainda
    // não tem nenhuma (a 1ª ficha também entra com a iniciativa dela)
    if (atual.current.campoOrdem !== null) {
      try {
        const a = await readFile(rpg, caminho);
        // a iniciativa já vem com as contas e o bônus em jogo (se a ficha já foi aberta)
        const estado = useEstados.getState().fichas[chaveDe(rpg, caminho)]?.dados ?? null;
        const numeros = numerosDaFicha(lerCampos(a.cabecalho, a.caminhos, a.ordem), estado);
        const campo = atual.current.campoOrdem ?? campoOrdem ?? sugerir(numeros.map((n) => n.nome), "iniciativa");
        if (campo) iniciativa = numeros.find((n) => n.nome === campo)?.atual ?? 0;
      } catch {
        // ficha ilegível entra com 0 e aparece como "não encontrado"
      }
    }
    salvar(adicionar(atual.current, caminho, iniciativa));
  }

  return (
    <div
      className="combate"
      onDragEnter={(e) => temItem(e) && (e.preventDefault(), e.stopPropagation())}
      onDragOver={(e) => {
        if (!temItem(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(e) => {
        if (!temItem(e)) return;
        e.preventDefault();
        e.stopPropagation();
        try {
          const item = JSON.parse(e.dataTransfer.getData(TIPO_ITEM));
          if (item?.extensao === "md") entrar(item.caminho);
        } catch {
          // arrasto estranho: ignora
        }
      }}
    >
      <div className="combate-topo">
        <span className="combate-rodada">Rodada {p.rodada}</span>
        {p.vez && <span className="apagado">Vez de: {nomeDe(p.vez)}</span>}
        <span className="combate-espaco" />
        <button className="botao botao-pequeno botao-principal" onClick={() => salvar(proximo(p, valida))} disabled={!ordem.some((f) => valida(f.caminho))}>
          Próximo
        </button>
        <button className="botao botao-pequeno" onClick={() => salvar(novoCombate(p))}>
          Novo combate
        </button>
      </div>
      <div className="combate-campos">
        <label>
          Iniciativa
          <select className="campo campo-pequeno" value={campoOrdem ?? ""} onChange={(e) => salvar({ ...p, campoOrdem: e.target.value || null })}>
            <option value="">(nenhum)</option>
            {nomes.map((n) => (
              <option key={n} value={n}>
                {n.replaceAll(".", " › ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Vida
          <select className="campo campo-pequeno" value={campoVida ?? ""} onChange={(e) => salvar({ ...p, campoVida: e.target.value || null })}>
            <option value="">(nenhum)</option>
            {nomes.map((n) => (
              <option key={n} value={n}>
                {n.replaceAll(".", " › ")}
              </option>
            ))}
          </select>
        </label>
        <select
          className="campo campo-pequeno"
          aria-label="Adicionar ficha"
          value=""
          onChange={(e) => e.target.value && entrar(e.target.value)}
        >
          <option value="">+ ficha…</option>
          {disponiveis.map((f) => (
            <option key={f.caminho} value={f.caminho}>
              {f.caminho}
            </option>
          ))}
        </select>
      </div>

      {ordem.length === 0 ? (
        <p className="apagado combate-vazio">Arraste fichas da lateral pra cá, ou use "+ ficha".</p>
      ) : (
        <ol className="combate-lista">
          {ordem.map((f) => (
            <Linha
              key={f.caminho}
              rpg={rpg}
              ficha={f}
              nome={nomeDe(f.caminho)}
              cabecalho={cabecalhos[f.caminho]}
              campoVida={campoVida}
              daVez={p.vez === f.caminho}
              aoIniciativa={(n) => salvar(mudarIniciativa(p, f.caminho, n))}
              aoTirar={() => salvar(tirar(p, f.caminho))}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

function Linha({ rpg, ficha, nome, cabecalho, campoVida, daVez, aoIniciativa, aoTirar }) {
  const caminho = ficha.caminho;
  const f = useEstados((s) => s.fichas[chaveDe(rpg, caminho)]);
  const sumiu = cabecalho?.erro;

  useEffect(() => {
    if (sumiu) return;
    carregarEstado(rpg, caminho);
    return () => void descarregarEstados(rpg, caminho);
  }, [rpg, caminho, sumiu]);

  const no = campoVida ? cabecalho?.campos?.porCaminho.get(campoVida) : undefined;
  const pronto = f?.situacao === "ok";
  const dados = f?.dados;
  const vida = useMemo(() => (no && dados ? calcular(cabecalho.campos, dados).get(campoVida) : null), [no, dados, cabecalho, campoVida]);
  const original = no?.tipo === "numero" ? no.valor : no?.tipo === "recurso" ? no.atual : undefined;
  const rotulo = no ? rotuloDoCaminho(cabecalho.campos, campoVida) : campoVida;

  return (
    <li className={daVez ? "combate-linha combate-vez" : "combate-linha"} aria-current={daVez ? "true" : undefined}>
      <CampoNumero valor={ficha.iniciativa} nome={`Iniciativa de ${nome}`} desabilitado={false} aoMudar={aoIniciativa} />
      <span className="combate-nome" title={caminho}>
        {nome}
      </span>
      {sumiu ? (
        <span className="apagado">arquivo não encontrado</span>
      ) : (
        vida &&
        (original === undefined ? (
          vida.valor !== undefined && <span className="combate-vida ficha-original">{formatar(vida.valor)}</span>
        ) : (
          <span className="combate-vida">
            <BotaoIcone icone="menos" rotulo={`Menos 1 em ${rotulo}`} disabled={!pronto} onClick={() => mudarEstado(rpg, caminho, (d) => mexer(d, campoVida, original, -1))} />
            <span className="ficha-original">
              {formatar(vida.atual)} <span className="apagado">/ {formatar(vida.tipo === "recurso" ? vida.max : original)}</span>
            </span>
            <BotaoIcone icone="mais" rotulo={`Mais 1 em ${rotulo}`} disabled={!pronto} onClick={() => mudarEstado(rpg, caminho, (d) => mexer(d, campoVida, original, 1))} />
          </span>
        ))
      )}
      {f?.dados.condicoes.map((c, i) => (
        <span key={`${c}-${i}`} className="ficha-condicao">
          {c}
        </span>
      ))}
      <BotaoIcone icone="fechar" rotulo={`Tirar ${nome} do combate`} onClick={aoTirar} />
    </li>
  );
}
