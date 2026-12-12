import { useEffect, useMemo, useRef, useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { lerCampos } from "./campos.js";
import { acharNo, mudarItens, mudarValor, noPorCaminho, paraObjeto } from "./editarCabecalho.js";
import { FundoDaFolha, lugarComLetra, TextoDaCaixa } from "./FichaNoMolde.jsx";
import { comoNumeroDaCaixa, moverItem } from "./moldes.js";

/**
 * T3: a ficha viva no molde, no modo Editar. Cada caixa mexe no rascunho (`r`) pelo `aoMudar(novo,
 * chave?)` (que passa pelo histórico do painel); nada vai pro arquivo antes do Salvar do Editar.
 * Texto: digita na própria caixa. Número: ▲▼, setas e roda (só com a caixa em foco). Lista:
 * etiquetas com ×, + e arrastar. Conta, dado e grupo só mostram (edite no formulário).
 */
export default function MoldeEditarFicha({ rpg, molde, r, aoMudar }) {
  const campos = useMemo(() => lerCampos(paraObjeto(r.raiz)), [r]);
  const [aviso, setAviso] = useState("");
  const props = { molde, r, campos, aoMudar, aoAvisar: setAviso };
  return (
    <div className="molde">
      {molde.folhas.map((f, i) => (
        <FundoDaFolha key={`${i}:${f.arquivo}:${f.pagina}`} rpg={rpg} folha={f}>
          {f.caixas.map((c, k) => (
            <CaixaEditar key={k} caixa={c} {...props} />
          ))}
        </FundoDaFolha>
      ))}
      <p className="sr-only" aria-live="polite">
        {aviso}
      </p>
    </div>
  );
}

function CaixaEditar({ caixa, molde, r, campos, aoMudar, aoAvisar }) {
  const achado = noPorCaminho(r, caixa.campo);
  const onde = lugarComLetra(molde.fonte, molde.visual, caixa);
  const escrever = (textos) => <TextoDaCaixa fonte={molde.fonte} visual={molde.visual} caixa={caixa} textos={textos} />;
  if (!achado) {
    return (
      <div className="molde-caixa molde-so-ver" style={onde} title={`Esta ficha não tem "${caixa.campo}"`}>
        {escrever("?")}
      </div>
    );
  }
  const { no, caminho } = achado;
  const tipo = campos.porCaminho.get(caminho)?.tipo;
  const props = { caixa, molde, no, nome: caminho, onde, escrever, aoMudar };
  if (no.tipo === "lista") return <CaixaLista {...props} r={r} aoAvisar={aoAvisar} />;
  if (no.tipo === "valor" && tipo !== "formula" && tipo !== "dados") {
    if (comoNumeroDaCaixa(no.valor) !== null) return <CaixaNumero {...props} r={r} />;
    return <CaixaTexto {...props} r={r} />;
  }
  const texto = no.tipo === "valor" ? no.valor : "";
  return (
    <div className="molde-caixa molde-so-ver" style={onde} title={`${caminho}: conta, dado ou grupo; edite no formulário`}>
      {escrever(texto)}
    </div>
  );
}

/** Texto: clicar vira o campo, com a mesma letra; a letra encolhe enquanto digita. Enter ou sair confirma; Esc desiste. */
function CaixaTexto({ caixa, molde, no, nome, onde, escrever, aoMudar, r }) {
  const [rascunho, setRascunho] = useState(null);
  if (rascunho === null) {
    return (
      <button className="molde-caixa molde-editavel" style={onde} title={`${nome}: clique pra mudar`} onClick={() => setRascunho(no.valor)}>
        {escrever(no.valor)}
      </button>
    );
  }
  const confirmar = () => {
    if (rascunho !== no.valor) aoMudar(mudarValor(r, no.id, rascunho));
    setRascunho(null);
  };
  return (
    <div className="molde-caixa molde-editando" style={onde}>
      <CampoNaCaixa molde={molde} caixa={caixa} valor={rascunho} nome={nome} aoMudar={setRascunho} aoConfirmar={confirmar} aoDesistir={() => setRascunho(null)} />
    </div>
  );
}

/** O campo de digitar por cima da caixa, com o estilo do texto da caixa (o tamanho refeito a cada tecla). */
function CampoNaCaixa({ molde, caixa, valor, nome, aoMudar, aoConfirmar, aoDesistir, umaLinha = true }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  // Enter, Esc ou sair: só o primeiro vale (sair do campo depois do Enter não grava de novo)
  const fim = useRef(false);
  const acabar = (fn) => {
    if (fim.current) return;
    fim.current = true;
    fn();
  };
  return (
    <TextoDaCaixa fonte={molde.fonte} visual={molde.visual} caixa={caixa} textos={valor || " "}>
      {(estilo) => (
        <textarea
          ref={ref}
          className="molde-campo"
          style={estilo}
          aria-label={`Valor de ${nome}`}
          value={valor}
          rows={1}
          onChange={(e) => aoMudar(umaLinha ? e.target.value.replace(/\n/g, " ") : e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              // Esc só volta o campo: não toca no desfazer
              e.preventDefault();
              e.stopPropagation();
              acabar(aoDesistir);
            } else if (e.key === "Enter" && umaLinha) {
              e.preventDefault();
              acabar(aoConfirmar);
            }
          }}
          onBlur={() => acabar(aoConfirmar)}
        />
      )}
    </TextoDaCaixa>
  );
}

/** Número: ▲▼ na caixa, setas do teclado e roda do mouse, só com a caixa em foco. */
function CaixaNumero({ no, nome, onde, escrever, aoMudar, r }) {
  const ref = useRef(null);
  const [foco, setFoco] = useState(false);
  const n = comoNumeroDaCaixa(no.valor);
  // o rascunho mais novo, mesmo com duas rodas antes de redesenhar (cada uma soma em cima da outra)
  const ultimo = useRef({ base: r, atual: r });
  if (ultimo.current.base !== r) ultimo.current = { base: r, atual: r };
  function somar(d) {
    const atual = ultimo.current.atual;
    const v = comoNumeroDaCaixa(acharNo(atual, no.id)?.no.valor);
    if (v === null) return;
    const novo = mudarValor(atual, no.id, String(Math.round((v + d) * 1000) / 1000));
    ultimo.current = { ...ultimo.current, atual: novo };
    aoMudar(novo, `num:${no.id}`);
  }
  // a roda só vale com a caixa clicada (sem isso, rolar a página mudaria números); o ouvinte não é
  // passivo, pra o preventDefault segurar a página, e só existe enquanto a caixa está em foco
  const somarRef = useRef(somar);
  somarRef.current = somar;
  useEffect(() => {
    const el = ref.current;
    if (!foco || !el) return;
    const roda = (e) => {
      e.preventDefault();
      somarRef.current(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [foco]);
  return (
    <div
      ref={ref}
      className="molde-caixa molde-editavel molde-numero"
      style={onde}
      tabIndex={0}
      role="spinbutton"
      aria-label={nome}
      aria-valuenow={n}
      title={`${nome}: setas, roda do mouse (com a caixa clicada) ou ▲▼`}
      onFocus={() => setFoco(true)}
      onBlur={() => setFoco(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          somar(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
    >
      {escrever(no.valor)}
      <span className="molde-setas">
        <BotaoIcone icone="subir" rotulo={`Mais 1 em ${nome}`} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => somar(1)} />
        <BotaoIcone icone="descer" rotulo={`Menos 1 em ${nome}`} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => somar(-1)} />
      </span>
    </div>
  );
}

/**
 * Lista como etiquetas: × tira, + abre o campo do item novo, arrastar muda a ordem (no soltar), e pelo
 * teclado Alt+← / Alt+→ move e Delete tira, com aviso pro leitor de tela.
 */
function CaixaLista({ caixa, molde, no, nome, onde, aoMudar, r, aoAvisar }) {
  const [novo, setNovo] = useState(null);
  const arrasto = useRef(null);
  const itens = no.itens;
  const por = (lista) => aoMudar(mudarItens(r, no.id, lista));
  function mover(de, para, teclado) {
    if (para < 0 || para >= itens.length || de === para) return;
    por(moverItem(itens, de, para));
    aoAvisar(`${itens[de]} movida para a posição ${para + 1}`);
    if (teclado) requestAnimationFrame(() => document.querySelector(`[data-etiqueta="${no.id}:${para}"]`)?.focus());
  }
  function tirar(i) {
    por(itens.filter((_, k) => k !== i));
    aoAvisar(`${itens[i]} tirada`);
  }
  function soltar(e) {
    const de = arrasto.current;
    arrasto.current = null;
    if (de === null) return;
    const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest(`[data-etiqueta^="${no.id}:"]`);
    if (alvo) mover(de, Number(alvo.dataset.etiqueta.split(":")[1]));
  }
  // a letra das etiquetas: cada uma conta como uma palavra com borda e ×
  const textos = [itens.map((t) => `${t} ×`).join("  ") + " +"];
  return (
    <div className="molde-caixa molde-lista-editar" style={onde}>
      <TextoDaCaixa fonte={molde.fonte} visual={molde.visual} caixa={caixa} textos={textos}>
        {(estilo) => (
          <span className="molde-etiquetas" style={estilo}>
            {itens.map((t, i) => (
              <span
                key={`${i}:${t}`}
                className="molde-etiqueta"
                tabIndex={0}
                data-etiqueta={`${no.id}:${i}`}
                aria-label={`${t}, item ${i + 1} de ${itens.length} em ${nome}. Alt e setas movem, Delete tira`}
                onPointerDown={(e) => {
                  if (e.button !== 0 || e.target.closest("button")) return;
                  arrasto.current = i;
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerUp={soltar}
                onPointerCancel={() => (arrasto.current = null)}
                onKeyDown={(e) => {
                  if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                    e.preventDefault();
                    mover(i, i + (e.key === "ArrowRight" ? 1 : -1), true);
                  } else if (e.key === "Delete") {
                    e.preventDefault();
                    tirar(i);
                  }
                }}
              >
                {t}
                <button className="molde-etiqueta-tirar" aria-label={`Tirar ${t}`} title="Tirar" onClick={() => tirar(i)}>
                  ×
                </button>
              </span>
            ))}
            {novo === null ? (
              <button className="molde-etiqueta molde-etiqueta-mais" aria-label={`Pôr um item em ${nome}`} title="Pôr um item" onClick={() => setNovo("")}>
                +
              </button>
            ) : (
              <input
                className="molde-etiqueta molde-etiqueta-nova"
                aria-label={`Item novo em ${nome} (Enter põe, Esc desiste)`}
                autoFocus
                value={novo}
                onChange={(e) => setNovo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setNovo(null);
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const t = novo.trim();
                    if (t) {
                      por([...itens, t]);
                      aoAvisar(`${t} posta`);
                    }
                    setNovo(null);
                  }
                }}
                onBlur={() => setNovo(null)}
              />
            )}
          </span>
        )}
      </TextoDaCaixa>
    </div>
  );
}
