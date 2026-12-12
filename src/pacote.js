// Textos da janela de Exportar/Importar (src/components/Pacote.jsx) para o card e o estado das
// fichas. Funções puras (testadas com node --test); quem decide o que entra é o Rust (pacote.rs).

export const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const NOMES = { descricao: "descrição", sistema: "sistema", mestre: "mestre", capa: "capa" };

/** "a, b e c" */
function juntar(lista) {
  if (lista.length <= 1) return lista.join("");
  return `${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}`;
}

/** O que o card do pacote faz aqui ({ entra, ja_tem, jogadores_novos } do Rust), numa linha. */
export function detalheCard(card) {
  if (!card) return "";
  const partes = card.entra.map((c) => NOMES[c] ?? c);
  if (card.jogadores_novos) partes.push(contar(card.jogadores_novos, "jogador novo", "jogadores novos"));
  const entra = partes.length ? `completa: ${juntar(partes)}` : "você já tem tudo";
  return card.ja_tem.length ? `${entra}; o que você já preencheu fica` : entra;
}

/** O card muda alguma coisa aqui. */
export const cardMuda = (card) => Boolean(card && (card.entra.length || card.jogadores_novos));

/** Quantos estados o pacote traz (fora os com problema). */
export const totalEstados = (e) => e.novos.length + e.iguais + e.ja_tem.length + e.sem_ficha.length;

/** O que o estado das fichas do pacote faz aqui, numa linha. */
export function detalheEstados(e) {
  const partes = [];
  if (e.novos.length) partes.push(contar(e.novos.length, "ficha nova", "fichas novas"));
  if (e.ja_tem.length) partes.push(`${contar(e.ja_tem.length, "já tem", "já têm")} e fica como está`);
  if (e.iguais) partes.push(contar(e.iguais, "igual", "iguais"));
  if (e.sem_ficha.length) partes.push(`${contar(e.sem_ficha.length, "ficha não está", "fichas não estão")} aqui`);
  return e.novos.length ? partes.join("; ") : ["você já tem tudo", ...partes].join("; ");
}

/** Linhas do "Entrou: ..." pro card e os estados. */
export function entrouNovo(e) {
  return [e.card && "o card", e.estados && contar(e.estados, "estado de ficha", "estados de fichas")].filter(Boolean);
}

/** Aviso depois de exportar. */
export function avisoExportado(r) {
  if (!r) return null;
  const fora = r.estados_fora
    ? ` ${contar(r.estados_fora, "estado de ficha não coube", "estados de fichas não couberam")} no arquivo.`
    : "";
  return `Exportado em “${r.nome}”.${fora}`;
}
