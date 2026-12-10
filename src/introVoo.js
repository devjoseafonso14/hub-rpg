// Conta do "voo" da introdução: quanto mover e escalar um retângulo pra cair em cima de outro
// (centro no centro, mesma largura). Puro, sem DOM, pra testar no node.

/** { x, y, escala } pra `translate(x, y) scale(escala)` com origem no centro. Sem medida válida: parado. */
export function voo(origem, destino) {
  const ok = (r) => r && r.width > 0 && r.height > 0 && [r.left, r.top].every(Number.isFinite);
  if (!ok(origem) || !ok(destino)) return { x: 0, y: 0, escala: 1 };
  return {
    x: destino.left + destino.width / 2 - (origem.left + origem.width / 2),
    y: destino.top + destino.height / 2 - (origem.top + origem.height / 2),
    escala: destino.width / origem.width,
  };
}
