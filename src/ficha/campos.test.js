// Testes da ficha modular (src/ficha/campos.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcular, lerCampos, lerExpressao, numerosDaFicha, rotuloDoCaminho, temCamposDeJogo } from "./campos.js";
import { definirBonus, mexer, vazio } from "./estado.js";
import { LIMITES, numerosDoCabecalho } from "./numeros.js";

const tipo = (campos, c) => campos.porCaminho.get(c)?.tipo;

test("cada tipo pelo jeito do valor", () => {
  const c = lerCampos({
    nome: "Lia",
    lv: 1,
    uv: "1%",
    peso: "12 kg",
    pv: "9/16",
    ps: "8/10+noção",
    ca: "3+agilidade",
    noção: 3,
    agilidade: 2,
    dano: "1d4+agilidade",
    d20: "d20",
    mochila: ["Faca | 1", 2, null, { x: 1 }],
    vazia: [],
    vivo: true,
    nada: null,
  });
  const esperado = {
    nome: "texto", lv: "numero", uv: "numero", peso: "numero", pv: "recurso", ps: "recurso", ca: "formula",
    dano: "dados", d20: "dados", mochila: "lista", vazia: "lista", vivo: "texto", nada: "texto",
  };
  for (const [k, t] of Object.entries(esperado)) assert.equal(tipo(c, k), t, k);
  assert.equal(c.porCaminho.get("uv").unidade, "%");
  assert.deepEqual(c.porCaminho.get("mochila").itens, ["Faca | 1", "2", "", "…"]);
  const r = calcular(c, null);
  assert.equal(r.get("ca").valor, 5);
  assert.equal(r.get("ps").max, 13);
  assert.equal(r.get("dano").texto, "1d4+2");
  assert.equal(r.get("d20").texto, "1d20");
  assert.equal(r.get("vivo").texto, "true");
});

test("o que não é conta fica texto, sem aviso", () => {
  const c = lerCampos({ a: "Pistola", b: "Arco-íris", c: "Usa RES inteira", d: "1e3", e: "0x1F", f: "10/12/2024", g: "2024-01-05", h: "9/-1", i: "x".repeat(300) });
  for (const k of "abcdefghi") {
    assert.equal(tipo(c, k), "texto", k);
    assert.equal(c.porCaminho.get(k).aviso, undefined, k);
  }
  assert.equal(tipo(lerCampos({ a: "2d6+3" }), "a"), "dados");
  assert.equal(tipo(lerCampos({ a: "101d6" }), "a"), "texto");
  assert.equal(tipo(lerCampos({ a: "1d1001" }), "a"), "texto");
  assert.equal(tipo(lerCampos({ a: "0/0" }), "a"), "recurso");
  assert.equal(lerExpressao("1+"), null);
  assert.deepEqual(lerExpressao("-2+x"), [{ sinal: -1, numero: 2 }, { sinal: 1, nome: "x" }]);
});

test("grupos: até 3 níveis, o 4º vira texto; grupo vazio fica sem campos", () => {
  const c = lerCampos({ a: { b: { c: { d: { e: 1 } } } }, vazio: {} });
  assert.equal(tipo(c, "a"), "grupo");
  assert.equal(tipo(c, "a.b"), "grupo");
  assert.equal(tipo(c, "a.b.c"), "grupo");
  assert.equal(tipo(c, "a.b.c.d"), "texto");
  assert.deepEqual(c.porCaminho.get("vazio").filhos, []);
  assert.equal(rotuloDoCaminho(c, "a.b.c"), "a › b › c");
});

test("nomes: sem acento e maiúscula; irmão antes do nome único; caminho inteiro", () => {
  const c = lerCampos({
    atributos: { Força: 6, agilidade: 2 },
    arma: { força: 1, dano: "1d4+forca" },
    ca: "3+AGILIDADE",
    total: "atributos.força+1",
  });
  const r = calcular(c, null);
  assert.equal(r.get("arma.dano").texto, "1d4+1"); // o irmão "força" da arma
  assert.equal(r.get("ca").valor, 5);
  assert.equal(r.get("total").valor, 7);
});

test("nome errado, repetido sem dono e ciclos viram texto com aviso", () => {
  const c = lerCampos({
    a: "10+resistencia",
    g: { Força: 1, forca: 2, x: "força+1" },
    h: { força: 1 },
    i: { força: 2 },
    y: "força+1",
    p: "p+1",
    q: "r+1",
    r: "q+1",
    s1: "s2+1",
    s2: "s3+1",
    s3: "s1+1",
    usa: "q+1",
    dado: "1d6+p",
    pv: "5/10+p",
  });
  for (const k of ["a", "g.x", "y", "p", "q", "r", "s1", "s2", "s3", "usa", "dado", "pv"]) {
    assert.equal(tipo(c, k), "texto", k);
    assert.ok(c.porCaminho.get(k).aviso, k);
  }
  assert.match(c.porCaminho.get("a").aviso, /não achei/);
  assert.match(c.porCaminho.get("g.x").aviso, /mais de um/);
  assert.match(c.porCaminho.get("p").aviso, /volta/);
  assert.equal(c.porCaminho.get("a").texto, "10+resistencia");
});

test("conta não usa texto, lista nem atual/máximo", () => {
  const c = lerCampos({ pv: "9/16", nome: "x", a: "pv+1" });
  assert.equal(tipo(c, "a"), "texto");
});

test("bônus e valores em jogo entram nas contas, no dado e no máximo", () => {
  const c = lerCampos({ atributos: { força: 6 }, pv: "9/10+força", dano: "1d4+força", ca: "3+força" });
  let e = definirBonus(vazio(), "atributos.força", 2);
  e = mexer(e, "pv", 9, -2);
  e = definirBonus(e, "ca", 1);
  const r = calcular(c, e);
  assert.equal(r.get("atributos.força").valor, 8);
  assert.equal(r.get("atributos.força").atual, 6);
  assert.equal(r.get("dano").texto, "1d4+8");
  assert.equal(r.get("ca").valor, 12);
  assert.equal(r.get("ca").ficha, 9);
  assert.equal(r.get("pv").atual, 7);
  assert.equal(r.get("pv").max, 18);
  assert.equal(r.get("pv").maxFicha, 16);
  // bônus no recurso soma no máximo
  assert.equal(calcular(c, definirBonus(e, "pv", 2)).get("pv").max, 20);
  // sinal negativo no dado
  assert.equal(calcular(lerCampos({ m: -2, d: "2d6+m" }), null).get("d").texto, "2d6-2");
});

test("ordem: caminhos do Rust, senão a ordem do 1º nível, senão alfabética", () => {
  const cab = { b: 1, a: { y: 1, x: 2 }, c: 3 };
  const c = lerCampos(cab, ["c", "a", "a.x", "a.y", "b"]);
  assert.deepEqual(c.lista.map((n) => n.caminho), ["c", "a.x", "a.y", "b"]);
  assert.deepEqual(lerCampos(cab, [], ["c", "b"]).lista.map((n) => n.caminho), ["c", "b", "a.y", "a.x"]);
});

test("chaves do HUB: ordem no 1º nível, rolar dentro de grupo (só se for um dado do grupo)", () => {
  const c = lerCampos({
    ordem: 2,
    rolar: 5,
    arma: { acerto: "1d20+2", dano: "1d6", rolar: "Acerto" },
    outra: { dano: "1d6", rolar: "nada" },
    terceira: { pv: 3, rolar: "pv" },
    g: { ordem: 1 },
  });
  assert.equal(c.porCaminho.has("ordem"), false);
  assert.equal(tipo(c, "rolar"), "numero");
  assert.equal(c.porCaminho.has("arma.rolar"), false);
  assert.equal(c.porCaminho.get("arma").rolar, "arma.acerto");
  assert.equal(c.porCaminho.get("outra").rolar, undefined);
  assert.equal(c.porCaminho.get("terceira").rolar, undefined);
  assert.equal(tipo(c, "g.ordem"), "numero");
});

test("chave com ponto que colide com grupo: a segunda sai com aviso; __proto__ é só um nome", () => {
  const c = lerCampos(JSON.parse('{"a": {"b": 1}, "a.b": 2, "__proto__": 4, "P.V.": 10}'));
  assert.equal(c.porCaminho.get("a.b").valor, 1);
  assert.equal(c.avisos.length, 1);
  assert.equal(c.porCaminho.get("__proto__").valor, 4);
  assert.equal(c.porCaminho.get("P.V.").valor, 10);
});

test("limite de campos e de nome", () => {
  const cab = {};
  for (let i = 0; i < 250; i++) cab[`n${i}`] = i;
  cab["x".repeat(61)] = 1;
  const c = lerCampos(cab);
  assert.equal(c.porCaminho.size, LIMITES.campos);
  assert.equal(c.cortados, true);
  assert.equal(lerCampos({ ["x".repeat(61)]: 1 }).lista.length, 0);
});

test("numerosDaFicha dá a mesma lista que numerosDoCabecalho pra ficha só de números (golden)", () => {
  const casos = [
    { pv: 20 },
    { pv: "20", pm: " -2 ", x: "+5", y: 1.5 },
    { a: "1e3", b: "0x1F", c: true, d: 1000, e: "2d6+3x" },
    { ordem: 3, pv: 1 },
    JSON.parse('{"__proto__": 2, "constructor": 4, "": 3}'),
  ];
  for (const cab of casos) {
    const ordem = Object.keys(cab).reverse();
    const antigo = numerosDoCabecalho(cab, ordem).lista;
    const novo = numerosDaFicha(lerCampos(cab, [], ordem)).map(({ nome, valor }) => ({ nome, valor }));
    assert.deepEqual(novo, antigo, JSON.stringify(cab));
  }
});

test("200 campos: calcular rápido", () => {
  const cab = { base: 1 };
  for (let i = 1; i < 199; i++) cab[`f${i}`] = `${i === 1 ? "base" : `f${i - 1}`}+1`;
  const c = lerCampos(cab);
  const ini = performance.now();
  const r = calcular(c, definirBonus(vazio(), "base", 1));
  assert.ok(performance.now() - ini < 50);
  assert.equal(r.get("f198").valor, 200);
});

test("tem campos de jogo: só texto e lista não abrem a faixa", () => {
  assert.equal(temCamposDeJogo(lerCampos({ titulo: "x", tags: ["a"] })), false);
  assert.equal(temCamposDeJogo(lerCampos({ dano: "1d6" })), true);
  assert.equal(temCamposDeJogo(lerCampos(null)), false);
});

test("fase D: valores: marca os números fixos; o resto fica igual", () => {
  const c = lerCampos({ força: 3, ataque: { bônus: 2 }, sanidade: 40, pv: "9/16", valores: ["Forca", "ataque.bônus", "força", "nada", "pv"] });
  assert.equal(tipo(c, "força"), "valor");
  assert.equal(tipo(c, "ataque.bônus"), "valor");
  assert.equal(tipo(c, "sanidade"), "numero");
  assert.equal(tipo(c, "pv"), "recurso"); // saldo continua saldo
  assert.equal(c.porCaminho.has("valores"), false);
  // estado em jogo (atual e bônus) não vale no valor fixo
  const e = definirBonus(mexer(vazio(), "força", 3, 5), "força", 2);
  const r = calcular(c, e).get("força");
  assert.equal(r.valor, 3);
  assert.equal(r.bonus, 0);
  // entra nas contas e nos números da ficha
  const d = lerCampos({ força: 3, acerto: "1+força", valores: ["força"] });
  assert.equal(tipo(d, "acerto"), "formula");
  assert.equal(calcular(d, null).get("acerto").valor, 4);
  assert.deepEqual(numerosDaFicha(d).map((n) => n.nome), ["força", "acerto"]);
});

test("fase D: valores: que não é lista ou vazio não quebra a ficha", () => {
  const a = lerCampos({ força: 3, valores: "força" });
  assert.equal(tipo(a, "força"), "numero");
  assert.ok(a.avisos.some((t) => t.includes("valores")));
  assert.equal(tipo(lerCampos({ força: 3, valores: [] }), "força"), "numero");
  assert.equal(tipo(lerCampos({ força: 3, valores: null }), "força"), "numero");
  assert.equal(tipo(lerCampos({ força: 3, valores: [{ x: 1 }] }), "força"), "numero");
});
