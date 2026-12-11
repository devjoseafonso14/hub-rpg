import { useEffect, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { extensao } from "../viewers/caminhos";
import { useUrlArquivo } from "../viewers/arquivos";
import { rotuloCurto } from "./CartoesFicha.jsx";
import { formatar } from "./campos.js";
import { mexer } from "./estado.js";
import { ehPdf } from "./moldes.js";
import PaginaPdf from "./PaginaPdf.jsx";

/**
 * Fundo de uma folha do molde: imagem (fase B) ou página de PDF (fase C), no mesmo lugar e tamanho.
 * Dá a proporção da folha pro wrapper, pra caixas em % caírem no lugar certo. Falha = aviso +
 * `aoErro` (a faixa cai nos cartões); nada é gravado.
 */
export function FundoDaFolha({ rpg, folha, children, aoErro, ...resto }) {
  const [razao, setRazao] = useState(null);
  const [falha, setFalha] = useState(null);
  useEffect(() => {
    if (falha) aoErro?.(falha);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [falha]);
  if (falha) return <p className="aviso-erro">O fundo "{folha.arquivo}" do molde não abriu ({falha}).</p>;
  const Fundo = ehPdf(folha.arquivo) ? PaginaPdf : FundoImagem;
  return (
    <div className="molde-folha" style={razao ? { aspectRatio: razao } : undefined} {...resto}>
      <Fundo rpg={rpg} folha={folha} aoRazao={setRazao} aoFalha={setFalha} />
      {razao && children}
    </div>
  );
}

function FundoImagem({ rpg, folha, aoRazao, aoFalha }) {
  const { url, erro, carregando } = useUrlArquivo(rpg, folha.arquivo, extensao(folha.arquivo));
  useEffect(() => {
    if (erro) aoFalha(String(erro));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro]);
  if (erro) return null;
  if (carregando || !url) return <p className="apagado">carregando…</p>;
  return (
    <img
      src={url}
      alt=""
      decoding="async"
      draggable={false}
      onLoad={(e) => aoRazao(`${e.currentTarget.naturalWidth} / ${e.currentTarget.naturalHeight}`)}
      onError={() => aoFalha("não é uma imagem que dá pra mostrar")}
    />
  );
}

const lugar = (c) => ({ left: `${c.x}%`, top: `${c.y}%`, width: `${c.l}%`, height: `${c.a}%` });

/**
 * A ficha desenhada em cima do molde (fase B, modo Usar): cada caixa mostra o campo dela, com − e +
 * que aparecem só ao passar o mouse (CSS) e dado que rola no clique. Folhas uma embaixo da outra.
 */
export default function FichaNoMolde({ rpg, molde, campos, calc, travado, mudar, aoRolar, aoErro }) {
  return (
    <div className="molde">
      {molde.folhas.map((f, i) => (
        <FundoDaFolha key={`${i}:${f.arquivo}:${f.pagina}`} rpg={rpg} folha={f} aoErro={aoErro}>
          {f.caixas.map((c, k) => (
            <Caixa key={k} caixa={c} campos={campos} calc={calc} travado={travado} mudar={mudar} aoRolar={aoRolar} />
          ))}
        </FundoDaFolha>
      ))}
    </div>
  );
}

function Caixa({ caixa, campos, calc, travado, mudar, aoRolar }) {
  const no = campos.porCaminho.get(caixa.campo);
  const r = no && calc.get(caixa.campo);
  if (!r) return null; // campo que esta ficha não tem: a faixa avisa quantas
  const c = caixa.campo;
  let texto;
  let acoes = null;
  if (r.tipo === "numero" || r.tipo === "recurso") {
    texto = r.tipo === "recurso" ? `${formatar(r.atual)}/${formatar(r.max)}` : formatar(r.valor);
    acoes = (
      <span className="molde-acoes">
        <BotaoIcone icone="menos" rotulo={`Menos 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, r.ficha, -1))} />
        <BotaoIcone icone="mais" rotulo={`Mais 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, r.ficha, 1))} />
      </span>
    );
  } else if (r.tipo === "formula") texto = formatar(r.valor);
  else if (r.tipo === "dados") {
    return (
      <button className="molde-caixa molde-dado" style={lugar(caixa)} title={`Rolar ${no.nome}: ${r.texto}`} onClick={() => aoRolar(rotuloCurto(campos, no), c)}>
        <span className="molde-texto">{r.texto}</span>
      </button>
    );
  } else if (r.tipo === "lista") texto = r.itens.join(", ");
  else texto = r.texto ?? "";
  return (
    <div className="molde-caixa" style={lugar(caixa)} title={`${no.nome}: ${texto}`}>
      <span className="molde-texto">{texto}</span>
      {acoes}
    </div>
  );
}
