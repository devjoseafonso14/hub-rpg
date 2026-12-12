// Espaços das câmeras numa arte de tela pronta (portraits 2, fase 3). Puro (node --test), sem DOM,
// sem timer: roda só no clique "Achar os espaços". Usa o miolo do molde automático (`regioes`) com
// limites próprios (o resultado do molde não muda).
import { regioes } from "../ficha/acharCaixas.js";
import { diferencaMax, pertoDaCor, rgbDe } from "./chroma.js";

/** Limites do achar espaços: um espaço de câmera pode ser grande (até 90% da tela). */
export const LIM_VAGAS = { pixels: 2_000_000, cheio: 0.85, lado: 1, areaMax: 0.9 };

/**
 * `rgba` = pixels (w × h × 4). Com `vagaCor`: espaço = pixel cheio perto dessa cor, e o que encosta na
 * borda da imagem vale (câmera "sangrando" na borda). Sem `vagaCor`: espaço = pixel transparente, e o
 * que encosta na borda é o fundo (sai). → [{ x, y, l, a }] em % da tela, de cima pra baixo.
 */
export function acharVagas(rgba, w, h, { vagaCor, tolerancia = 12 } = {}) {
  const n = w * h;
  if (!(w > 0 && h > 0) || n > LIM_VAGAS.pixels || rgba.length < n * 4) throw new Error("imagem grande demais ou inválida");
  const cor = rgbDe(vagaCor);
  const max = diferencaMax(tolerancia);
  const parede = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const livre = cor ? rgba[p + 3] >= 128 && pertoDaCor(rgba, p, cor, max) : rgba[p + 3] < 128;
    if (!livre) parede[i] = 1;
  }
  return regioes(parede, w, h, { aceitaBorda: Boolean(cor), cheio: LIM_VAGAS.cheio, lado: LIM_VAGAS.lado, areaMax: LIM_VAGAS.areaMax, folga: 0 });
}
