// Testes do estado da ficha (src/ficha/estado.js), node --test.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bonusDe, criarGravador, definir, definirBonus, doDisco, gravado, limparCondicao, manter, mexer, mudarNotas, porCondicao,
  praDisco, tirarCondicao, usarDaFicha, valorDe, vazio,
} from "./estado.js";
import { readFileSync } from "node:fs";
import { LIMITES } from "./numeros.js";

test("mexer guarda a base na 1ª vez e o atual depois", () => {
  let e = vazio();
  assert.deepEqual(valorDe(e, "pv", 30), { atual: 30, original: 30, base: undefined, mudou: false });
  e = mexer(e, "pv", 30, -1);
  e = mexer(e, "pv", 30, -1);
  e = definir(e, "pv", 30, 10.1);
  e = mexer(e, "pv", 30, 0.2);
  assert.deepEqual(praDisco(e), { versao: 2, campos: { pv: { atual: 10.3, base: 30 } }, condicoes: [], notas: "" });
  assert.equal(definir(e, "pv", 30, 5e9).campos.pv.atual, LIMITES.valor);
});

test("a ficha mudou: aviso, usar o da ficha, manter", () => {
  let e = mexer(vazio(), "pv", 30, -7); // atual 23, base 30
  const v = valorDe(e, "pv", 40);
  assert.equal(v.mudou, true);
  assert.equal(v.base, 30);
  assert.equal(v.atual, 23);
  assert.deepEqual(praDisco(usarDaFicha(e, "pv", 40)).campos.pv, { atual: 40, base: 40 });
  assert.deepEqual(praDisco(manter(e, "pv", 40)).campos.pv, { atual: 23, base: 40 });
  assert.equal(valorDe(e, "pv", 30).mudou, false); // a ficha voltou ao valor da base: aviso some
  assert.equal(manter(vazio(), "pv", 40).campos.pv, undefined);
});

test("número que saiu do cabeçalho fica guardado", () => {
  const e = mexer(vazio(), "pm", 12, -2);
  // o painel só mostra o que está no cabeçalho; o estado continua com pm
  assert.deepEqual(praDisco(mexer(e, "pv", 30, -1)).campos, { pm: { atual: 10, base: 12 }, pv: { atual: 29, base: 30 } });
});

test("__proto__ é só um nome", () => {
  const e = mexer(vazio(), "__proto__", 3, 1);
  assert.equal(valorDe(e, "__proto__", 3).atual, 4);
  assert.equal(valorDe(vazio(), "constructor", 7).atual, 7);
  const disco = JSON.parse(JSON.stringify(praDisco(e)));
  assert.equal(valorDe(doDisco(disco), "__proto__", 3).atual, 4);
});

test("limite de campos no estado", () => {
  let e = vazio();
  for (let i = 0; i < LIMITES.campos; i++) e = mexer(e, `n${i}`, 0, 1);
  assert.equal(mexer(e, "outro", 0, 1), e);
  assert.notEqual(mexer(e, "n0", 0, 1), e);
});

test("condições e anotações", () => {
  let e = porCondicao(vazio(), "  Caído ");
  e = porCondicao(e, "caído");
  e = porCondicao(e, "   ");
  e = porCondicao(e, "Envenenado");
  assert.deepEqual(e.condicoes, ["Caído", "Envenenado"]);
  assert.deepEqual(tirarCondicao(e, 0).condicoes, ["Envenenado"]);
  assert.equal(Array.from(limparCondicao("é".repeat(80))).length, LIMITES.condicao);
  let cheio = vazio();
  for (let i = 0; i < 40; i++) cheio = porCondicao(cheio, `c${i}`);
  assert.equal(cheio.condicoes.length, LIMITES.condicoes);
  assert.equal(mudarNotas(e, "n".repeat(5000)).notas.length, LIMITES.notas);
});

test("doDisco: null vira vazio", () => {
  assert.deepEqual(praDisco(doDisco(null)), { versao: 2, campos: {}, condicoes: [], notas: "" });
});

test("versão 1 (fixture real) vira versão 2 com os mesmos valores", () => {
  const v1 = JSON.parse(readFileSync(new URL("./fixtures/estado-v1.json", import.meta.url), "utf8"));
  const e = doDisco(v1);
  for (const [nome, n] of Object.entries(v1.numeros)) {
    assert.deepEqual(valorDe(e, nome, n.base ?? 99), { atual: n.atual, original: n.base ?? 99, base: n.base, mudou: false }, nome);
  }
  const disco = JSON.parse(JSON.stringify(praDisco(e)));
  assert.equal(disco.versao, 2);
  assert.equal(disco.numeros, undefined);
  assert.deepEqual(Object.keys(disco.campos), Object.keys(v1.numeros));
  assert.deepEqual(disco.condicoes, v1.condicoes);
  assert.equal(disco.notas, v1.notas);
  // volta idêntico (inclusive "__proto__" e "P.V.")
  assert.deepEqual(JSON.parse(JSON.stringify(praDisco(doDisco(disco)))), disco);
  const v2 = JSON.parse(readFileSync(new URL("./fixtures/estado-v2.json", import.meta.url), "utf8"));
  assert.deepEqual(JSON.parse(JSON.stringify(praDisco(doDisco(v2)))), v2);
});

test("versão 1 com número acima do limite: migra já limitado (o Rust recusa > 1e9)", () => {
  const e = doDisco({ versao: 1, numeros: { pv: { atual: 5e9, base: -3e9 }, pm: { atual: 1.23456789 } }, condicoes: [], notas: "" });
  assert.deepEqual(praDisco(e).campos, { pv: { atual: LIMITES.valor, base: -LIMITES.valor }, pm: { atual: 1.234568 } });
});

test("bônus na hora: soma, zera e some", () => {
  let e = definirBonus(vazio(), "atributos.força", 2);
  assert.equal(bonusDe(e, "atributos.força"), 2);
  assert.deepEqual(praDisco(e).campos, { "atributos.força": { bonus: 2 } });
  assert.deepEqual(valorDe(e, "atributos.força", 6), { atual: 6, original: 6, base: undefined, mudou: false });
  e = mexer(e, "atributos.força", 6, 1);
  assert.deepEqual(praDisco(e).campos["atributos.força"], { bonus: 2, atual: 7, base: 6 });
  e = definirBonus(e, "atributos.força", 0);
  assert.deepEqual(praDisco(e).campos["atributos.força"], { atual: 7, base: 6 });
  assert.equal(definirBonus(vazio(), "x", 0).campos.x, undefined);
  assert.deepEqual(praDisco(definirBonus(definirBonus(vazio(), "x", 3), "x", 0)).campos, {});
  assert.equal(bonusDe(vazio(), "constructor"), 0);
});

test("gravado: sai atual e base, o bônus fica", () => {
  let e = definirBonus(mexer(vazio(), "pv", 9, -2), "pv", 1);
  e = gravado(e, "pv");
  assert.deepEqual(praDisco(e).campos, { pv: { bonus: 1 } });
  assert.deepEqual(praDisco(gravado(mexer(vazio(), "pm", 4, 1), "pm")).campos, {});
  assert.equal(gravado(vazio(), "nada").campos.nada, undefined);
});

function relogioFalso() {
  let agora = 0;
  let id = 0;
  const timers = new Map();
  return {
    setTimeout(fn, ms) {
      timers.set(++id, { fn, em: agora + ms });
      return id;
    },
    clearTimeout(i) {
      timers.delete(i);
    },
    async andar(ms) {
      agora += ms;
      for (const [i, t] of [...timers]) {
        if (t.em <= agora) {
          timers.delete(i);
          await t.fn();
        }
      }
    },
    vivos: () => timers.size,
  };
}

test("gravador: 5 cliques seguidos = 1 gravação, com o valor final", async () => {
  const relogio = relogioFalso();
  const gravados = [];
  const g = criarGravador({ salvar: async (c, v) => gravados.push([c, v]), relogio });
  let valor = 0;
  for (let i = 0; i < 5; i++) {
    valor++;
    g.agendar("a", () => ({ v: valor }));
    await relogio.andar(100);
  }
  assert.equal(gravados.length, 0);
  await relogio.andar(600);
  assert.deepEqual(gravados, [["a", { v: 5 }]]);
  assert.equal(relogio.vivos(), 0); // parado = nenhum timer
});

test("gravador: igual ao último não grava; descarregar grava já", async () => {
  const relogio = relogioFalso();
  const gravados = [];
  const pulados = [];
  const g = criarGravador({ salvar: async (c, v) => gravados.push(v), aoPular: (c) => pulados.push(c), relogio });
  g.conhecer("a", { v: 1 });
  g.agendar("a", () => ({ v: 1 }));
  await relogio.andar(600);
  assert.deepEqual(gravados, []);
  assert.deepEqual(pulados, ["a"]);
  g.agendar("a", () => ({ v: 2 }));
  g.agendar("b", () => ({ v: 3 }));
  assert.equal(g.pendentes(), 2);
  await g.descarregar("a");
  assert.deepEqual(gravados, [{ v: 2 }]);
  await g.descarregar();
  assert.deepEqual(gravados, [{ v: 2 }, { v: 3 }]);
  assert.equal(relogio.vivos(), 0);
});

test("gravador: erro ao gravar tenta de novo na próxima mudança", async () => {
  const relogio = relogioFalso();
  let falhar = true;
  const gravados = [];
  const g = criarGravador({
    salvar: async (c, v) => {
      if (falhar) throw new Error("disco");
      gravados.push(v);
    },
    relogio,
  });
  g.agendar("a", () => ({ v: 1 }));
  await assert.rejects(g.descarregar("a"));
  falhar = false;
  g.agendar("a", () => ({ v: 1 }));
  await g.descarregar();
  assert.deepEqual(gravados, [{ v: 1 }]);
});

test("gravador: descarregar espera a gravação que já está em andamento", async () => {
  const relogio = relogioFalso();
  let soltar;
  const gravados = [];
  const g = criarGravador({
    salvar: (c, v) =>
      new Promise((ok) => {
        soltar = () => (gravados.push(v), ok());
      }),
    relogio,
  });
  g.agendar("a", () => ({ v: 1 }));
  relogio.andar(600); // começa a gravar e fica esperando o disco
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(g.emVoo(), 1);
  let terminou = false;
  const fim = g.descarregar().then(() => (terminou = true));
  await Promise.resolve();
  assert.equal(terminou, false);
  soltar();
  await fim;
  assert.deepEqual(gravados, [{ v: 1 }]);
  assert.equal(g.emVoo(), 0);
});

test("gravador: mudança durante uma gravação grava depois, na ordem", async () => {
  const relogio = relogioFalso();
  const soltar = [];
  const gravados = [];
  const g = criarGravador({ salvar: (c, v) => new Promise((ok) => soltar.push(() => (gravados.push(v), ok()))), relogio });
  g.agendar("a", () => ({ v: 1 }));
  const um = g.descarregar("a");
  g.agendar("a", () => ({ v: 2 }));
  const dois = g.descarregar("a");
  for (let i = 0; i < 5 && soltar.length < 1; i++) await Promise.resolve();
  soltar.shift()();
  await um;
  for (let i = 0; i < 5 && soltar.length < 1; i++) await Promise.resolve();
  soltar.shift()();
  await dois;
  assert.deepEqual(gravados, [{ v: 1 }, { v: 2 }]);
});

test("fase D: largarCampos tira o estado de quem virou valor fixo", async () => {
  const { largarCampos } = await import("./estado.js");
  const e = definirBonus(mexer(mexer(vazio(), "força", 3, 1), "pv", 9, -1), "força", 2);
  const d = largarCampos(e, ["força"]);
  assert.deepEqual(Object.keys(d.campos), ["pv"]);
  assert.equal(largarCampos(d, ["nada"]), d);
});
