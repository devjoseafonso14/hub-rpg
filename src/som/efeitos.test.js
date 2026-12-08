// Testes das contas dos efeitos na hora (node --test, sem navegador).
import assert from "node:assert/strict";
import { test } from "node:test";
import { espelhar, inverterAmostras, posicaoReal, preencherImpulso } from "./efeitos.js";

test("espelhar: trecho inteiro, com início e fim, nas pontas e ida e volta", () => {
  assert.deepEqual(espelhar({ inicio: 0, fim: 10 }, 10), { inicio: 0, fim: 10 });
  assert.deepEqual(espelhar({ inicio: 2, fim: 7 }, 10), { inicio: 3, fim: 8 });
  assert.deepEqual(espelhar({ inicio: 0, fim: 4 }, 10), { inicio: 6, fim: 10 });
  assert.deepEqual(espelhar({ inicio: 9.5, fim: 10 }, 10), { inicio: 0, fim: 0.5 });
  const t = { inicio: 1.25, fim: 8.5 };
  assert.deepEqual(espelhar(espelhar(t, 12), 12), t);
});

test("posicaoReal: espelha a posição e volta ao mesmo ponto", () => {
  assert.equal(posicaoReal(0, 20), 20);
  assert.equal(posicaoReal(5, 20), 15);
  for (const p of [0, 0.5, 3.75, 19.9, 20]) assert.equal(posicaoReal(posicaoReal(p, 20), 20), p);
});

test("posicaoReal dentro do trecho espelhado continua dentro do trecho", () => {
  const real = { inicio: 2, fim: 7 };
  const f = espelhar(real, 10);
  for (const p of [2, 4.5, 6.99]) {
    const b = posicaoReal(p, 10);
    assert.ok(b > f.inicio && b <= f.fim, `${p} → ${b}`);
  }
});

test("inverterAmostras: de trás pra frente, sem mexer no original", () => {
  const dados = Float32Array.from([1, 2, 3, 4]);
  assert.deepEqual([...inverterAmostras(dados)], [4, 3, 2, 1]);
  assert.deepEqual([...dados], [1, 2, 3, 4]);
  assert.deepEqual([...inverterAmostras(inverterAmostras(dados))], [1, 2, 3, 4]);
});

test("preencherImpulso: tamanho certo, começa forte, termina perto de zero, sem NaN", () => {
  const taxa = 8000;
  const segundos = 2.5;
  const canais = [new Float32Array(taxa * segundos), new Float32Array(taxa * segundos)];
  preencherImpulso(canais, taxa, segundos);
  for (const canal of canais) {
    assert.equal(canal.length, 20000);
    assert.ok(canal.every((x) => Number.isFinite(x) && Math.abs(x) <= 1));
    const pico = (de, ate) => Math.max(...canal.slice(de, ate).map(Math.abs));
    assert.ok(pico(0, 400) > 0.5, "começo forte");
    assert.ok(pico(canal.length - 400, canal.length) < 0.01, "fim perto de zero");
  }
  assert.notDeepEqual(canais[0], canais[1]); // estéreo: um ruído em cada lado
});
