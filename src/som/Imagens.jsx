import { useContext, useEffect, useRef, useState } from "react";
import { readFileBytes } from "../api";
import BotaoIcone from "../components/BotaoIcone";
import Vazio from "../components/Vazio";
import Icone from "../components/Icone";
import { EXTENSOES_IMAGEM, mimePara } from "../viewers/arquivos";
import { extensao, nomeBase } from "../viewers/caminhos";
import { nomePastaOk, pastasDe, trocarPasta } from "../pastas";
import { NOMES_TIPO, TEMPO_MAX, TIPOS, chave, dominioDoLink, ehLink, ehVideoChave, grupoDe, imagensDa, linkDeMidia, nomeDaChave, normalizarTroca, textoDaTroca } from "./fila";
import { MesaContexto } from "./Lista";

const LARGURA = 240;

/** Imagem pequena num canvas: o arquivo inteiro sai da memória logo depois de desenhar. */
function Miniatura({ rpg, arquivo }) {
  const tela = useRef(null);
  const [icone, setIcone] = useState(null); // vídeo, ou imagem que não deu pra ler
  useEffect(() => {
    const ext = extensao(arquivo);
    if (!EXTENSOES_IMAGEM.includes(ext)) return setIcone("video");
    let vivo = true;
    readFileBytes(rpg, arquivo)
      .then((b) => createImageBitmap(new Blob([b], { type: mimePara(ext) }), { resizeWidth: LARGURA, resizeQuality: "medium" }))
      .then((img) => {
        const c = tela.current;
        if (vivo && c) {
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d").drawImage(img, 0, 0);
        }
        img.close();
      })
      .catch(() => vivo && setIcone("imagem"));
    return () => {
      vivo = false;
    };
  }, [rpg, arquivo]);
  return icone ? <Icone nome={icone} /> : <canvas ref={tela} width="0" height="0" />;
}

/** Link da internet: globo e o nome do site. A mesa nunca baixa o link. */
function MiniaturaDoLink({ url }) {
  return (
    <span className="imagem-link">
      <Icone nome="globo" />
      <span className="apagado">{dominioDoLink(url)}</span>
    </span>
  );
}

/** Campo pra colar o endereço de uma imagem ou vídeo da internet. */
function NovoLink({ aoAdicionar, aoCancelar }) {
  const [texto, setTexto] = useState("");
  return (
    <form
      className="imagens-nome-pasta"
      onSubmit={(e) => {
        e.preventDefault();
        if (texto.trim()) aoAdicionar(texto.trim());
      }}
      onKeyDown={(e) => e.key === "Escape" && aoCancelar()}
    >
      <input
        className="campo"
        autoFocus
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="https://.../imagem.jpg"
        aria-label="Endereço da imagem ou do vídeo"
      />
      <button className="botao botao-pequeno" disabled={!texto.trim()}>
        Adicionar
      </button>
      <button type="button" className="botao botao-pequeno" onClick={aoCancelar}>
        Cancelar
      </button>
    </form>
  );
}

/** Jeito, tempo e se espera o vídeo terminar a volta. `aoPadrao`: o item volta a usar o padrão da mesa. */
function EditorTroca({ troca, aoMudar, aoPadrao }) {
  const t = normalizarTroca(troca);
  const mudar = (campos) => aoMudar(normalizarTroca({ ...t, ...campos }));
  return (
    <div className="troca-editor">
      <label>
        Jeito
        <select className="campo" value={t.tipo} onChange={(e) => mudar({ tipo: e.target.value, tempo: t.tempo || 1 })}>
          {TIPOS.map((tipo) => (
            <option key={tipo} value={tipo}>
              {NOMES_TIPO[tipo]}
            </option>
          ))}
        </select>
      </label>
      {t.tipo !== "corte" && (
        <label>
          Tempo (s)
          <input
            className="campo"
            type="number"
            min="0.5"
            max={TEMPO_MAX}
            step="0.5"
            value={t.tempo}
            onChange={(e) => e.target.value !== "" && mudar({ tempo: Number(e.target.value) })}
          />
        </label>
      )}
      <label title="Se o que está na tela é um vídeo, troca só quando ele chega no fim da volta">
        <input type="checkbox" checked={t.esperar} onChange={(e) => mudar({ esperar: e.target.checked })} />
        Esperar o vídeo terminar a volta
      </label>
      {aoPadrao && (
        <button className="botao botao-pequeno" onClick={aoPadrao}>
          Usar o padrão
        </button>
      )}
    </div>
  );
}

/** Nome de pasta (criar ou renomear). Ao renomear, nome vazio desfaz a pasta. */
function NomePasta({ nome = "", aoSalvar, aoCancelar }) {
  const [novo, setNovo] = useState(nome);
  return (
    <form
      className="imagens-nome-pasta"
      onSubmit={(e) => {
        e.preventDefault();
        if (novo.trim() || nome) aoSalvar(novo.trim());
      }}
      onKeyDown={(e) => e.key === "Escape" && aoCancelar()}
    >
      <input
        className="campo"
        autoFocus
        onFocus={(e) => e.target.select()}
        value={novo}
        onChange={(e) => setNovo(e.target.value)}
        placeholder="Nome da pasta"
        maxLength={80}
        aria-label="Nome da pasta"
      />
      <button className="botao botao-pequeno" disabled={!novo.trim() && !nome}>
        Salvar
      </button>
      <button type="button" className="botao botao-pequeno" onClick={aoCancelar}>
        Cancelar
      </button>
    </form>
  );
}

/** Abertura da live: imagem ou vídeo (do RPG, ou um da fila, link incluso), música, volume, som do vídeo e segundos. */
function EditorAbertura({ abertura, imagens, aoMudar, aoEscolher }) {
  const a = abertura;
  const k = a && chave(a.fundo);
  const video = Boolean(a) && ehVideoChave(k);
  return (
    <div className="troca-editor">
      <label>
        Imagem ou vídeo
        <select
          className="campo"
          value={k ?? ""}
          onChange={(e) => {
            const item = imagens.find((i) => chave(i) === e.target.value);
            if (item) aoMudar({ fundo: item });
          }}
        >
          {!k && <option value="">Escolha um da fila…</option>}
          {k && !imagens.some((i) => chave(i) === k) && <option value={k}>{nomeDaChave(k, nomeBase)}</option>}
          {imagens.map((i) => (
            <option key={chave(i)} value={chave(i)}>
              {nomeDaChave(chave(i), nomeBase)}
            </option>
          ))}
        </select>
      </label>
      <button className="botao botao-pequeno" onClick={() => aoEscolher("abertura")}>
        Do RPG…
      </button>
      {a && (
        <>
          <span>
            Música: {a.som ? nomeBase(a.som) : "nenhuma"}{" "}
            <button className="botao botao-pequeno" onClick={() => aoEscolher("aberturaSom")}>
              {a.som ? "Trocar" : "Escolher"}
            </button>
            {a.som && (
              <button className="som-opcao" onClick={() => aoMudar({ som: null })} aria-label="Tirar a música da abertura" title="Tirar a música">
                <Icone nome="fechar" />
              </button>
            )}
          </span>
          {a.som && (
            <label>
              Volume
              <input type="range" min="0" max="100" value={a.volume} onChange={(e) => aoMudar({ volume: Number(e.target.value) })} />
            </label>
          )}
          {video && (
            <label>
              <input type="checkbox" checked={a.somDoVideo} onChange={(e) => aoMudar({ somDoVideo: e.target.checked })} />
              Usar o som do vídeo
            </label>
          )}
          {!video && !a.som && (
            <label title="Quanto tempo a imagem fica antes de passar pro primeiro fundo da fila">
              Segundos
              <input
                className="campo"
                type="number"
                min="1"
                max="600"
                value={a.segundos}
                onChange={(e) => e.target.value !== "" && aoMudar({ segundos: Number(e.target.value) })}
              />
            </label>
          )}
          <button className="botao botao-pequeno" onClick={() => aoMudar(null)}>
            Tirar abertura
          </button>
        </>
      )}
      <p className="apagado">
        Entra no “Começar a live” e passa pro primeiro fundo da fila quando acaba
        {video ? " (o fim do vídeo)" : a?.som ? " (o fim da música)" : ""}. A abertura não vai no exportar.
      </p>
    </div>
  );
}

const AVISO_NOME = "O nome da pasta precisa ter de 1 a 80 letras, sem / nem \\.";

const AVISO_LINK =
  "Não deu pra usar esse endereço. Cole o endereço direto da imagem ou do vídeo, começando com https:// (endereços da rede de casa não valem).";

/** Painel com a fila de imagens e vídeos da live: um clique mostra; arrastar muda a ordem e a pasta. */
export default function Imagens() {
  const { rpg, mesa, pedir, mudarAbertura, mostrar, mostrarVizinha, adicionarLink, mudarFila, mudarTroca, mudarItem, esperando } = useContext(MesaContexto);
  const { fila, fundo, troca } = mesa;
  const imagens = imagensDa(fila);
  const pastas = pastasDe(fila);
  const arrastada = useRef(null);
  const [alvo, setAlvo] = useState(null); // chave da imagem, "solto" ou "pasta:Nome"
  const [editando, setEditando] = useState(null); // "padrao" ou a chave do item
  const [nomeando, setNomeando] = useState(null); // "nova" ou o nome da pasta que está sendo renomeada
  const [fechadas, setFechadas] = useState(() => new Set()); // só na memória
  const [aviso, setAviso] = useState(null);
  const [colando, setColando] = useState(false); // campo do link aberto

  // pasta sem nome = fora das pastas
  function soltar(e, pasta, antesDe) {
    e.preventDefault();
    e.stopPropagation();
    setAlvo(null);
    const a = arrastada.current;
    if (!a || a === antesDe) return;
    const item = fila.find((i) => chave(i) === a);
    if (!item) return;
    const { pasta: _antiga, ...sem } = item;
    const movido = pasta ? { ...sem, pasta } : sem;
    const resto = fila.filter((i) => i !== item);
    let destino = antesDe ? resto.findIndex((i) => chave(i) === antesDe) : resto.length;
    // na mesma pasta, pra frente entra depois da imagem onde soltou; pra trás, antes dela
    if (antesDe && (item.pasta || null) === (pasta || null) && fila.indexOf(item) < fila.findIndex((i) => chave(i) === antesDe)) destino += 1;
    mudarFila(resto.toSpliced(destino, 0, movido));
  }
  const receber = (alvoDe, pasta, antesDe) => ({
    onDragOver: (e) => {
      if (!arrastada.current) return;
      e.preventDefault();
      e.stopPropagation();
      setAlvo(alvoDe);
    },
    onDrop: (e) => soltar(e, pasta, antesDe),
  });

  function nomearPasta(nome) {
    const antiga = nomeando;
    if (antiga === "nova" || nome) {
      if (!nomePastaOk(nome)) return setAviso(AVISO_NOME);
    }
    setAviso(null);
    setNomeando(null);
    if (antiga === "nova") {
      if (!pastas.includes(nome)) mudarFila([...fila, { pasta: nome }]);
    } else if (nome !== antiga) {
      // nome que já existe junta as duas; vazio desfaz a pasta (as imagens ficam fora das pastas)
      mudarFila(trocarPasta(fila, antiga, nome || undefined, (i) => chave(i) !== null));
    }
  }

  function novoLink(texto) {
    const url = linkDeMidia(texto);
    if (!url) return setAviso(AVISO_LINK);
    setAviso(null);
    setColando(false);
    adicionarLink(url);
  }

  const linha = (item) => {
    const a = chave(item);
    const nome = nomeDaChave(a, nomeBase);
    const naLive = a === fundo;
    const esperandoEsta = naLive && esperando === a;
    return (
      <li
        key={a}
        className={alvo === a ? "imagem-alvo" : undefined}
        draggable
        onDragStart={(e) => {
          arrastada.current = a;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", a);
        }}
        onDragEnd={() => {
          arrastada.current = null;
          setAlvo(null);
        }}
        {...receber(a, item.pasta, a)}
      >
        <button
          className="imagem"
          aria-pressed={naLive}
          // esperando o vídeo: clicar de novo troca na hora
          onClick={() => mostrar(naLive && !esperandoEsta ? null : a)}
          title={esperandoEsta ? "Esperando o vídeo terminar a volta. Clique pra trocar agora" : naLive ? "Na live. Clique pra tirar" : a}
        >
          <span className="imagem-quadro">
            {ehLink(a) ? <MiniaturaDoLink url={a} /> : <Miniatura rpg={rpg.pasta} arquivo={a} />}
            {item.troca && <span className="imagem-propria" title={`Troca própria: ${textoDaTroca(item.troca)}`} />}
          </span>
          <span className="som-nome">{nome}</span>
        </button>
        <button
          className="som-opcao imagem-ajustar"
          aria-expanded={editando === a}
          onClick={() => setEditando(editando === a ? null : a)}
          aria-label={`Ajustar a troca de ${nome}`}
          title="Ajustar como esta imagem entra"
        >
          <Icone nome="ajustes" />
        </button>
        <button
          className="som-opcao imagem-tirar"
          onClick={() => mudarFila(fila.filter((i) => i !== item))}
          aria-label={`Tirar ${nome} da fila`}
          title="Tirar da fila"
        >
          <Icone nome="fechar" />
        </button>
        {editando === a && (
          <EditorTroca
            troca={item.troca ?? troca}
            aoMudar={(t) => mudarItem(a, { troca: t })}
            aoPadrao={item.troca ? () => mudarItem(a, { troca: undefined }) : undefined}
          />
        )}
      </li>
    );
  };

  const soltas = imagens.filter((i) => !i.pasta);
  return (
    <div className="painel-rolagem mesa-lista">
      <header>
        <BotaoIcone icone="mais" rotulo="Adicionar imagens" onClick={() => pedir("imagens")} />
        <BotaoIcone
          icone="globo"
          rotulo="Adicionar link"
          dica="Adicionar link: imagem ou vídeo da internet. Links usam a internet só enquanto estão na tela."
          onClick={() => setColando(true)}
          disabled={colando}
        />
        <BotaoIcone icone="pasta" rotulo="Nova pasta" onClick={() => setNomeando("nova")} disabled={nomeando === "nova"} />
        {grupoDe(fila, fundo).length > 1 && (
          <>
            <BotaoIcone icone="anterior" rotulo="Anterior" dica="Anterior: anda dentro da pasta da imagem na tela" onClick={() => mostrarVizinha(-1)} />
            <BotaoIcone icone="proxima" rotulo="Próxima" dica="Próxima: anda dentro da pasta da imagem na tela" onClick={() => mostrarVizinha(1)} />
          </>
        )}
        <button
          className="botao botao-pequeno barra-estado"
          aria-expanded={editando === "padrao"}
          onClick={() => setEditando(editando === "padrao" ? null : "padrao")}
          title={`Troca: ${textoDaTroca(troca)}. Como uma imagem entra no lugar da outra (as que não têm ajuste próprio)`}
        >
          Troca: {textoDaTroca(troca)}
        </button>
        <button
          className="botao botao-pequeno barra-estado"
          aria-expanded={editando === "abertura"}
          onClick={() => setEditando(editando === "abertura" ? null : "abertura")}
          title={`Abertura: ${mesa.abertura ? nomeDaChave(chave(mesa.abertura.fundo), nomeBase) : "nenhuma"}. Imagem ou vídeo, com música, que entra quando a live começa`}
        >
          Abertura: {mesa.abertura ? nomeDaChave(chave(mesa.abertura.fundo), nomeBase) : "nenhuma"}
        </button>
      </header>
      {editando === "padrao" && <EditorTroca troca={troca} aoMudar={mudarTroca} />}
      {editando === "abertura" && <EditorAbertura abertura={mesa.abertura} imagens={imagens} aoMudar={mudarAbertura} aoEscolher={pedir} />}
      {aviso && <p className="aviso-erro">{aviso}</p>}
      {colando && (
        <>
          <NovoLink aoAdicionar={novoLink} aoCancelar={() => (setColando(false), setAviso(null))} />
          <p className="apagado">
            O endereço direto do arquivo (.jpg, .png, .gif, .webp, .mp4, .webm). Página de vídeo (YouTube, Twitch) não funciona. Links usam a internet
            só enquanto estão na tela.
          </p>
        </>
      )}
      {nomeando === "nova" && <NomePasta aoSalvar={nomearPasta} aoCancelar={() => (setNomeando(null), setAviso(null))} />}
      {imagens.length === 0 && (
        <Vazio
          texto="Nenhuma imagem ainda."
          botao={{
            rotulo: "Adicionar imagens",
            icone: "mais",
            dica: "Escolha as imagens e vídeos da sessão. Depois, um clique mostra cada um na tela da live",
            aoClicar: () => pedir("imagens"),
          }}
        />
      )}
      <div {...receber("solto", undefined, null)}>
        {soltas.length > 0 && <ul className="imagens">{soltas.map(linha)}</ul>}
        {alvo && pastas.length > 0 && (
          <p className={alvo === "solto" ? "apagado imagens-solte imagens-alvo" : "apagado imagens-solte"}>Solte aqui pra deixar fora das pastas</p>
        )}
      </div>
      {pastas.map((p) => {
        const dentro = imagens.filter((i) => i.pasta === p);
        const aberta = !fechadas.has(p);
        const alvoDe = `pasta:${p}`;
        return (
          <section key={p} className="imagens-pasta" {...receber(alvoDe, p, null)}>
            {nomeando === p ? (
              <NomePasta nome={p} aoSalvar={nomearPasta} aoCancelar={() => (setNomeando(null), setAviso(null))} />
            ) : (
              <div className={alvo === alvoDe ? "imagens-pasta-titulo linha-hover imagens-alvo" : "imagens-pasta-titulo linha-hover"}>
                <button
                  className="imagens-pasta-nome"
                  aria-expanded={aberta}
                  onClick={() => setFechadas((f) => (aberta ? new Set(f).add(p) : new Set([...f].filter((x) => x !== p))))}
                >
                  <Icone nome="pasta" />
                  {p}
                  <span className="apagado">{dentro.length}</span>
                </button>
                <button className="som-opcao acao-hover" onClick={() => setNomeando(p)} aria-label={`Renomear a pasta ${p}`} title="Renomear (nome de outra pasta junta as duas)">
                  <Icone nome="editar" />
                </button>
                <button
                  className="som-opcao acao-hover"
                  onClick={() => mudarFila(trocarPasta(fila, p, undefined, (i) => chave(i) !== null))}
                  aria-label={`Desfazer a pasta ${p}`}
                  title="Desfazer a pasta (as imagens ficam na fila, fora das pastas)"
                >
                  <Icone nome="fechar" />
                </button>
              </div>
            )}
            {aberta &&
              (dentro.length > 0 ? (
                <ul className="imagens">{dentro.map(linha)}</ul>
              ) : (
                <p className="apagado imagens-solte">Pasta vazia: arraste imagens pra cá.</p>
              ))}
          </section>
        );
      })}
    </div>
  );
}
