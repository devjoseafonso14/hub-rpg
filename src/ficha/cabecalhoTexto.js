// Leitura do cabeçalho de um .md como TEXTO, linha a linha (a mesma de `caminhos_das_chaves` em
// `src-tauri/src/frontmatter.rs`; as duas usam `fixtures/cabecalho.md`). Serve pro "Gravar na ficha"
// achar a linha de cada campo. Segue o recuo pros grupos; o que vem mais fundo que um valor que não é
// grupo (texto em várias linhas, bloco `|`/`>`, item de lista) é continuação e não conta. Recuo com
// tab e YAML em linha `{ }` ficam de fora. Funções puras (node --test).

/** `chave: valor` de uma linha já sem o recuo, ou null. `depois` = posição logo após o `:`. */
function chaveEValor(conteudo) {
  const p = conteudo[0];
  let chave = "";
  let depois;
  if (p === '"' || p === "'") {
    let i = 1;
    let fechou = false;
    while (i < conteudo.length) {
      const c = conteudo[i];
      if (p === '"' && c === "\\") {
        if (i + 1 < conteudo.length) chave += conteudo[i + 1];
        i += 2;
        continue;
      }
      if (c === p) {
        if (p === "'" && conteudo[i + 1] === "'") {
          chave += "'";
          i += 2;
          continue;
        }
        fechou = true;
        i++;
        break;
      }
      chave += c;
      i++;
    }
    if (!fechou) return null;
    while (conteudo[i] === " ") i++;
    if (conteudo[i] !== ":") return null;
    depois = i + 1;
  } else {
    if ("-[{|>?&*!%@`#".includes(p)) return null;
    let pos = -1;
    for (let i = 0; i < conteudo.length; i++) {
      const prox = conteudo[i + 1];
      if (conteudo[i] === ":" && (prox === undefined || prox === " " || prox === "\t")) {
        pos = i;
        break;
      }
    }
    if (pos < 0) return null;
    chave = conteudo.slice(0, pos).trimEnd();
    depois = pos + 1;
  }
  const resto = conteudo.slice(depois);
  if (resto && resto[0] !== " " && resto[0] !== "\t") return null;
  if (!chave.trim()) return null;
  return { chave, depois, valor: resto.trim() };
}

/**
 * → { bom, linhas, fim, chaves: [{ caminho, i, inicioValor }] } ou null (sem cabeçalho, ou sem fim).
 * `linhas` = o texto (sem o BOM) dividido em "\n" (um "\r" no fim fica na linha: juntar com "\n"
 * devolve o texto igual, byte a byte). `inicioValor` = posição, na linha, logo após o `:`.
 */
export function lerCabecalhoTexto(texto) {
  if (typeof texto !== "string") return null;
  const bom = texto.startsWith("\uFEFF");
  const linhas = (bom ? texto.slice(1) : texto).split("\n");
  const semCr = (l) => (l.endsWith("\r") ? l.slice(0, -1) : l);
  if (semCr(linhas[0]) !== "---") return null;
  const chaves = [];
  const pilha = []; // { recuo, chave, grupo }
  for (let i = 1; i < linhas.length; i++) {
    const linha = semCr(linhas[i]);
    if (linha.trimEnd() === "---" || linha.trimEnd() === "...") return comTrechos({ bom, linhas, fim: i, chaves });
    const conteudo = linha.replace(/^ +/, "");
    if (!conteudo.trim() || conteudo.startsWith("#")) continue;
    const recuo = linha.length - conteudo.length;
    while (pilha.length && pilha.at(-1).recuo >= recuo) pilha.pop();
    if ((pilha.length && !pilha.at(-1).grupo) || conteudo.startsWith("\t")) continue;
    const kv = chaveEValor(conteudo);
    if (!kv) {
      pilha.push({ recuo, chave: "", grupo: false });
      continue;
    }
    const grupo = kv.valor === "" || kv.valor.startsWith("#");
    chaves.push({
      caminho: [...pilha.map((p) => p.chave), kv.chave].join("."),
      partes: [...pilha.map((p) => p.chave), kv.chave],
      i,
      inicioValor: recuo + kv.depois,
      recuo,
      grupo,
      comentario: /(^|\s)#/.test(kv.valor) && !/^["']/.test(kv.valor),
    });
    pilha.push({ recuo, chave: kv.chave, grupo });
  }
  return null;
}

const vaziaOuComentario = (l) => {
  const t = l.trim();
  return t === "" || t.startsWith("#");
};

/**
 * Trecho de cada chave (modo edição): `ini` = 1ª linha (com os comentários e linhas em branco logo
 * acima), `fim` = última linha não vazia e não comentário com recuo maior que o da chave (ou item
 * `- ` no mesmo recuo, embaixo de um grupo). Também: `crlf`, `unidade` (o menor recuo usado; 2 sem
 * nenhum) e `cauda` (1ª linha depois do último trecho do 1º nível: comentários do fim do cabeçalho).
 */
function comTrechos(cab) {
  const { linhas, fim, chaves } = cab;
  const semCr = (l) => (l.endsWith("\r") ? l.slice(0, -1) : l);
  for (const c of chaves) {
    let ini = c.i;
    while (ini - 1 > 0 && vaziaOuComentario(semCr(linhas[ini - 1]))) ini--;
    let ultimo = c.i;
    for (let k = c.i + 1; k < fim; k++) {
      const l = semCr(linhas[k]);
      if (vaziaOuComentario(l)) continue;
      const conteudo = l.replace(/^ +/, "");
      const recuo = l.length - conteudo.length;
      if (recuo > c.recuo || (recuo === c.recuo && c.grupo && /^-( |$)/.test(conteudo))) ultimo = k;
      else break;
    }
    c.ini = ini;
    c.fim = ultimo;
  }
  const recuos = chaves.map((c) => c.recuo).filter((r) => r > 0);
  const raiz = chaves.filter((c) => c.partes.length === 1);
  return {
    ...cab,
    crlf: linhas[0].endsWith("\r"),
    unidade: recuos.length ? Math.min(...recuos) : 2,
    cauda: raiz.length ? Math.max(...raiz.map((c) => c.fim)) + 1 : 1,
  };
}

/** Caminhos na ordem escrita, sem repetir (o mesmo que o Rust manda em `caminhos`). */
export function caminhosDoTexto(texto) {
  const cab = lerCabecalhoTexto(texto);
  return cab ? [...new Set(cab.chaves.map((c) => c.caminho))] : [];
}
