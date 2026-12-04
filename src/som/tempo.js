// Tempos da mesa de som: segundos ↔ "1:23,5".

/** Até aqui (segundos) o som é "curto": vai inteiro pra memória e pode ter o modo natural. */
export const CURTO = 30;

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
