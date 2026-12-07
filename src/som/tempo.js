// Tempos da mesa de som: segundos ↔ "1:23,5".

/** Até aqui (segundos) o som é "curto": vai inteiro pra memória e pode ter o modo natural. */
export const CURTO = 30;
export const ehCurto = (som) => som.duracao != null && som.duracao <= CURTO;

/** Segundos em que uma música se mistura com a próxima, se a pessoa não mudar. */
export const MISTURA = 4;

/** Música que vem depois desta na lista (depois da última, volta pra primeira). Efeito curto não conta. */
export function proximaMusica(sons, id) {
  const musicas = sons.filter((s) => !ehCurto(s));
  return musicas[(musicas.findIndex((s) => s.id === id) + 1) % musicas.length];
}

/**
 * Próxima música pra passar: como `proximaMusica`, mas pula as que já estão tocando (`tocando.has(id)`).
 * Ela mesma é a última opção da volta (passa pra ela mesma). Sem música: undefined.
 */
export function proximaLivre(sons, id, tocando) {
  const musicas = sons.filter((s) => !ehCurto(s));
  const i = musicas.findIndex((s) => s.id === id);
  for (let passo = 1; passo < musicas.length; passo++) {
    const s = musicas[(i + passo) % musicas.length];
    if (s.id !== id && !tocando.has(s.id)) return s;
  }
  return musicas.find((s) => s.id === id) ?? musicas[0];
}

/** Dá pra passar esta música agora pra `proxima` (outra música da lista). */
export const podePassarAgora = (som, proxima) => !ehCurto(som) && !!proxima && proxima.id !== som.id;

/**
 * Segundos da mistura com a próxima: a escolhida (ou MISTURA), no máximo 1/4 da música e o que resta
 * dela. O que não for número (arquivo ainda abrindo) não limita. Nunca menos que 0,05 s, pra não estalar.
 */
export function misturaDe(som, duracao, resta) {
  const tetos = [duracao / 4, resta].filter(Number.isFinite);
  return Math.max(0.05, Math.min(som.mistura ?? MISTURA, ...tetos));
}

export function formatarTempo(segundos) {
  if (segundos == null) return "";
  const decimos = Math.round(segundos * 10);
  const s = Math.floor(decimos / 10);
  const texto = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return decimos % 10 ? `${texto},${decimos % 10}` : texto;
}

/** "1:23,5", "83" → segundos. Vazio → null. Texto que não é tempo → undefined. */
export function lerTempo(texto) {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  if (!/^(\d+:)?\d+(\.\d+)?$/.test(t)) return undefined;
  const [min, seg] = t.includes(":") ? t.split(":") : [0, t];
  return Number(min) * 60 + Number(seg);
}
