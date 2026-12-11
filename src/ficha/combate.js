// Combate (etapa 10, parte C): ordem de iniciativa das fichas escolhidas. Tudo fica nos `params`
// do painel do layout: { fichas: [{ caminho, iniciativa }], campoOrdem, campoVida, vez, rodada }.
// `vez` é o caminho da ficha da vez (não a posição, pra sobreviver a mudanças de ordem).
// Funções puras (node --test). O layout pode vir importado, então tudo é conferido.
import { comoNumero, LIMITES } from "./numeros.js";

export const MAX_FICHAS = 50;

// campo escolhido: texto = o nome; null = "(nenhum)" de propósito; undefined = não escolhido (o painel sugere)
const campo = (v) => (v === null ? null : typeof v === "string" && v.trim() && Array.from(v).length <= LIMITES.caminho ? v : undefined);
const ehFicha = (c) =>
  typeof c === "string" &&
  c.length <= 1000 &&
  /\.md$/i.test(c) &&
  !/[\\\u0000-\u001f]/.test(c) &&
  !c.startsWith("/") &&
  !c.split("/").includes("..");

export function limparParams(p) {
  const fichas = [];
  for (const f of Array.isArray(p?.fichas) ? p.fichas : []) {
    if (!ehFicha(f?.caminho) || fichas.some((x) => x.caminho === f.caminho)) continue;
    fichas.push({ caminho: f.caminho, iniciativa: comoNumero(f.iniciativa) ?? 0 });
    if (fichas.length === MAX_FICHAS) break;
  }
  const rodada = Number.isInteger(p?.rodada) && p.rodada >= 1 ? p.rodada : 1;
  const vez = fichas.some((f) => f.caminho === p?.vez) ? p.vez : null;
  return { fichas, campoOrdem: campo(p?.campoOrdem), campoVida: campo(p?.campoVida), vez, rodada };
}

/** Do maior pro menor; empate fica na ordem em que entrou. */
export function ordenar(fichas) {
  return fichas
    .map((f, i) => [f, i])
    .sort((a, b) => b[0].iniciativa - a[0].iniciativa || a[1] - b[1])
    .map(([f]) => f);
}

export function adicionar(p, caminho, iniciativa = 0) {
  if (!ehFicha(caminho) || p.fichas.length >= MAX_FICHAS || p.fichas.some((f) => f.caminho === caminho)) return p;
  return { ...p, fichas: [...p.fichas, { caminho, iniciativa: comoNumero(iniciativa) ?? 0 }] };
}

export function mudarIniciativa(p, caminho, n) {
  return { ...p, fichas: p.fichas.map((f) => (f.caminho === caminho ? { ...f, iniciativa: n } : f)) };
}

/**
 * Passa a vez pra seguinte na ordem (pulando as que `valida(caminho)` recusa, como ficha que
 * sumiu). Voltar ao topo soma uma rodada. Sem nenhuma válida, nada muda.
 */
export function proximo(p, valida = () => true) {
  const ordem = ordenar(p.fichas).filter((f) => valida(f.caminho));
  if (!ordem.length) return p;
  const i = ordem.findIndex((f) => f.caminho === p.vez);
  if (i === -1) return { ...p, vez: ordem[0].caminho };
  const j = (i + 1) % ordem.length;
  return { ...p, vez: ordem[j].caminho, rodada: j === 0 ? p.rodada + 1 : p.rodada };
}

/** Tira a ficha. Se era a da vez, a vez passa pra seguinte (sem somar rodada). */
export function tirar(p, caminho) {
  const fichas = p.fichas.filter((f) => f.caminho !== caminho);
  if (p.vez !== caminho) return { ...p, fichas };
  const ordem = ordenar(p.fichas);
  const i = ordem.findIndex((f) => f.caminho === caminho);
  const seguinte = ordem.slice(i + 1).concat(ordem.slice(0, i))[0];
  return { ...p, fichas, vez: seguinte?.caminho ?? null };
}

export function novoCombate(p) {
  return { ...p, vez: null, rodada: 1 };
}

/** Sugestão de campo: o nome (sem caixa) entre os números das fichas, se existir. */
export function sugerir(nomes, preferido) {
  return nomes.find((n) => n.toLowerCase() === preferido) ?? null;
}

/** Todos os .md da árvore da sidebar (página de pasta inclusa), pro "+". */
export function mdDaArvore(nos, out = []) {
  for (const no of nos ?? []) {
    if (no.tipo === "pasta") {
      if (no.pagina) out.push({ caminho: no.pagina, nome: no.nome });
      mdDaArvore(no.filhos, out);
    } else if (no.extensao === "md") out.push({ caminho: no.caminho, nome: no.nome });
  }
  return out;
}
