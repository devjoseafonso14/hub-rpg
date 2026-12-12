import { createContext, useContext, useEffect, useRef, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { extensao } from "../viewers/caminhos";
import { useUrlArquivo } from "../viewers/arquivos";
import { rotuloCurto } from "./CartoesFicha.jsx";
import { formatar } from "./campos.js";
import { rotuloDoEfeito } from "./efeitos.js";
import { mexer } from "./estado.js";
import { ehPdf, estiloDaCaixa, estiloDoVisual, numeroDaRazao, posicaoDoTexto, rolagemDaCaixa, visualDaCaixa } from "./moldes.js";
import PaginaPdf from "./PaginaPdf.jsx";

/**
 * Fundo de uma folha do molde: imagem (fase B) ou página de PDF (fase C), no mesmo lugar e tamanho.
 * Dá a proporção da folha pro wrapper, pra caixas em % caírem no lugar certo. Falha = aviso +
 * `aoErro` (a faixa cai nos cartões); nada é gravado.
 */
/** T1: a proporção (largura / altura) da folha, pras caixas acharem a letra que cabe. */
export const RazaoDaFolha = createContext(0.7);

export function FundoDaFolha({ rpg, folha, children, aoErro, aoTexto, ...resto }) {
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
      <Fundo rpg={rpg} folha={folha} aoRazao={setRazao} aoFalha={setFalha} aoTexto={aoTexto} />
      {razao && <RazaoDaFolha.Provider value={numeroDaRazao(razao)}>{children}</RazaoDaFolha.Provider>}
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
 * T1: o texto de uma caixa com a letra do molde e da caixa, encolhendo até caber. `textos` = jeitos
 * de escrever (lista: um por linha ou com vírgula; fica o que der a letra maior).
 */
export function TextoDaCaixa({ fonte, visual, caixa, textos, children }) {
  const razao = useContext(RazaoDaFolha);
  const espaco = visualDaCaixa(visual, caixa.visual).espaco ?? 0;
  const e = estiloDaCaixa(fonte, caixa.fonte, caixa, razao, textos, espaco);
  // T3: `children(estilo)` desenha outra coisa (campo de digitar, etiquetas) com a mesma letra
  if (typeof children === "function") return children(e.texto);
  return (
    <span className="molde-texto" style={e.texto}>
      {e.conteudo}
    </span>
  );
}

/** T1/T2: o lugar da caixa, a posição do texto dentro dela e o visual (fundo, borda, cantos, sombra). */
export const lugarComLetra = (fonte, visual, caixa) => ({ ...lugar(caixa), ...posicaoDoTexto(fonte, caixa.fonte), ...estiloDoVisual(visual, caixa.visual) });

/**
 * A ficha desenhada em cima do molde (fase B, modo Usar): cada caixa mostra o campo dela, com − e +
 * que aparecem só ao passar o mouse (CSS) e dado que rola no clique. Folhas uma embaixo da outra.
 */
export default function FichaNoMolde({ rpg, molde, campos, calc, travado, mudar, aoRolar, aoRolarPartes, aoErro }) {
  return (
    <div className="molde">
      {molde.folhas.map((f, i) => (
        <FundoDaFolha key={`${i}:${f.arquivo}:${f.pagina}`} rpg={rpg} folha={f} aoErro={aoErro}>
          {f.caixas.map((c, k) => (
            <Caixa key={k} caixa={c} fonte={molde.fonte} visual={molde.visual} campos={campos} calc={calc} travado={travado} mudar={mudar} aoRolar={aoRolar} aoRolarPartes={aoRolarPartes} />
          ))}
        </FundoDaFolha>
      ))}
    </div>
  );
}

function Caixa({ caixa, fonte, visual, campos, calc, travado, mudar, aoRolar, aoRolarPartes }) {
  const no = campos.porCaminho.get(caixa.campo);
  const r = no && calc.get(caixa.campo);
  if (!r) return null; // campo que esta ficha não tem: a faixa avisa quantas
  const c = caixa.campo;
  const onde = lugarComLetra(fonte, visual, caixa);
  const escrever = (textos) => <TextoDaCaixa fonte={fonte} visual={visual} caixa={caixa} textos={textos} />;
  // fase F: de onde vem o efeito de habilidade (o valor na caixa já vem com ele)
  const hab = r.deEfeitos?.length ? `\nEfeito de habilidade: ${r.deEfeitos.map(rotuloDoEfeito).join("; ")}` : "";
  // fase D: a caixa rola o dado dela (+ o campo somado), sem mudar nada na ficha
  if (caixa.rolar) {
    const rol = rolagemDaCaixa(caixa.rolar, campos, calc);
    const valor = r.tipo === "recurso" ? `${formatar(r.atual)}/${formatar(r.max)}` : r.valor !== undefined ? formatar(r.valor) : (r.texto ?? "");
    return (
      <button
        className="molde-caixa molde-dado"
        style={onde}
        disabled={!!rol.aviso}
        title={rol.aviso ? `Não rola: ${rol.aviso}` : `Rolar ${rol.texto}${hab}`}
        onClick={() => aoRolarPartes?.(`${rotuloCurto(campos, no)} (${rol.texto})`, rol.partes)}
      >
        {escrever(rol.aviso ? "⚠" : valor)}
      </button>
    );
  }
  let texto;
  let textos = null;
  let acoes = null;
  if (r.tipo === "numero" || r.tipo === "recurso") {
    texto = r.tipo === "recurso" ? `${formatar(r.atual)}/${formatar(r.max)}` : formatar(r.valor);
    // T3: com a caixa clicada, a roda do mouse também mexe (só no estado em jogo, como o − e o +)
    if (!travado) {
      return (
        <CaixaComRoda className="molde-caixa" style={onde} title={`${no.nome}: ${texto}${hab}`} aoGirar={(d) => mudar((e) => mexer(e, c, r.ficha, d))}>
          {escrever(texto)}
          <span className="molde-acoes">
            <BotaoIcone icone="menos" rotulo={`Menos 1 em ${no.nome}`} onClick={() => mudar((d) => mexer(d, c, r.ficha, -1))} />
            <BotaoIcone icone="mais" rotulo={`Mais 1 em ${no.nome}`} onClick={() => mudar((d) => mexer(d, c, r.ficha, 1))} />
          </span>
        </CaixaComRoda>
      );
    }
    acoes = (
      <span className="molde-acoes">
        <BotaoIcone icone="menos" rotulo={`Menos 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, r.ficha, -1))} />
        <BotaoIcone icone="mais" rotulo={`Mais 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, r.ficha, 1))} />
      </span>
    );
  } else if (r.tipo === "formula" || r.tipo === "valor") texto = formatar(r.valor);
  else if (r.tipo === "dados") {
    return (
      <button className="molde-caixa molde-dado" style={onde} title={`Rolar ${no.nome}: ${r.texto}${hab}`} onClick={() => aoRolar(rotuloCurto(campos, no), c)}>
        {escrever(r.texto)}
      </button>
    );
  } else if (r.tipo === "lista") {
    texto = r.itens.join(", ");
    textos = [r.itens.join("\n"), texto]; // um por linha ou com vírgula: fica o que der a letra maior
  }
  else texto = r.texto ?? "";
  return (
    <div className="molde-caixa" style={onde} title={`${no.nome}: ${texto}${hab}`}>
      {escrever(textos ?? texto)}
      {acoes}
    </div>
  );
}

/**
 * T3: caixa que aceita a roda do mouse só enquanto está em foco (clicada): o ouvinte não é passivo,
 * pra segurar a rolagem da página, e só existe nesse tempo.
 */
function CaixaComRoda({ aoGirar, children, ...resto }) {
  const ref = useRef(null);
  const [foco, setFoco] = useState(false);
  const girar = useRef(aoGirar);
  girar.current = aoGirar;
  useEffect(() => {
    const el = ref.current;
    if (!foco || !el) return;
    const roda = (e) => {
      e.preventDefault();
      girar.current(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [foco]);
  return (
    <div ref={ref} tabIndex={0} onFocus={() => setFoco(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFoco(false)} {...resto}>
      {children}
    </div>
  );
}
