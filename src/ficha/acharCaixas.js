// Molde automático (ficha modular 2, fase E1): acha os retângulos claros cercados de linha escura
// numa imagem (os pixels RGBA de um canvas). Puro (node --test), sem DOM, sem worker, sem timer:
// roda uma vez, no clique. Nada aqui sabe de um RPG.

export const LIM_ACHAR = { pixels: 2_000_000, sugestoes: 300, cheio: 0.85, areaMax: 0.4, lado: 1, limiar: 160 };

const arred = (n) => Math.round(n * 100) / 100;

/**
 * `rgba` = Uint8ClampedArray (w × h × 4). → [{ x, y, l, a }] em % da folha, de cima pra baixo.
 * Passos: escuro/claro por limiar fixo → linhas escuras engrossadas 1 px (fecha falhas finas) →
 * cada região clara ligada vira o retângulo que a contém. Fica a região que enche ≥ 85% do próprio
 * retângulo, tem lado ≥ 1% e área ≤ 40% da folha e não encosta na borda (o fundo).
 */
export function acharCaixas(rgba, w, h) {
  const n = w * h;
  if (!(w > 0 && h > 0) || n > LIM_ACHAR.pixels || rgba.length < n * 4) throw new Error("imagem grande demais ou inválida");
  const escuro = new Uint8Array(n);
  const limiar = LIM_ACHAR.limiar * 1000;
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    // transparente conta como claro (papel)
    if (rgba[p + 3] >= 128 && rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114 < limiar) escuro[i] = 1;
  }
  // engrossa 1 px (4 vizinhos)
  const parede = new Uint8Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (escuro[i] || (x > 0 && escuro[i - 1]) || (x < w - 1 && escuro[i + 1]) || (y > 0 && escuro[i - w]) || (y < h - 1 && escuro[i + w])) parede[i] = 1;
    }
  }
  return regioes(parede, w, h, { aceitaBorda: false, cheio: LIM_ACHAR.cheio, lado: LIM_ACHAR.lado, areaMax: LIM_ACHAR.areaMax, folga: 1 }).slice(0, LIM_ACHAR.sugestoes);
}

/**
 * O miolo do achar: cada região ligada (4 vizinhos) de pixels com `parede[i] === 0` vira o retângulo
 * que a contém. Fica a que enche ≥ `cheio` do próprio retângulo, tem lado ≥ `lado`% e área ≤ `areaMax`
 * da imagem; com `aceitaBorda` falso, a que encosta na borda (o fundo) sai. `folga` = pixels devolvidos
 * em cada lado (1 no molde: o que o engrossar comeu). `parede` é usado como "visto" (muda).
 * → [{ x, y, l, a }] em %, de cima pra baixo.
 */
export function regioes(parede, w, h, { aceitaBorda, cheio, lado, areaMax, folga }) {
  const n = w * h;
  const fila = new Int32Array(n);
  const visto = parede; // 1 = parede ou já visitado
  const minL = (lado / 100) * w;
  const minA = (lado / 100) * h;
  const out = [];
  for (let s = 0; s < n; s++) {
    if (visto[s]) continue;
    let ini = 0;
    let fim = 0;
    fila[fim++] = s;
    visto[s] = 1;
    let x0 = w, x1 = -1, y0 = h, y1 = -1, conta = 0, borda = false;
    while (ini < fim) {
      const i = fila[ini++];
      const x = i % w;
      const y = (i - x) / w;
      conta++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) borda = true;
      if (x > 0 && !visto[i - 1]) (visto[i - 1] = 1), (fila[fim++] = i - 1);
      if (x < w - 1 && !visto[i + 1]) (visto[i + 1] = 1), (fila[fim++] = i + 1);
      if (y > 0 && !visto[i - w]) (visto[i - w] = 1), (fila[fim++] = i - w);
      if (y < h - 1 && !visto[i + w]) (visto[i + w] = 1), (fila[fim++] = i + w);
    }
    if (borda && !aceitaBorda) continue;
    const bx0 = x0 - folga, by0 = y0 - folga, bl = x1 - x0 + 1 + 2 * folga, ba = y1 - y0 + 1 + 2 * folga;
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (conta < cheio * area || bl < minL || ba < minA || bl * ba > areaMax * n) continue;
    out.push({ x: arred((bx0 / w) * 100), y: arred((by0 / h) * 100), l: arred((bl / w) * 100), a: arred((ba / h) * 100) });
  }
  out.sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

/** Tamanho do canvas pra caber em 2 Mpx (mesma proporção). */
export function escalaParaAchar(w, h) {
  const k = Math.min(1, Math.sqrt(LIM_ACHAR.pixels / (w * h)));
  return { w: Math.max(1, Math.floor(w * k)), h: Math.max(1, Math.floor(h * k)) };
}

const inter = (a, b) => Math.max(0, Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.a, b.y + b.a) - Math.max(a.y, b.y));

/** A sobreposição de `a` e `b` passa de 50% da menor? */
export const sobrepoe = (a, b) => inter(a, b) > 0.5 * Math.min(a.l * a.a, b.l * b.a);

/** Tira as sugestões que repetem uma caixa que já existe e corta no que ainda cabe (300 por folha). */
export function semRepetir(sugestoes, existentes, max = LIM_ACHAR.sugestoes) {
  const cabem = Math.max(0, max - existentes.length);
  return sugestoes.filter((s) => !existentes.some((c) => sobrepoe(s, c))).slice(0, cabem);
}
