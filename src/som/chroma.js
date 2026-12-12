// Cores que somem na arte da tela (portraits 2, fase 3). Puro (node --test), sem DOM, sem timer:
// roda uma vez quando a arte, as cores ou a tolerância mudam.

/** `#rrggbb` → [r, g, b] (ou null). */
export function rgbDe(cor) {
  if (typeof cor !== "string" || !/^#[0-9a-f]{6}$/i.test(cor)) return null;
  return [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
}

/** [r, g, b] → `#rrggbb`. */
export const hexDe = (r, g, b) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

/** Tolerância em % (0..60) → maior diferença aceita por canal (0..153). */
export const diferencaMax = (tolerancia) => Math.round(Math.min(60, Math.max(0, Number(tolerancia) || 0)) * 2.55);

/** O pixel `p` de `rgba` está perto da cor (maior diferença por canal ≤ `max`)? */
export const pertoDaCor = (rgba, p, [r, g, b], max) =>
  Math.abs(rgba[p] - r) <= max && Math.abs(rgba[p + 1] - g) <= max && Math.abs(rgba[p + 2] - b) <= max;

/**
 * Zera o alfa (some) dos pixels perto de alguma das `cores` (`#rrggbb`). Muda `rgba` (Uint8ClampedArray)
 * e devolve quantos sumiram.
 */
export function apagarCores(rgba, cores, tolerancia) {
  const lista = cores.map(rgbDe).filter(Boolean);
  if (!lista.length) return 0;
  const max = diferencaMax(tolerancia);
  let quantos = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    if (rgba[p + 3] && lista.some((c) => pertoDaCor(rgba, p, c, max))) {
      rgba[p + 3] = 0;
      quantos++;
    }
  }
  return quantos;
}
