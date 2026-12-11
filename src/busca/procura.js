// A busca em si (sem ir ao disco): nomes e texto, no RPG inteiro ou só numa pasta.
// Separada do índice pra dar pra testar no Node (o índice fala com o Rust).
import { distanciaAproximada, errosAceitos, normalizar, posicoes } from "./texto.js";

const MAX_RESULTADOS = 80;
const TRECHOS_POR_ARQUIVO = 3;

/**
 * O item está dentro da `pasta` (ou de uma subpasta dela)? Caminhos da árvore usam "/".
 * A página de uma pasta pode ficar ao lado dela (`NPCs.md`), então olha também `item.pasta`.
 */
export function dentroDe(item, pasta) {
  if (!pasta) return true;
  const prefixo = `${pasta}/`;
  return item.caminho.startsWith(prefixo) || item.pasta === pasta || (item.pasta?.startsWith(prefixo) ?? false);
}

/**
 * Tira o filtro `pasta:Nome` (ou `pasta:"Nome com espaço"`) do que foi digitado.
 * Devolve { termo (o resto), pasta (o nome digitado, ou null) }.
 */
export function separarPasta(digitado) {
  const m = /(?:^|\s)pasta:(?:"([^"]*)"?|(\S*))/i.exec(digitado);
  if (!m) return { termo: digitado, pasta: null };
  const termo = (digitado.slice(0, m.index) + " " + digitado.slice(m.index + m[0].length)).trim();
  return { termo, pasta: (m[1] ?? m[2] ?? "").trim() };
}

/**
 * Acha a pasta do RPG cujo nome (ou caminho) bate com `nome`, sem acento nem maiúscula.
 * Mais de uma com o mesmo nome: a mais rasa. Nenhuma: null.
 */
export function acharPasta(itens, nome) {
  const alvo = normalizar(nome).replace(/\/+$/, "");
  if (!alvo) return null;
  const pastas = new Set();
  for (const i of itens) {
    const partes = (i.pasta ?? i.caminho.split("/").slice(0, -1).join("/")).split("/").filter(Boolean);
    for (let k = 1; k <= partes.length; k++) pastas.add(partes.slice(0, k).join("/"));
  }
  const achadas = [...pastas].filter((p) => {
    const n = normalizar(p);
    return n === alvo || n.split("/").pop() === alvo;
  });
  achadas.sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length);
  return achadas[0] ?? null;
}

/**
 * Busca `termo` nos `itens` (e no texto deles, em `docs`: caminho → { partes }).
 * Com `pasta`, só dentro dela. Devolve:
 * { arquivos: [item], conteudo: [{ item, total, trechos: [{ antes, achado, depois, pagina }], paginas }], maisConteudo }
 */
export function procurar(itens, docs, termo, pasta = null) {
  const q = normalizar(termo);
  if (!q) return { arquivos: [], conteudo: [] };
  const lista = pasta ? itens.filter((i) => dentroDe(i, pasta)) : itens;
  // com pasta, o caminho só conta depois dela (senão "npc" em "NPCs" acharia tudo)
  const depois = (c) => (pasta && c.startsWith(pasta + "/") ? c.slice(pasta.length + 1) : c);

  // nomes: contém = melhor; senão, aproximado (tolera erro de digitação)
  const aceitos = errosAceitos(q.length);
  const arquivos = [];
  for (const item of lista) {
    const nome = normalizar(item.nome);
    let nota;
    if (nome.startsWith(q)) nota = 0;
    else if (nome.includes(q)) nota = 1;
    else if (normalizar(depois(item.caminho)).includes(q)) nota = 3;
    else if (aceitos > 0) {
      const d = distanciaAproximada(q, nome);
      if (d <= aceitos) nota = 1 + d;
    }
    if (nota !== undefined) arquivos.push({ item, nota });
  }
  arquivos.sort((a, b) => a.nota - b.nota || a.item.nome.length - b.item.nome.length);

  // conteúdo: o termo inteiro, como no Ctrl+F (mínimo 2 letras)
  const conteudo = [];
  if (q.length >= 2) {
    for (const item of lista) {
      const doc = docs.get(item.caminho);
      if (!doc) continue;
      let total = 0;
      const trechos = [];
      const paginas = [];
      for (const p of doc.partes) {
        const achados = posicoes(p.norm, q);
        if (!achados.length) continue;
        total += achados.length;
        if (p.pagina) paginas.push(p.pagina);
        for (const pos of achados) {
          if (trechos.length >= TRECHOS_POR_ARQUIVO) break;
          trechos.push(trecho(p, pos, q.length));
        }
      }
      if (total) conteudo.push({ item, total, trechos, paginas });
    }
    conteudo.sort((a, b) => b.total - a.total || a.item.nome.localeCompare(b.item.nome, "pt-BR"));
  }

  return {
    arquivos: arquivos.slice(0, MAX_RESULTADOS).map((a) => a.item),
    conteudo: conteudo.slice(0, MAX_RESULTADOS),
    maisConteudo: Math.max(0, conteudo.length - MAX_RESULTADOS),
  };
}

const MARCACAO = /[*_`#>|]+/g;

/** Pedaço do texto original em volta de um achado (pos/tamanho no normalizado). */
function trecho(p, pos, tamanho) {
  const ini = p.mapa[pos];
  const fim = p.mapa[pos + tamanho - 1] + 1;
  let a = Math.max(0, ini - 45);
  let d = Math.min(p.texto.length, fim + 70);
  // começa/termina em espaço, pra não cortar palavra
  if (a > 0) a = p.texto.indexOf(" ", a) + 1 || a;
  if (d < p.texto.length) d = p.texto.lastIndexOf(" ", d) > fim ? p.texto.lastIndexOf(" ", d) : d;
  const limpar = (t) => t.replace(/\s+/g, " ").replace(MARCACAO, "");
  return {
    antes: (a > 0 ? "…" : "") + limpar(p.texto.slice(a, ini)).trimStart(),
    achado: p.texto.slice(ini, fim).replace(/\s+/g, " "),
    depois: limpar(p.texto.slice(fim, d)).trimEnd() + (d < p.texto.length ? "…" : ""),
    pagina: p.pagina,
  };
}
