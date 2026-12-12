// Ações na busca (Ctrl+K): acha, pelo nome ou por palavras-chave, o que dá pra fazer com um botão.
// Puro (sem React nem Rust) pra testar no Node. Quem chama monta a lista: { id, nome, palavras, ... }.
import { distanciaAproximada, errosAceitos, normalizar } from "./texto.js";

const MAX_MISTURADAS = 5;

/** O termo começa com ">"? Então a busca é só de ações. */
export const soAcoes = (termo) => termo.trimStart().startsWith(">");

/**
 * Ações que batem com `termo`, da melhor pra pior. Cada palavra do termo precisa bater no nome
 * ou numa palavra-chave (sem acento, tolerando erro de digitação). Com ">", sem limite;
 * ">" sozinho devolve todas, na ordem da lista. Ação desabilitada aparece igual (quem mostra decide).
 * `max`: quantas no máximo sem ">" (a lateral usa 5; a mesa, mais).
 */
export function procurarAcoes(acoes, termo, max = MAX_MISTURADAS) {
  const comPrefixo = soAcoes(termo);
  const q = normalizar(comPrefixo ? termo.trimStart().slice(1) : termo);
  if (!q) return comPrefixo ? [...acoes] : [];

  const achadas = [];
  for (const acao of acoes) {
    const nome = normalizar(acao.nome);
    const chaves = normalizar((acao.palavras ?? []).join(" "));
    let nota;
    if (nome.startsWith(q)) nota = 0;
    else if (nome.includes(q)) nota = 1;
    else {
      // cada palavra do termo em algum lugar; vale a pior das notas
      nota = 0;
      for (const p of q.split(" ")) {
        let n;
        if (nome.includes(p)) n = 2;
        else if (chaves.includes(p)) n = 3;
        else {
          const aceitos = errosAceitos(p.length);
          if (aceitos > 0 && distanciaAproximada(p, `${nome} ${chaves}`) <= aceitos) n = 4;
        }
        if (n === undefined) {
          nota = undefined;
          break;
        }
        nota = Math.max(nota, n);
      }
    }
    if (nota !== undefined) achadas.push({ acao, nota });
  }
  achadas.sort((a, b) => a.nota - b.nota); // estável: empate fica na ordem da lista
  const lista = achadas.map((a) => a.acao);
  return comPrefixo ? lista : lista.slice(0, max);
}

/**
 * O que o Enter no campo de busca faz: nunca uma ação direto, a não ser com ">".
 * "acao" = faz a primeira ação habilitada; "arquivo" = abre o primeiro arquivo (como antes);
 * "focarAcao" = só leva o foco até a primeira ação (o próximo Enter faz).
 */
export function alvoDoEnter(termo, temArquivo) {
  if (soAcoes(termo)) return "acao";
  return temArquivo ? "arquivo" : "focarAcao";
}
