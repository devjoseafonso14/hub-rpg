// Testes da arte da tela: cores que somem e achar os espaços (node --test).
import assert from "node:assert/strict";
import { test } from "node:test";
import { apagarCores, diferencaMax, hexDe, rgbDe } from "./chroma.js";
import { acharVagas } from "./vagas.js";

const VERDE = [0, 200, 0];
const ROSA = [255, 0, 170];

/** Imagem w×h verde com retângulos rosa [x, y, l, a] (px). `suave` = borda de 1 px com cor misturada. */
function arte(w, h, rets, { fundo = VERDE, alfaFundo = 255, suave = false, cantos = 0 } = {}) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set([...fundo, alfaFundo], i * 4);
  for (const [x, y, l, a] of rets) {
    for (let j = y; j < y + a; j++)
      for (let i = x; i < x + l; i++) {
        const dx = Math.min(i - x, x + l - 1 - i);
        const dy = Math.min(j - y, y + a - 1 - j);
        if (cantos && dx < cantos && dy < cantos && (cantos - dx) ** 2 + (cantos - dy) ** 2 > cantos ** 2) continue;
        const beira = suave && (dx === 0 || dy === 0);
        px.set(beira ? [(ROSA[0] + fundo[0]) / 2, (ROSA[1] + fundo[1]) / 2, (ROSA[2] + fundo[2]) / 2, 255] : [...ROSA, 255], (j * w + i) * 4);
      }
  }
  return px;
}

test("cores: hex, tolerância e apagar", () => {
  assert.deepEqual(rgbDe("#FF00aa"), [255, 0, 170]);
  assert.equal(rgbDe("#fff"), null);
  assert.equal(hexDe(255, 0, 170), "#ff00aa");
  assert.equal(diferencaMax(12), 31);
  assert.equal(diferencaMax(99), 153);
  const px = new Uint8ClampedArray([0, 200, 0, 255, 20, 210, 10, 255, 200, 200, 200, 255, 0, 200, 0, 0]);
  assert.equal(apagarCores(px, ["#00c800"], 12), 2); // exata e perto somem; longe fica; já transparente não conta
  assert.deepEqual([px[3], px[7], px[11]], [0, 0, 255]);
  assert.equal(apagarCores(px, ["#zzzzzz"], 12), 0);
  const zero = new Uint8ClampedArray([20, 210, 10, 255]);
  assert.equal(apagarCores(zero, ["#00c800"], 0), 0);
});

test("vagas: 7 retângulos rosa no verde, um na borda, um de canto arredondado, bordas suaves", () => {
  const rets = [[0, 10, 40, 30], [50, 10, 40, 30], [100, 10, 40, 30], [150, 10, 50, 30], [10, 60, 60, 40], [80, 60, 40, 40], [130, 60, 50, 40]];
  const w = 200, h = 110;
  const px = arte(w, h, rets, { suave: true, cantos: 4 });
  const v = acharVagas(px, w, h, { vagaCor: "#ff00aa", tolerancia: 12 });
  assert.equal(v.length, 7);
  // o primeiro encosta na borda esquerda e o quarto na direita: valem com a cor das vagas
  assert.equal(v[0].x, 0.5); // a beira suave (1 px) fica de fora
  assert.ok(v.every((c) => c.x >= 0 && c.x + c.l <= 100 && c.y + c.a <= 100));
  // com tolerância alta a beira suave entra
  assert.equal(acharVagas(px, w, h, { vagaCor: "#ff00aa", tolerancia: 60 })[0].x, 0);
});

test("vagas: buracos transparentes (PNG) e o fundo transparente na borda sai", () => {
  const w = 100, h = 60;
  // fundo opaco escuro, dois buracos transparentes
  const px = arte(w, h, [], { fundo: [10, 10, 10] });
  for (const [x, y, l, a] of [[10, 10, 30, 20], [60, 10, 30, 40]]) for (let j = y; j < y + a; j++) for (let i = x; i < x + l; i++) px[(j * w + i) * 4 + 3] = 0;
  assert.deepEqual(acharVagas(px, w, h), [{ x: 10, y: 16.67, l: 30, a: 33.33 }, { x: 60, y: 16.67, l: 30, a: 66.67 }]);
  // tudo transparente: é o fundo (encosta na borda), nenhum espaço
  assert.deepEqual(acharVagas(arte(w, h, [], { alfaFundo: 0 }), w, h), []);
  // um espaço grande (metade da tela) vale aqui (no molde, 40% é o máximo)
  assert.equal(acharVagas(arte(w, h, [[5, 5, 60, 50]]), w, h, { vagaCor: "#ff00aa" }).length, 1);
  assert.throws(() => acharVagas(new Uint8ClampedArray(4), 2000, 2000));
});
