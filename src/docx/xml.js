// Leitor de XML bem pequeno que guarda a POSIÇÃO de cada elemento no texto.
// É isso que deixa trocar só o parágrafo editado e manter o resto do .docx igual, letra por letra.

const PEDACO =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;

/**
 * Elemento raiz: { nome, ini, fim, abreFim, fechaIni, filhos }.
 * ini..fim = o elemento inteiro; abreFim..fechaIni = o que tem dentro.
 * Dá erro se uma tag não fecha (XML quebrado).
 */
export function arvore(xml) {
  if (/<!DOCTYPE/i.test(xml.slice(0, 2000))) throw new Error("XML com DOCTYPE");
  const topo = { nome: null, filhos: [] };
  const pilha = [topo];
  PEDACO.lastIndex = 0;
  let m;
  while ((m = PEDACO.exec(xml))) {
    const [tudo, fecha, abre, resto] = m;
    const pai = pilha[pilha.length - 1];
    if (fecha) {
      if (pai.nome !== fecha) throw new Error(`tag </${fecha}> fora do lugar`);
      pai.fechaIni = m.index;
      pai.fim = m.index + tudo.length;
      pilha.pop();
    } else if (abre) {
      const no = { nome: abre, ini: m.index, abreFim: m.index + tudo.length, filhos: [] };
      pai.filhos.push(no);
      if (resto.endsWith("/")) no.fechaIni = no.fim = no.abreFim;
      else pilha.push(no);
    }
  }
  if (pilha.length !== 1 || topo.filhos.length !== 1) throw new Error("XML incompleto");
  return topo.filhos[0];
}

/** Chama fn em cada descendente (e no próprio nó). Sem recursão: documento fundo não estoura. */
export function percorrer(no, fn) {
  const fila = [no];
  while (fila.length) {
    const n = fila.pop();
    fn(n);
    for (let i = n.filhos.length - 1; i >= 0; i--) fila.push(n.filhos[i]);
  }
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodificar(s) {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (tudo, e) => {
    if (e[0] !== "#") return ENTIDADES[e] ?? tudo;
    return String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  });
}

/** Texto → XML, sem os caracteres de controle que o XML proíbe. */
export function codificar(s) {
  return s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Valor de um atributo na tag de abertura de um trecho de XML, ou null. */
export function atributo(trecho, nome) {
  const tag = trecho.slice(0, trecho.indexOf(">") + 1);
  const m = tag.match(new RegExp(`\\s${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
  return m ? decodificar(m[1] ?? m[2]) : null;
}
