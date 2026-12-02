// Comparar texto do jeito que gente procura: sem acento, sem maiúscula, espaços juntos.

const ACENTOS = /[̀-ͯ]/g;

/**
 * Texto normalizado + mapa (posição no normalizado → posição no original),
 * pra achar no normalizado e destacar no original.
 */
export function normalizarComMapa(texto) {
  let norm = "";
  const mapa = [];
  let espaco = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === " " || c === "\n" || c === "\t" || c === "\r" || c === " ") {
      if (!espaco && norm.length) {
        norm += " ";
        mapa.push(i);
      }
      espaco = true;
      continue;
    }
    espaco = false;
    const n = c.normalize("NFD").replace(ACENTOS, "").toLowerCase();
    for (let k = 0; k < n.length; k++) {
      norm += n[k];
      mapa.push(i);
    }
  }
  return { norm, mapa };
}

export function normalizar(texto) {
  return texto.normalize("NFD").replace(ACENTOS, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Todas as posições de `agulha` em `palheiro` (os dois já normalizados). */
export function posicoes(palheiro, agulha, limite = Infinity) {
  const out = [];
  if (!agulha) return out;
  let i = palheiro.indexOf(agulha);
  while (i !== -1 && out.length < limite) {
    out.push(i);
    i = palheiro.indexOf(agulha, i + agulha.length);
  }
  return out;
}

/**
 * Menor número de letras erradas pra `padrao` aparecer em algum trecho de `texto`
 * (busca aproximada: "goblim" acha "goblin" com 1).
 */
export function distanciaAproximada(padrao, texto) {
  const m = padrao.length;
  let anterior = Array.from({ length: m + 1 }, (_, i) => i);
  let melhor = m;
  for (const c of texto) {
    const atual = [0];
    for (let i = 1; i <= m; i++) {
      atual[i] = Math.min(anterior[i] + 1, atual[i - 1] + 1, anterior[i - 1] + (padrao[i - 1] === c ? 0 : 1));
    }
    if (atual[m] < melhor) melhor = atual[m];
    anterior = atual;
  }
  return melhor;
}

/** Quantos erros a busca por nome tolera, pelo tamanho do que foi digitado. */
export function errosAceitos(tamanho) {
  return tamanho <= 3 ? 0 : tamanho <= 6 ? 1 : 2;
}
