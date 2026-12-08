// Pastas numa lista só (sites e fila de imagens da live), sem React, pra dar pra testar com node --test.
//
// Cada item pode ter `pasta`; item só `{ pasta }` (sem conteúdo) = pasta criada, que existe mesmo vazia.
// Item sem `pasta` fica solto, fora das pastas.

/** Nomes das pastas, na ordem em que aparecem pela primeira vez. */
export const pastasDe = (itens) => [...new Set(itens.map((s) => s.pasta).filter(Boolean))];

/**
 * Renomeia a pasta `antiga`. Nome que já existe junta as duas; sem nome novo, desfaz a pasta e os itens
 * ficam soltos. `temConteudo(item)` diz o que é item de verdade (o resto com essa pasta é o marcador).
 */
export const trocarPasta = (itens, antiga, nova, temConteudo) =>
  itens
    .filter((s) => nova || temConteudo(s) || s.pasta !== antiga)
    .map((s) => (s.pasta === antiga ? { ...s, pasta: nova } : s));

/** Nome que o Rust aceita no pacote: 1 a 80 caracteres, sem `/`, `\` nem caractere de controle. */
export function nomePastaOk(nome) {
  if (typeof nome !== "string") return false;
  const letras = [...nome];
  return letras.length >= 1 && letras.length <= 80 && !letras.some((c) => c === "/" || c === "\\" || /\p{Cc}/u.test(c));
}
