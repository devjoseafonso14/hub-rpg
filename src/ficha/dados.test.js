// Testes de rolar dados (src/ficha/dados.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcular, lerCampos } from "./campos.js";
import { criarSorteio, linhaDaRolagem, noHistorico, rolar } from "./dados.js";
import { definirBonus, vazio } from "./estado.js";

/** Sorteio com uma sequência fixa de números de 32 bits. */
const sequencia = (...xs) => {
  let i = 0;
  return criarSorteio((buf) => {
    buf[0] = xs[i++ % xs.length];
    return buf;
  });
};

test("sem viés: número acima do maior múltiplo é descartado e sorteia de novo", () => {
  // 2^32 mod 6 = 4: o limite é 2^32 − 4; 2^32 − 1 está fora e é descartado
  const s = sequencia(2 ** 32 - 1, 2 ** 32 - 3, 7);
  assert.equal(s(6), 2); // 7 % 6 + 1
  const t = sequencia(0, 5, 6);
  assert.deepEqual([t(6), t(6), t(6)], [1, 6, 1]);
});

test("o sorteio do sistema dá cada face com a mesma chance (folga larga)", () => {
  const s = criarSorteio();
  const conta = new Array(7).fill(0);
  for (let i = 0; i < 60000; i++) conta[s(6)]++;
  assert.equal(conta[0], 0);
  for (let f = 1; f <= 6; f++) assert.ok(conta[f] > 9000 && conta[f] < 11100, `face ${f}: ${conta[f]}`);
});

test("rolar usa os valores em jogo (conta e bônus)", () => {
  const c = lerCampos({ atributos: { força: 6 }, arma: { dano: "2d6+força", rolar: "dano" } });
  const e = definirBonus(vazio(), "atributos.força", 2);
  const partes = calcular(c, e).get("arma.dano").partes;
  const r = rolar(partes, () => 3);
  assert.equal(r.expressao, "2d6+8");
  assert.deepEqual(r.dados, [{ sinal: 1, n: 2, m: 6, faces: [3, 3] }]);
  assert.equal(r.total, 14);
  const neg = rolar(calcular(lerCampos({ d: "1d4-1d4-2" }), null).get("d").partes, () => 2);
  assert.equal(neg.total, -2);
});

test("histórico: 10 no máximo, texto limitado", () => {
  let h = [];
  for (let i = 0; i < 15; i++) h = noHistorico(h, linhaDaRolagem(`r${i}`, { expressao: "1d6", dados: [{ sinal: 1, faces: [i] }], total: i }));
  assert.equal(h.length, 10);
  assert.equal(h[0].titulo, "r14");
  const longa = linhaDaRolagem("x".repeat(500), { expressao: "1d6", dados: [{ sinal: -1, faces: [1, 2] }], total: 1.5 });
  assert.equal(longa.titulo.length, 80);
  assert.equal(longa.detalhe, "−[1, 2]");
  assert.equal(longa.total, "1,5");
});

test("fase D: crítico e falha crítica só com todos os dados no máximo ou no 1", async () => {
  const { marcaDaRolagem } = await import("./dados.js");
  const r = (...grupos) => ({ dados: grupos.map(([m, ...faces]) => ({ sinal: 1, n: faces.length, m, faces })), total: 0 });
  assert.equal(marcaDaRolagem(r([20, 20])), "critico");
  assert.equal(marcaDaRolagem(r([20, 1])), "falha");
  assert.equal(marcaDaRolagem(r([6, 6, 6])), "critico");
  assert.equal(marcaDaRolagem(r([6, 6, 5])), null);
  assert.equal(marcaDaRolagem(r([6, 1, 1])), "falha");
  assert.equal(marcaDaRolagem(r([20, 20], [6, 6, 5])), null);
  assert.equal(marcaDaRolagem(r([20, 20], [6, 6, 6])), "critico");
  assert.equal(marcaDaRolagem(r([1, 1])), null); // 1d1 nunca marca
  assert.equal(marcaDaRolagem({ dados: [], total: 3 }), null); // só número
  assert.equal(linhaDaRolagem("x", r([20, 20])).marca, "critico");
});
