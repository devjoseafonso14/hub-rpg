// Testes dos números do cabeçalho (src/ficha/numeros.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { comoNumero, LIMITES, numerosDoCabecalho } from "./numeros.js";

test("valores aceitos e recusados", () => {
  const casos = [
    [30, 30], [1.5, 1.5], [-2, -2], ["30", 30], ["  30 ", 30], ["+5", 5], ["-0", 0], [-0, 0], ["1.5", 1.5],
    ["1,5", null], ["1e3", null], ["0x1F", null], [".inf", null], ["NaN", null], ["Infinity", null], ["2d6+3", null],
    ["", null], [" ", null], ["-", null], ["abc", null], [true, null], [null, null], [[], null], [{}, null],
    [1e308, null], [Infinity, null], [NaN, null], [1e9, 1e9], ["1000000001", null],
  ];
  for (const [v, esperado] of casos) assert.equal(comoNumero(v), esperado, JSON.stringify(v));
  assert.ok(Object.is(comoNumero("-0"), 0));
});

test("só os números, na ordem do cabeçalho, sem ordem do HUB", () => {
  const cab = { titulo: "Lyra", pv: 30, ordem: 1, pm: "12", dano: "2d6", PV: 5, "": 3, " ": 4, "força bruta": 2, oculto: false, lista: [1] };
  assert.deepEqual(numerosDoCabecalho(cab), {
    lista: [{ nome: "pv", valor: 30 }, { nome: "pm", valor: 12 }, { nome: "PV", valor: 5 }, { nome: "força bruta", valor: 2 }],
    cortados: false,
  });
  assert.deepEqual(numerosDoCabecalho({ ["n".repeat(61)]: 1, ["é".repeat(60)]: 2 }).lista, [{ nome: "é".repeat(60), valor: 2 }]);
});

test("cabeçalho vazio, ausente ou estranho", () => {
  for (const c of [undefined, null, {}, [], "x"]) assert.deepEqual(numerosDoCabecalho(c), { lista: [], cortados: false });
});

test("mais de 50 números: mostra os primeiros e avisa", () => {
  const cab = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`n${i}`, i]));
  const r = numerosDoCabecalho(cab);
  assert.equal(r.lista.length, LIMITES.numeros);
  assert.equal(r.lista[0].nome, "n0");
  assert.equal(r.cortados, true);
});

test("ordem como escrita no .md (o mapa chega em ordem alfabética)", () => {
  const cab = { defesa: 15, iniciativa: 3, pm: 12, pv: 30, titulo: "x" };
  const nomes = (o) => numerosDoCabecalho(cab, o).lista.map((n) => n.nome);
  assert.deepEqual(nomes(["titulo", "pv", "pm", "defesa", "iniciativa"]), ["pv", "pm", "defesa", "iniciativa"]);
  assert.deepEqual(nomes(["pv"]), ["pv", "defesa", "iniciativa", "pm"]); // fora da ordem: no fim, como veio
  assert.deepEqual(nomes(undefined), ["defesa", "iniciativa", "pm", "pv"]);
  assert.deepEqual(nomes("x"), ["defesa", "iniciativa", "pm", "pv"]);
});
