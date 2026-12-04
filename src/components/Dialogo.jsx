import { useEffect, useRef, useState } from "react";

/** Janela modal simples. Escape ou clique fora cancelam. */
export function Modal({ titulo, largo, aoCancelar, children }) {
  useEffect(() => {
    const tecla = (e) => e.key === "Escape" && aoCancelar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoCancelar]);

  return (
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoCancelar()}>
      <div className={largo ? "modal modal-largo" : "modal"} role="dialog" aria-modal="true" aria-label={titulo}>
        <h2 className="modal-titulo">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

/** Pede um nome (ex.: "Salvar layout como"). */
export function PedirNome({ titulo, inicial = "", botao = "Salvar", aoConfirmar, aoCancelar }) {
  const [nome, setNome] = useState(inicial);
  const campo = useRef(null);

  useEffect(() => {
    campo.current?.focus();
    campo.current?.select();
  }, []);

  const valido = nome.trim().length > 0;
  return (
    <Modal titulo={titulo} aoCancelar={aoCancelar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valido) aoConfirmar(nome.trim());
        }}
      >
        <input
          ref={campo}
          className="campo"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={100}
          aria-label="Nome"
        />
        <div className="modal-acoes">
          <button type="button" className="botao" onClick={aoCancelar}>
            Cancelar
          </button>
          <button type="submit" className="botao botao-principal" disabled={!valido}>
            {botao}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Pergunta com várias saídas: opcoes = [{ rotulo, acao, principal?, perigo? }]. */
export function Perguntar({ titulo, texto, opcoes, aoCancelar }) {
  return (
    <Modal titulo={titulo} aoCancelar={aoCancelar}>
      {texto && <p className="apagado">{texto}</p>}
      <div className="modal-acoes">
        <button className="botao" onClick={aoCancelar}>
          Cancelar
        </button>
        {opcoes.map((o) => (
          <button
            key={o.rotulo}
            className={
              o.principal ? "botao botao-principal" : o.perigo ? "botao botao-perigo" : "botao"
            }
            onClick={o.acao}
          >
            {o.rotulo}
          </button>
        ))}
      </div>
    </Modal>
  );
}

const semAcento = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Arquivos da árvore (pastas com página contam como o .md delas): [{ caminho, nome, pasta }]. */
function arquivosDa(arvore, out = []) {
  for (const no of arvore) {
    if (no.tipo === "pasta") {
      if (no.pagina) out.push({ caminho: no.pagina, nome: no.nome });
      arquivosDa(no.filhos, out);
    } else {
      out.push({ caminho: no.caminho, nome: no.nome });
    }
  }
  return out;
}

/** Escolhe um arquivo do RPG pra linkar (busca pelo nome). aoConfirmar(caminho). */
export function PedirLink({ rpg, atual, carregarArvore, aoConfirmar, aoCancelar }) {
  const [arquivos, setArquivos] = useState(null);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState(null);
  const campo = useRef(null);

  useEffect(() => {
    campo.current?.focus();
    carregarArvore(rpg)
      .then((a) => setArquivos(arquivosDa(a).filter((f) => f.caminho !== atual)))
      .catch((e) => setErro(String(e)));
  }, [rpg, atual, carregarArvore]);

  const termo = semAcento(busca.trim());
  const achados = (arquivos ?? [])
    .filter((f) => !termo || semAcento(f.caminho).includes(termo))
    .slice(0, 40);

  return (
    <Modal titulo="Link pra outro arquivo" aoCancelar={aoCancelar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (achados[0]) aoConfirmar(achados[0].caminho);
        }}
      >
        <input
          ref={campo}
          className="campo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Procurar pelo nome…"
          aria-label="Procurar arquivo"
        />
      </form>
      {erro && <p className="aviso-erro">{erro}</p>}
      <ul className="lista-escolha">
        {arquivos === null && !erro && <li className="apagado">Carregando…</li>}
        {arquivos !== null && achados.length === 0 && <li className="apagado">Nenhum arquivo com esse nome.</li>}
        {achados.map((f) => (
          <li key={f.caminho}>
            <button type="button" onClick={() => aoConfirmar(f.caminho)}>
              <span>{f.nome}</span>
              <span className="apagado">{f.caminho}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="modal-acoes">
        <button className="botao" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </Modal>
  );
}
