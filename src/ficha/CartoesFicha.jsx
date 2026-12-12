import { useState } from "react";
import BotaoIcone from "../components/BotaoIcone";
import { CampoNumero } from "./CampoNumero.jsx";
import { formatar } from "./campos.js";
import { rotuloDoEfeito } from "./efeitos.js";
import { definir, definirBonus, manter, mexer, usarDaFicha } from "./estado.js";

/**
 * A ficha em cartões (fase A, modo usar): um cartão por grupo do 1º nível, os campos soltos no
 * cartão "Geral" (no topo). Número e atual com −/+, bônus na hora em número, conta e máximo, dado
 * que rola no clique, e o nome do grupo rola o campo do `rolar:`. Nada aqui sabe de um RPG.
 * `calc` = `calcular(campos, dados)`; `mudar(fn)` aplica no estado; `aoRolar(titulo, caminho)`.
 */
export default function CartoesFicha({ campos, calc, dados, travado, mudar, aoRolar }) {
  const soltos = campos.arvore.filter((n) => n.tipo !== "grupo");
  const grupos = campos.arvore.filter((n) => n.tipo === "grupo" && n.filhos.length > 0);
  const props = { campos, calc, dados, travado, mudar, aoRolar };
  return (
    <div className="ficha-cartoes">
      {soltos.length > 0 && (
        <section className="ficha-cartao" aria-label="Geral">
          <h3 className="ficha-cartao-titulo">Geral</h3>
          {soltos.map((n) => (
            <Campo key={n.caminho} no={n} {...props} />
          ))}
        </section>
      )}
      {grupos.map((g) => (
        <section key={g.caminho} className="ficha-cartao" aria-label={g.nome}>
          <Grupo grupo={g} nivel={0} {...props} />
        </section>
      ))}
    </div>
  );
}

function Grupo({ grupo, nivel, ...props }) {
  const titulo = nivel === 0 ? "ficha-cartao-titulo" : "ficha-sub-titulo";
  return (
    <>
      {grupo.rolar ? (
        <button className={`${titulo} ficha-rolar-grupo`} title={`Rolar ${grupo.rolar.split(".").at(-1)}`} onClick={() => props.aoRolar(grupo.nome, grupo.rolar)}>
          {grupo.nome}
        </button>
      ) : (
        <h3 className={titulo}>{grupo.nome}</h3>
      )}
      <div className={nivel === 0 ? undefined : "ficha-sub"}>
        {grupo.filhos.map((n) =>
          n.tipo === "grupo" ? (
            n.filhos.length > 0 && <Grupo key={n.caminho} grupo={n} nivel={nivel + 1} {...props} />
          ) : (
            <Campo key={n.caminho} no={n} {...props} />
          ),
        )}
      </div>
    </>
  );
}

function Campo({ no, campos, calc, travado, mudar, aoRolar }) {
  const r = calc.get(no.caminho);
  if (!r) return null;
  const c = no.caminho;
  const nome = (
    <span className="ficha-nome" title={c}>
      {no.nome}
    </span>
  );
  let corpo = null;
  if (r.tipo === "numero" || r.tipo === "recurso") {
    const original = r.ficha;
    corpo = (
      <>
        <BotaoIcone icone="menos" rotulo={`Menos 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, original, -1))} />
        <CampoNumero valor={r.atual} nome={no.nome} desabilitado={travado} aoMudar={(n) => mudar((d) => definir(d, c, original, n))} />
        <BotaoIcone icone="mais" rotulo={`Mais 1 em ${no.nome}`} disabled={travado} onClick={() => mudar((d) => mexer(d, c, original, 1))} />
        {r.tipo === "recurso" ? (
          <span className="ficha-original" title={r.conta ? `Máximo: ${r.conta}` : "Máximo"}>
            / {formatar(r.max)}
          </span>
        ) : (
          <>
            {r.unidade && <span className="apagado">{r.unidade}</span>}
            <span className="apagado ficha-original" title="O valor escrito na ficha">
              / {formatar(original)}
            </span>
          </>
        )}
        <MarcaEfeito r={r} />
        <Bonus caminho={c} nome={no.nome} r={r} travado={travado} mudar={mudar} />
        {r.mudou && (
          <span className="ficha-mudou">
            a ficha mudou: era {formatar(r.base)}, agora {formatar(original)}
            <button className="botao botao-pequeno" disabled={travado} onClick={() => mudar((d) => usarDaFicha(d, c, original))}>
              Usar o da ficha
            </button>
            <button className="botao botao-pequeno" disabled={travado} onClick={() => mudar((d) => manter(d, c, original))}>
              Manter
            </button>
          </span>
        )}
      </>
    );
  } else if (r.tipo === "valor") {
    corpo = (
      <>
        <span className="ficha-conta" title="Valor fixo: muda só no Editar">
          {formatar(r.valor)}
        </span>
        {r.unidade && <span className="apagado">{r.unidade}</span>}
        <MarcaEfeito r={r} />
      </>
    );
  } else if (r.tipo === "formula") {
    corpo = (
      <>
        <span className="ficha-conta" title={`Conta: ${r.conta}`}>
          {formatar(r.valor)}
        </span>
        <MarcaEfeito r={r} />
        <Bonus caminho={c} nome={no.nome} r={r} travado={travado} mudar={mudar} />
      </>
    );
  } else if (r.tipo === "dados") {
    corpo = (
      <>
        <button className="botao botao-pequeno ficha-dado" title={`Rolar ${r.texto}`} onClick={() => aoRolar(rotuloCurto(campos, no), c)}>
          {r.texto}
        </button>
        <MarcaEfeito r={r} />
      </>
    );
  } else if (r.tipo === "lista") {
    corpo =
      r.itens.length === 0 ? (
        <span className="apagado">—</span>
      ) : (
        <ul className="ficha-lista">
          {r.itens.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
          {r.mais > 0 && <li className="apagado">e mais {r.mais}</li>}
        </ul>
      );
  } else {
    corpo = (
      <span className={r.aviso ? "ficha-texto ficha-texto-aviso" : "ficha-texto"} title={r.aviso}>
        {r.texto || "—"}
        {r.aviso && <span className="apagado"> ({r.aviso})</span>}
      </span>
    );
  }
  return (
    <div className="ficha-numero">
      {nome}
      {corpo}
    </div>
  );
}

export const rotuloCurto = (campos, no) => {
  const pai = no.pai ? campos.porCaminho.get(no.pai) : null;
  return pai ? `${pai.nome}, ${no.nome}` : no.nome;
};

/** Fase F: "+2 hab." quando há efeito de habilidade; passar o mouse mostra de onde veio. */
export function MarcaEfeito({ r }) {
  if (!r.deEfeitos?.length) return null;
  const origem = r.deEfeitos.map(rotuloDoEfeito).join("\n");
  const soma = `${r.efeito >= 0 ? "+" : "−"}${formatar(Math.abs(r.efeito))} hab.`;
  // o número mostra o atual: a marca diz o total; nos outros o valor na tela já tem o efeito
  const texto = r.tipo === "dados" ? "hab." : r.tipo === "numero" ? `${soma} = ${formatar(r.valor)}` : r.tipo === "recurso" ? `${soma} no máx.` : soma;
  return (
    <span className="ficha-efeito" title={`Efeito de habilidade (a ficha não muda):\n${origem}`}>
      {texto}
    </span>
  );
}

/** Bônus na hora: "±" abre o campo; com bônus mostra "+2 = 8". 0 tira. */
function Bonus({ caminho, nome, r, travado, mudar }) {
  const [aberto, setAberto] = useState(false);
  const total = r.tipo === "recurso" ? r.max : r.valor;
  if (aberto) {
    return (
      <span className="ficha-bonus">
        bônus
        <CampoNumero
          valor={r.bonus}
          nome={`Bônus em ${nome}`}
          desabilitado={travado}
          aoMudar={(n) => {
            mudar((d) => definirBonus(d, caminho, n));
            setAberto(false);
          }}
        />
        <BotaoIcone icone="fechar" rotulo="Fechar o bônus" onClick={() => setAberto(false)} />
      </span>
    );
  }
  return (
    <button
      className={r.bonus ? "botao botao-pequeno ficha-bonus ficha-bonus-ativo" : "botao botao-pequeno ficha-bonus"}
      title={r.bonus ? `Bônus na hora (${r.tipo === "recurso" ? "no máximo" : "no valor"}); clique pra mudar, 0 tira` : "Bônus na hora"}
      aria-label={`Bônus em ${nome}`}
      disabled={travado}
      onClick={() => setAberto(true)}
    >
      {r.bonus ? `${r.bonus > 0 ? "+" : "−"}${formatar(Math.abs(r.bonus))} = ${formatar(total)}` : "±"}
    </button>
  );
}
