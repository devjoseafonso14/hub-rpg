// Testes do molde automático (src/ficha/acharCaixas.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIM_ACHAR, acharCaixas, escalaParaAchar, semRepetir, sobrepoe } from "./acharCaixas.js";

/** Imagem branca w×h com retângulos de borda preta (1 px) em [x, y, l, a] px. */
function imagem(w, h, rets, ruido = 0) {
  const px = new Uint8ClampedArray(w * h * 4).fill(255);
  const pintar = (x, y) => px.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
  for (const [x, y, l, a] of rets) {
    for (let i = x; i < x + l; i++) pintar(i, y), pintar(i, y + a - 1);
    for (let j = y; j < y + a; j++) pintar(x, j), pintar(x + l - 1, j);
  }
  let s = 7;
  for (let k = 0; k < ruido; k++) {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    pintar(s % w, Math.floor(s / w) % h);
  }
  return px;
}

test("acha uma grade 3×2 de caixas, de cima pra baixo", () => {
  const rets = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) rets.push([20 + j * 60, 20 + i * 40, 50, 30]);
  const r = acharCaixas(imagem(220, 120, rets), 220, 120);
  assert.equal(r.length, 6);
  assert.deepEqual(r[0], { x: 9.09, y: 16.67, l: 22.73, a: 25 });
  assert.ok(r.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.l <= 100 && c.y + c.a <= 100));
});

test("fundo liso, caixa encostada na borda e área grande demais não viram sugestão", () => {
  assert.deepEqual(acharCaixas(imagem(100, 100, []), 100, 100), []);
  assert.deepEqual(acharCaixas(imagem(100, 100, [[0, 0, 100, 100]]), 100, 100), []);
  assert.deepEqual(acharCaixas(imagem(100, 100, [[5, 5, 90, 90]]), 100, 100), []); // > 40% da folha
});

test("caixa dentro de caixa: fica a de dentro; a de fora (anel) não enche o retângulo", () => {
  const r = acharCaixas(imagem(200, 200, [[40, 40, 100, 100], [70, 70, 30, 30]]), 200, 200);
  assert.equal(r.length, 1);
  assert.equal(r[0].x, 35);
});

test("ruído e linha com falha de 1 px não quebram; limite de pixels e de sugestões", () => {
  const px = imagem(300, 200, [[20, 20, 60, 40]], 300);
  const i = (20 * 300 + 50) * 4; // falha de 1 px na borda de cima
  px.fill(255, i, i + 3);
  const r = acharCaixas(px, 300, 200);
  assert.ok(r.some((c) => Math.abs(c.x - 6.33) < 0.5 && Math.abs(c.y - 9.5) < 0.6));
  assert.throws(() => acharCaixas(new Uint8ClampedArray(4), 2000, 2000));
  assert.deepEqual(escalaParaAchar(6000, 8000), { w: 1224, h: 1632 });
  assert.ok(escalaParaAchar(6000, 8000).w * escalaParaAchar(6000, 8000).h <= LIM_ACHAR.pixels);
});

test("semRepetir: tira a que repete caixa existente e corta no que cabe", () => {
  const a = { x: 10, y: 10, l: 10, a: 10 };
  assert.ok(sobrepoe(a, { x: 12, y: 12, l: 10, a: 10 }));
  assert.ok(!sobrepoe(a, { x: 18, y: 10, l: 10, a: 10 }));
  const novas = [a, { x: 50, y: 50, l: 5, a: 5 }, { x: 70, y: 70, l: 5, a: 5 }];
  assert.deepEqual(semRepetir(novas, [{ ...a, campo: "pv" }]), novas.slice(1));
  assert.equal(semRepetir(novas, Array(299).fill({ x: 0, y: 0, l: 1, a: 1 })).length, 1);
});
