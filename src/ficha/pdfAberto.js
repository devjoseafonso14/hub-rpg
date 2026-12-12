// PDF inteiro no molde: um documento aberto por arquivo (não por página), com contagem de quem usa,
// uma fila que desenha uma página por vez e a regra de "perto da tela". Puro (node --test): quem
// abre de verdade (lê os bytes e chama o pdf.js) vem de fora. Sem timer. Nada aqui sabe de um RPG.

/**
 * `abrir(rpg, arquivo)` → Promise<{ doc, fechar() }>. `usar(rpg, arquivo, versao)` → { promessa,
 * soltar }: quem pede o mesmo arquivo na mesma versão divide a mesma abertura (inclusive enquanto
 * ela ainda está em andamento). Cada `soltar` vale uma vez só; quando o último solta, o documento
 * fecha. Falha ao abrir não fica guardada (o próximo pedido tenta de novo).
 */
export function criarAbridor(abrir) {
  const abertos = new Map();
  function usar(rpg, arquivo, versao) {
    const chave = JSON.stringify([rpg, arquivo, versao ?? 0]);
    let e = abertos.get(chave);
    if (!e) {
      e = { usos: 0, fechar: null };
      const desta = e;
      e.promessa = abrir(rpg, arquivo).then(
        (r) => {
          desta.fechar = r.fechar;
          return r.doc;
        },
        (erro) => {
          if (abertos.get(chave) === desta) abertos.delete(chave);
          throw erro;
        },
      );
      abertos.set(chave, e);
    }
    const desta = e;
    desta.usos++;
    let solto = false;
    return {
      promessa: desta.promessa,
      soltar() {
        if (solto) return;
        solto = true;
        desta.usos--;
        if (desta.usos > 0) return;
        if (abertos.get(chave) === desta) abertos.delete(chave);
        desta.promessa.then(
          () => desta.fechar?.(),
          () => {},
        );
      },
    };
  }
  return { usar, abertos: () => abertos.size };
}

/**
 * Fila de uma tarefa por vez. `vez(tarefa)` → { promessa, cancelar }: `tarefa(cancelado)` roda
 * quando as de antes acabam (dando certo ou não); cancelada antes da vez, nem roda (a promessa
 * falha com `CANCELADO`). `cancelado()` diz se pediram pra parar no meio.
 */
export const CANCELADO = "cancelado";
export function criarFila() {
  let fim = Promise.resolve();
  return {
    vez(tarefa) {
      let cancelado = false;
      const promessa = fim.then(() => {
        if (cancelado) throw new Error(CANCELADO);
        return tarefa(() => cancelado);
      });
      fim = promessa.catch(() => {});
      return {
        promessa,
        cancelar() {
          cancelado = true;
        },
      };
    },
  };
}

/**
 * Perto da tela, com folga pra não desenhar e soltar sem parar: entra quando cruza a margem de
 * perto, só sai quando passa da margem de longe; entre as duas, fica como estava.
 */
export function pertoDaTela(atual, dentroDoPerto, dentroDoLonge) {
  if (dentroDoPerto) return true;
  if (!dentroDoLonge) return false;
  return atual;
}
