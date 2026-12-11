import { useContext, useMemo, useState } from "react";
import { readFile } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import { lerCampos, numerosDaFicha } from "./campos.js";
import { mdDaArvore } from "./combate.js";
import {
  acharNo, addCampo, addGrupo, addItem, addLista, criarRascunho, erroNoNome, formaDe, gruposCopiaveis, montarDado, mudarItens,
  marcarValor, mudarRolar, mudarValor, paraObjeto, renomear, rolarDe, tirar,
} from "./editarCabecalho.js";
import { ArvoreContexto } from "./arvoreContexto.js";

const TIPOS = { numero: "número (muda em jogo)", valor: "valor fixo", recurso: "saldo (atual/máximo)", formula: "conta", dados: "dado", texto: "texto", lista: "lista", grupo: "grupo" };

/**
 * A ficha em modo Editar (fase A2): os cartões viram formulário. Tudo mexe só no rascunho (`r`);
 * o arquivo só muda no Salvar do painel. Nada aqui sabe de um RPG.
 */
export default function EditorFicha({ rpg, ficha, r, setR }) {
  const campos = useMemo(() => lerCampos(paraObjeto(r.raiz)), [r]);
  const ctx = { rpg, ficha, r, setR, campos };
  const soltos = r.raiz.filter((n) => !n.oculto && n.tipo !== "grupo");
  const grupos = r.raiz.filter((n) => n.tipo === "grupo");
  return (
    <div className="ficha-cartoes">
      <section className="ficha-cartao" aria-label="Geral">
        <h3 className="ficha-cartao-titulo">Geral</h3>
        {soltos.map((n) => (
          <Linha key={n.id} no={n} caminho={n.nome} idDono={null} {...ctx} />
        ))}
        <Adicionar idDono={null} {...ctx} />
      </section>
      {grupos.map((g) => (
        <section key={g.id} className="ficha-cartao" aria-label={g.nome}>
          <Grupo g={g} caminho={g.nome} idDono={null} nivel={0} {...ctx} />
        </section>
      ))}
      <section className="ficha-cartao">
        <PedirNome rotulo="+ cartão" dica="Um grupo novo no 1º nível" validar={(n) => erroNoNome(r, null, n)} aoOk={(n) => setR(addGrupo(r, null, n))} />
      </section>
    </div>
  );
}

function Grupo({ g, caminho, idDono, nivel, ...ctx }) {
  const { r, setR, campos } = ctx;
  const dados = g.filhos.filter((f) => campos.porCaminho.get(`${caminho}.${f.nome}`)?.tipo === "dados");
  return (
    <>
      <div className="ficha-numero">
        <Nome no={g} idDono={idDono} titulo={nivel === 0} {...ctx} />
        <BotaoIcone icone="lixeira" rotulo={`Tirar o grupo ${g.nome}`} onClick={() => setR(tirar(r, g.id))} />
      </div>
      {dados.length > 0 && (
        <label className="ficha-numero apagado">
          Ao clicar no nome, rolar:
          <select className="campo campo-pequeno" value={rolarDe(g)} onChange={(e) => setR(mudarRolar(r, g.id, e.target.value))}>
            <option value="">(nenhum)</option>
            {dados.map((d) => (
              <option key={d.id} value={d.nome}>
                {d.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="ficha-sub">
        {g.filhos
          .filter((f) => !f.oculto)
          .map((f) =>
            f.tipo === "grupo" ? (
              <Grupo key={f.id} g={f} caminho={`${caminho}.${f.nome}`} idDono={g.id} nivel={nivel + 1} {...ctx} />
            ) : (
              <Linha key={f.id} no={f} caminho={`${caminho}.${f.nome}`} idDono={g.id} {...ctx} />
            ),
          )}
        <Adicionar idDono={g.id} {...ctx} />
      </div>
    </>
  );
}

/** Nome digitável: vale ao sair do campo (ou Enter) se for válido; senão mostra o porquê. */
function Nome({ no, idDono, titulo, r, setR }) {
  const [texto, setTexto] = useState(null);
  const [erro, setErro] = useState(null);
  const confirmar = () => {
    if (texto === null || texto.trim() === no.nome) return setTexto(null), setErro(null);
    const e = erroNoNome(r, idDono, texto, no.id);
    if (e) return setErro(e);
    setR(renomear(r, no.id, texto));
    setTexto(null);
    setErro(null);
  };
  return (
    <span className="ficha-nome-editar">
      <input
        className={titulo ? "campo campo-pequeno ficha-cartao-titulo" : "campo campo-pequeno"}
        aria-label={`Nome de ${no.nome}`}
        value={texto ?? no.nome}
        maxLength={60}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={confirmar}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {erro && <span className="ficha-texto-aviso">{erro}</span>}
    </span>
  );
}

function Linha({ no, caminho, idDono, ...ctx }) {
  const { r, setR, campos } = ctx;
  const [dado, setDado] = useState(false);
  const lido = campos.porCaminho.get(caminho);
  let corpo;
  if (no.tipo === "valor") {
    corpo = (
      <>
        <input className="campo ficha-valor-editar" aria-label={`Valor de ${no.nome}`} value={no.valor} onChange={(e) => setR(mudarValor(r, no.id, e.target.value))} />
        <span className={lido?.aviso ? "ficha-texto-aviso" : "apagado"} title={lido?.aviso}>
          {TIPOS[lido?.tipo] ?? ""}
          {lido?.aviso ? ` (${lido.aviso})` : ""}
        </span>
        {(lido?.tipo === "numero" || lido?.tipo === "valor") && (
          <label className="apagado" title="Valor fixo: sem − e + em jogo, muda só aqui no Editar">
            <input type="checkbox" checked={lido.tipo === "valor"} onChange={(e) => setR(marcarValor(r, caminho, e.target.checked))} /> valor fixo
          </label>
        )}
        <button className="botao botao-pequeno" onClick={() => setDado(!dado)} aria-expanded={dado}>
          montar dado
        </button>
      </>
    );
  } else if (no.tipo === "lista") {
    corpo = <Itens no={no} r={r} setR={setR} />;
  } else {
    corpo = <span className="apagado">não dá pra editar aqui (use o editor de texto)</span>;
  }
  return (
    <>
      <div className="ficha-numero">
        {no.tipo === "fixo" ? <span className="ficha-nome">{no.nome}</span> : <Nome no={no} idDono={idDono} {...ctx} />}
        {corpo}
        <BotaoIcone icone="lixeira" rotulo={`Tirar ${no.nome}`} onClick={() => setR(tirar(r, no.id))} />
      </div>
      {dado && <MontarDado no={no} idDono={idDono} campos={campos} r={r} setR={setR} aoFechar={() => setDado(false)} />}
    </>
  );
}

function Itens({ no, r, setR }) {
  const [texto, setTexto] = useState(null);
  return (
    <textarea
      className="campo ficha-itens"
      rows={Math.min(6, Math.max(2, no.itens.length + 1))}
      placeholder="Um item por linha"
      aria-label={`Itens de ${no.nome}`}
      value={texto ?? no.itens.join("\n")}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => {
        if (texto !== null) setR(mudarItens(r, no.id, texto.split("\n").map((l) => l.trim()).filter(Boolean)));
        setTexto(null);
      }}
    />
  );
}

const LADOS = [4, 6, 8, 10, 12, 20, 100];

function MontarDado({ no, idDono, campos, r, setR, aoFechar }) {
  const [quantos, setQuantos] = useState("1");
  const [lados, setLados] = useState("6");
  const [somar, setSomar] = useState("");
  const [fixo, setFixo] = useState("0");
  const numeros = numerosDaFicha(campos);
  return (
    <div className="ficha-numero ficha-montar-dado">
      <input className="campo ficha-valor" inputMode="numeric" aria-label="Quantos dados" value={quantos} onChange={(e) => setQuantos(e.target.value)} />
      d
      <select className="campo campo-pequeno" aria-label="Lados" value={lados} onChange={(e) => setLados(e.target.value)}>
        {LADOS.map((l) => (
          <option key={l}>{l}</option>
        ))}
      </select>
      +
      <select className="campo campo-pequeno" aria-label="Somar um número da ficha" value={somar} onChange={(e) => setSomar(e.target.value)}>
        <option value="">(nada)</option>
        {numeros.map((n) => (
          <option key={n.nome} value={n.nome}>
            {n.nome.replaceAll(".", " › ")}
          </option>
        ))}
      </select>
      +
      <input className="campo ficha-valor" inputMode="numeric" aria-label="Número fixo" value={fixo} onChange={(e) => setFixo(e.target.value)} />
      <button
        className="botao botao-pequeno"
        onClick={() => {
          setR(mudarValor(r, no.id, montarDado(r, idDono, { quantos, lados, somar: somar ? [somar] : [], fixo })));
          aoFechar();
        }}
      >
        Usar
      </button>
    </div>
  );
}

/** "+ campo", "+ lista", "+ grupo" e "+ item" num grupo (ou no 1º nível). */
function Adicionar({ idDono, rpg, ficha, r, setR }) {
  const [abrir, setAbrir] = useState(null); // null | "campo" | "lista" | "grupo" | "item"
  const validar = (n) => erroNoNome(r, idDono, n);
  if (abrir === "item") return <NovoItem idDono={idDono} rpg={rpg} ficha={ficha} r={r} setR={setR} aoFechar={() => setAbrir(null)} />;
  if (abrir) {
    const fazer = { campo: (n) => addCampo(r, idDono, n), lista: (n) => addLista(r, idDono, n), grupo: (n) => addGrupo(r, idDono, n) }[abrir];
    return <PedirNome rotulo={`+ ${abrir}`} aberto validar={validar} aoOk={(n) => (setR(fazer(n)), setAbrir(null))} aoCancelar={() => setAbrir(null)} />;
  }
  return (
    <div className="ficha-adicionar">
      {["campo", "lista", "grupo", "item"].map((k) => (
        <button key={k} className="botao botao-pequeno" onClick={() => setAbrir(k)}>
          + {k}
        </button>
      ))}
    </div>
  );
}

function PedirNome({ rotulo, dica, aberto = false, validar, aoOk, aoCancelar }) {
  const [ativo, setAtivo] = useState(aberto);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState(null);
  if (!ativo)
    return (
      <button className="botao botao-pequeno" title={dica} onClick={() => setAtivo(true)}>
        {rotulo}
      </button>
    );
  const cancelar = () => (setAtivo(false), setNome(""), setErro(null), aoCancelar?.());
  return (
    <form
      className="ficha-adicionar"
      onSubmit={(e) => {
        e.preventDefault();
        const er = validar(nome);
        if (er) return setErro(er);
        aoOk(nome);
        setNome("");
        setErro(null);
        if (!aberto) setAtivo(false);
      }}
    >
      <input className="campo campo-pequeno" autoFocus placeholder="Nome" aria-label="Nome" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />
      <button className="botao botao-pequeno" type="submit">
        Pôr
      </button>
      <button className="botao botao-pequeno" type="button" onClick={cancelar}>
        Cancelar
      </button>
      {erro && <span className="ficha-texto-aviso">{erro}</span>}
    </form>
  );
}

/** "+ item": nome e de onde vem a forma (vazio, um grupo desta ficha ou de outra ficha do RPG). */
function NovoItem({ idDono, rpg, ficha, r, setR, aoFechar }) {
  const arvore = useContext(ArvoreContexto);
  const [nome, setNome] = useState("");
  const [fonte, setFonte] = useState(""); // "" = vazio | "aqui:<id>" | "outra"
  const [outra, setOutra] = useState(null); // { caminho, r, grupos } | { erro }
  const [grupoOutra, setGrupoOutra] = useState("");
  const [erro, setErro] = useState(null);
  const daqui = gruposCopiaveis(r);
  const fichas = mdDaArvore(arvore).filter((f) => f.caminho !== ficha);

  function escolherFicha(caminho) {
    setOutra(null);
    setGrupoOutra("");
    if (!caminho) return;
    readFile(rpg, caminho).then(
      (a) => {
        const r2 = criarRascunho("", a.cabecalho, a.caminhos, a.ordem);
        const grupos = gruposCopiaveis(r2);
        setOutra(grupos.length ? { caminho, r: r2, grupos } : { erro: "Essa ficha não tem grupos com campos." });
      },
      (e) => setOutra({ erro: `Não deu pra abrir a ficha: ${e?.message ?? e}` }),
    );
  }

  function pronto(e) {
    e.preventDefault();
    const er = erroNoNome(r, idDono, nome);
    if (er) return setErro(er);
    let forma = [];
    if (fonte.startsWith("aqui:")) forma = formaDe(acharNo(r, fonte.slice(5))?.no.filhos);
    else if (fonte === "outra") {
      if (!outra?.r || !grupoOutra) return setErro("Escolha a ficha e o item de lá.");
      forma = formaDe(acharNo(outra.r, grupoOutra)?.no.filhos);
    }
    setR(addItem(r, idDono, nome, forma));
    aoFechar();
  }

  return (
    <form className="ficha-adicionar ficha-novo-item" onSubmit={pronto}>
      <input className="campo campo-pequeno" autoFocus placeholder="Nome do item" aria-label="Nome do item" maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />
      <select className="campo campo-pequeno" aria-label="Igual a" value={fonte} onChange={(e) => setFonte(e.target.value)}>
        <option value="">vazio</option>
        {daqui.map((g) => (
          <option key={g.id} value={`aqui:${g.id}`}>
            igual a {g.rotulo}
          </option>
        ))}
        {fichas.length > 0 && <option value="outra">igual a um de outra ficha…</option>}
      </select>
      {fonte === "outra" && (
        <>
          <select className="campo campo-pequeno" aria-label="Ficha" value={outra?.caminho ?? ""} onChange={(e) => escolherFicha(e.target.value)}>
            <option value="">ficha…</option>
            {fichas.map((f) => (
              <option key={f.caminho} value={f.caminho}>
                {f.nome}
              </option>
            ))}
          </select>
          {outra?.grupos && (
            <select className="campo campo-pequeno" aria-label="Item da outra ficha" value={grupoOutra} onChange={(e) => setGrupoOutra(e.target.value)}>
              <option value="">item…</option>
              {outra.grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.rotulo}
                </option>
              ))}
            </select>
          )}
          {outra?.erro && <span className="ficha-texto-aviso">{outra.erro}</span>}
        </>
      )}
      <button className="botao botao-pequeno" type="submit">
        Pôr
      </button>
      <button className="botao botao-pequeno" type="button" onClick={aoFechar}>
        Cancelar
      </button>
      {erro && <span className="ficha-texto-aviso">{erro}</span>}
    </form>
  );
}
