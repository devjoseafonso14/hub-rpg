// Testes do voo da introdução (src/introVoo.js), node --test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { voo } from "./introVoo.js";

const r = (left, top, width, height) => ({ left, top, width, height });

test("mesmo lugar e tamanho: parado", () => {
  assert.deepEqual(voo(r(10, 20, 100, 50), r(10, 20, 100, 50)), { x: 0, y: 0, escala: 1 });
});

test("destino com metade do tamanho: escala 0.5, centro no centro", () => {
  assert.deepEqual(voo(r(400, 300, 200, 100), r(20, 10, 100, 50)), { x: -430, y: -315, escala: 0.5 });
});

test("medida inválida (sem destino, largura 0, NaN): parado, sem NaN", () => {
  const parado = { x: 0, y: 0, escala: 1 };
  assert.deepEqual(voo(r(0, 0, 100, 50), null), parado);
  assert.deepEqual(voo(r(0, 0, 100, 50), r(5, 5, 0, 0)), parado);
  assert.deepEqual(voo(r(0, 0, 0, 50), r(5, 5, 10, 10)), parado);
  assert.deepEqual(voo(r(NaN, 0, 100, 50), r(5, 5, 10, 10)), parado);
});
