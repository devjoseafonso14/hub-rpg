// Testes dos portraits com câmera (node --test, sem navegador).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  MAX_LIGADAS,
  MINIMO,
  apagarArranjo,
  apagarPortrait,
  arranjoAtual,
  criarLinks,
  ehFicha,
  fichasLigadas,
  ligar,
  limparNumeros,
  limparMoldura,
  linkDeCamera,
  moldurasParaLive,
  motivoDoLink,
  mover,
  moverMoldura,
  moverNaLive,
  normalizar,
  redimensionar,
  resumoDaFicha,
  salvarArranjo,
  salvarPortrait,
  sortear,
  srcDaCamera,
  textoCurto,
  trocarArranjo,
  vazio,
} from "./portraits.js";
import { avisoValido } from "../ficha/canalEstado.js";
import { doDisco } from "../ficha/estado.js";

const casos = JSON.parse(readFileSync(new URL("./casos-link-camera.json", import.meta.url), "utf8"));

test("link de câmera: a mesma tabela do Rust", () => {
  for (const [entrada, saida] of casos.bons) assert.equal(linkDeCamera(entrada), saida, entrada);
  for (const ruim of casos.ruins) assert.equal(linkDeCamera(ruim), null, ruim);
  // 2000 caracteres passa, 2001 não (mesmo teste no Rust)
  const base = "https://vdo.ninja/?view=abc&x=";
  assert.equal(linkDeCamera(base + "a".repeat(2000 - base.length)), "https://vdo.ninja/?view=abc");
  assert.equal(linkDeCamera(base + "a".repeat(2001 - base.length)), null);
  assert.equal(linkDeCamera(5), null);
  assert.equal(linkDeCamera(null), null);
});

test("motivo do link em palavras simples", () => {
  assert.equal(motivoDoLink(""), null);
  assert.equal(motivoDoLink("https://vdo.ninja/?view=abc"), null);
  assert.match(motivoDoLink("https://vdo.ninja/?push=abc"), /convite/);
  assert.match(motivoDoLink("https://evil.com/?view=abc"), /não é um link/);
});

test("endereço do iframe: sempre mudo e limpo; relay só com privacidade", () => {
  assert.equal(srcDaCamera("https://vdo.ninja/?view=abc", true), "https://vdo.ninja/?view=abc&noaudio=&cleanoutput=&relay=");
  assert.equal(srcDaCamera("https://vdo.ninja/?view=abc", false), "https://vdo.ninja/?view=abc&noaudio=&cleanoutput=");
  assert.equal(
    srcDaCamera("https://vdo.ninja/?view=abc&password=S1", true),
    "https://vdo.ninja/?view=abc&password=S1&noaudio=&cleanoutput=&relay=",
  );
  // o que vier a mais no link é jogado fora antes
  assert.equal(srcDaCamera("https://vdo.ninja/?view=abc&webcam&room=x", false), "https://vdo.ninja/?view=abc&noaudio=&cleanoutput=");
  assert.equal(srcDaCamera("https://evil.com/?view=abc", true), null);
});

test("criar links: convite sem microfone e link de ver com a mesma senha", () => {
  let n = 0;
  const sorteio = (k) => (n++ === 0 ? "I".repeat(k) : "S".repeat(k));
  const { convite, ver } = criarLinks(true, sorteio);
  assert.equal(convite, "https://vdo.ninja/?push=IIIIIIIIII&password=SSSSSSSSSSSS&webcam=&audiodevice=0&relay=");
  assert.equal(ver, "https://vdo.ninja/?view=IIIIIIIIII&password=SSSSSSSSSSSS");
  assert.equal(linkDeCamera(ver), ver);
  n = 0;
  assert.ok(!criarLinks(false, sorteio).convite.includes("relay"));
  const s = sortear(40);
  assert.match(s, /^[A-Za-z0-9]{40}$/);
  assert.notEqual(sortear(12), sortear(12));
});

test("moldura sempre dentro da tela", () => {
  assert.deepEqual(limparMoldura({ x: 90, y: 90, l: 20, a: 30 }), { x: 80, y: 70, l: 20, a: 30 });
  assert.deepEqual(limparMoldura({ x: -5, y: NaN, l: 0, a: 500 }), { x: 0, y: 0, l: MINIMO, a: 100 });
  assert.deepEqual(limparMoldura({ x: "abc", l: -3 }), { x: 0, y: 0, l: MINIMO, a: 28 });
  assert.deepEqual(limparMoldura(null), { x: 0, y: 0, l: 16, a: 28 });
  assert.deepEqual(limparMoldura({ x: 1.23456, y: 2, l: 10, a: 10 }), { x: 1.23, y: 2, l: 10, a: 10 });
  const m = { x: 10, y: 10, l: 20, a: 20 };
  assert.deepEqual(mover(m, 200, -50), { x: 80, y: 0, l: 20, a: 20 });
  assert.deepEqual(mover(m, NaN, 5), { x: 10, y: 15, l: 20, a: 20 });
  assert.deepEqual(redimensionar(m, 500, -100), { x: 10, y: 10, l: 90, a: MINIMO });
});

test("textos curtos e sem controle", () => {
  assert.equal(textoCurto("  Lia\u0007 "), "Lia");
  assert.equal(Array.from(textoCurto("😀".repeat(100))).length, 80);
  assert.equal(textoCurto(5), "");
});

test("normalizar: arquivo ausente, estragado ou editado à mão", () => {
  assert.deepEqual(normalizar(null), vazio());
  assert.deepEqual(normalizar([1, 2]), vazio());
  const arq = normalizar({
    privacidade: "sim",
    portraits: [
      { id: "a", personagem: "Lia", jogador: "Ana", link: "https://vdo.ninja/?view=x", imagem: "img/lia.png" },
      { id: "a", personagem: "Repetido" },
      { id: "b", personagem: "Bo", link: "https://vdo.ninja/?view=x", imagem: "../fora.png" },
      { id: "c d", personagem: "Id ruim" },
      { id: "d", personagem: "   " },
      { id: "e", personagem: "Eva", link: "https://evil.com/?view=x", imagem: "C:/x.png" },
      "lixo",
    ],
    arranjos: [
      { nome: "Combate", molduras: { a: { x: 1, y: 2, l: 3, a: 4 }, zz: { x: 1 } } },
      { nome: "Combate", molduras: {} },
      { nome: "", molduras: {} },
      { nome: "Lixo", molduras: [1] },
    ],
    atual: "Não existe",
  });
  assert.equal(arq.privacidade, true);
  assert.deepEqual(arq.portraits, [
    { id: "a", personagem: "Lia", jogador: "Ana", link: "https://vdo.ninja/?view=x", imagem: "img/lia.png" },
    { id: "b", personagem: "Bo" }, // link repetido perde o link
    { id: "e", personagem: "Eva" },
  ]);
  assert.deepEqual(arq.arranjos, [
    { nome: "Combate", molduras: { a: { x: 1, y: 2, l: MINIMO, a: MINIMO } } },
    { nome: "Lixo", molduras: {} },
  ]);
  assert.equal(arq.atual, "Combate");
  assert.equal(normalizar({ privacidade: false }).privacidade, false);
  // normalizar de novo não muda nada
  assert.deepEqual(normalizar(arq), arq);
});

test("cadastrar, ligar, mover e apagar", () => {
  let n = 0;
  const sorteio = () => `p${n++}`;
  let arq = vazio();
  arq = salvarPortrait(arq, { personagem: "Lia", link: "https://vdo.ninja/?view=x" }, sorteio);
  arq = salvarPortrait(arq, { personagem: "Bo" }, sorteio);
  assert.deepEqual(arq.portraits.map((p) => p.id), ["p0", "p1"]);
  // link de outro portrait não entra; sem personagem não entra
  assert.equal(salvarPortrait(arq, { id: "p1", personagem: "Bo", link: "https://vdo.ninja/?view=x" }), arq);
  assert.equal(salvarPortrait(arq, { personagem: "" }, sorteio), arq);
  arq = salvarPortrait(arq, { id: "p1", personagem: "Bo", jogador: "Caio" });
  assert.equal(arq.portraits[1].jogador, "Caio");

  arq = ligar(arq, "p0", true);
  arq = ligar(arq, "p1", true);
  assert.equal(ligar(arq, "p1", true), arq);
  assert.equal(ligar(arq, "nao-existe", true), arq);
  assert.deepEqual(Object.keys(arranjoAtual(arq).molduras), ["p0", "p1"]);
  const m = { x: 50, y: 50, l: 20, a: 20 };
  arq = moverMoldura(arq, "p0", m);
  assert.deepEqual(arranjoAtual(arq).molduras.p0, m);
  assert.equal(moverMoldura(arq, "p0", m), arq); // sem mudança: nem grava
  arq = apagarPortrait(arq, "p0");
  assert.deepEqual(arq.portraits.map((p) => p.id), ["p1"]);
  assert.deepEqual(Object.keys(arranjoAtual(arq).molduras), ["p1"]);
});

test("no máximo 6 ligadas", () => {
  let arq = vazio();
  for (let i = 0; i < 8; i++) arq = salvarPortrait(arq, { id: `p${i}`, personagem: `P${i}` });
  for (let i = 0; i < 8; i++) arq = ligar(arq, `p${i}`, true);
  assert.equal(Object.keys(arranjoAtual(arq).molduras).length, MAX_LIGADAS);
  arq = ligar(arq, "p0", false);
  assert.equal(Object.keys(arranjoAtual(arq).molduras).length, MAX_LIGADAS - 1);
});

test("arranjos: salvar, trocar, apagar; nunca fica sem nenhum", () => {
  let arq = salvarPortrait(vazio(), { id: "a", personagem: "Lia" });
  arq = ligar(arq, "a", true);
  arq = salvarArranjo(arq, "Combate");
  assert.equal(arq.atual, "Combate");
  arq = ligar(arq, "a", false);
  assert.deepEqual(arranjoAtual(arq).molduras, {});
  arq = trocarArranjo(arq, "Todos");
  assert.ok(arranjoAtual(arq).molduras.a);
  assert.equal(trocarArranjo(arq, "Não existe"), arq);
  arq = apagarArranjo(arq, "Todos"); // o atual: passa pro primeiro que sobrou
  assert.equal(arq.atual, "Combate");
  arq = apagarArranjo(arq, "Combate");
  assert.deepEqual(arq.arranjos, [{ nome: "Todos", molduras: {} }]);
  assert.equal(arq.atual, "Todos");
  assert.equal(salvarArranjo(arq, "   "), arq);
});

test("o que vai pra live: só as ligadas do arranjo atual, com link conferido", () => {
  const arq = {
    ...vazio(),
    portraits: [
      { id: "a", personagem: "Lia", link: "https://vdo.ninja/?view=x", imagem: "lia.png" },
      { id: "b", personagem: "Bo", link: "https://evil.com/?view=y", imagem: "../x.png" },
      { id: "c", personagem: "Cai" },
    ],
    arranjos: [{ nome: "Todos", molduras: { a: { x: 1, y: 1, l: 10, a: 10 }, b: { x: 2, y: 2, l: 10, a: 10 } } }],
  };
  assert.deepEqual(moldurasParaLive(arq, "RPG", "#fff"), {
    cor: "#fff",
    privacidade: true,
    molduras: [
      { id: "a", personagem: "Lia", jogador: "", rpg: "RPG", x: 1, y: 1, l: 10, a: 10, link: "https://vdo.ninja/?view=x", imagem: "lia.png" },
      { id: "b", personagem: "Bo", jogador: "", rpg: "RPG", x: 2, y: 2, l: 10, a: 10 },
    ],
  });
  const live = moldurasParaLive(arq, "RPG", "#fff");
  const movida = moverNaLive(live, { id: "b", x: 99, y: 5, l: 10, a: 10 });
  assert.deepEqual(movida.molduras[1], { ...live.molduras[1], x: 90, y: 5 });
  assert.equal(movida.molduras[0], live.molduras[0]); // a outra não muda (o iframe dela fica quieto)
  assert.equal(moverNaLive(live, { id: "zz", x: 1 }), live);
  assert.equal(moverNaLive(null, { id: "a" }), null);
});

// ---------- ficha ligada (números e condições na moldura) ----------

test("portrait guarda ficha e números válidos; o resto sai", () => {
  const um = (p) => normalizar({ portraits: [{ id: "a", personagem: "Lia", ...p }] }).portraits[0];
  assert.deepEqual(um({}), { id: "a", personagem: "Lia" }); // portrait antigo igual
  assert.deepEqual(um({ ficha: "fichas/Lia.md", numeros: ["pv", "pm"] }), { id: "a", personagem: "Lia", ficha: "fichas/Lia.md", numeros: ["pv", "pm"] });
  assert.deepEqual(um({ ficha: "fichas/Lia.md" }), { id: "a", personagem: "Lia", ficha: "fichas/Lia.md" });
  for (const ruim of ["../fora.md", "/abs.md", "C:/x.md", "fichas/lia.txt", "", 5, null]) {
    assert.deepEqual(um({ ficha: ruim, numeros: ["pv"] }), { id: "a", personagem: "Lia" }, String(ruim));
  }
  assert.deepEqual(um({ ficha: "a.MD", numeros: "pv" }), { id: "a", personagem: "Lia", ficha: "a.MD" });
  assert.equal(ehFicha("pasta/a.md"), true);
  assert.equal(ehFicha("a/../b.md"), false);
});

test("números escolhidos: sem vazio, repetido ou longo, no máximo 3", () => {
  assert.deepEqual(limparNumeros(["pv", "", "  ", "pv", 3, "x".repeat(201), "pm", "san", "ouro"]), ["pv", "pm", "san"]);
  assert.deepEqual(limparNumeros("pv"), []);
  assert.deepEqual(limparNumeros(null), []);
});

test("salvarPortrait mantém a ficha ligada", () => {
  const arq = salvarPortrait(vazio(), { personagem: "Lia", ficha: "Lia.md", numeros: ["pv"] }, () => "id1");
  assert.deepEqual(arq.portraits[0], { id: "id1", personagem: "Lia", ficha: "Lia.md", numeros: ["pv"] });
  const sem = salvarPortrait(arq, { id: "id1", personagem: "Lia", ficha: undefined, numeros: undefined });
  assert.deepEqual(sem.portraits[0], { id: "id1", personagem: "Lia" });
});

const LISTA = [
  { nome: "pv", valor: 30 },
  { nome: "pm", valor: 10 },
  { nome: "__proto__", valor: 2 },
  { nome: "constructor", valor: 4 },
];

test("resumo da ficha: sem estado mostra o valor da ficha", () => {
  assert.deepEqual(resumoDaFicha(LISTA, null, ["pv", "pm"]), {
    numeros: [
      { nome: "pv", atual: 30, original: 30 },
      { nome: "pm", atual: 10, original: 10 },
    ],
    condicoes: [],
    mais: 0,
  });
});

test("resumo da ficha: estado mexido, número que sumiu, condições cortadas", () => {
  const estado = doDisco({ numeros: { pv: { atual: 23, base: 30 }, __proto__x: { atual: 1 } }, condicoes: ["Caído", "Cego", "Surdo", "Preso", "Bravo"] });
  assert.deepEqual(resumoDaFicha(LISTA, estado, ["pv", "sumiu"]), {
    numeros: [{ nome: "pv", atual: 23, original: 30 }],
    condicoes: ["Caído", "Cego", "Surdo"],
    mais: 2,
  });
  assert.equal(resumoDaFicha(LISTA, doDisco({ condicoes: ["a", "b", "c"] }), []).mais, 0);
});

test("resumo da ficha: nomes perigosos e valor estragado não quebram", () => {
  const estado = doDisco({ numeros: JSON.parse('{"__proto__": {"atual": 1}, "constructor": {"atual": "x"}}') });
  assert.deepEqual(resumoDaFicha(LISTA, estado, ["__proto__", "constructor"]).numeros, [
    { nome: "__proto__", atual: 1, original: 2 },
    { nome: "constructor", atual: 4, original: 4 },
  ]);
  assert.deepEqual(resumoDaFicha(LISTA, doDisco(null), ["constructor"]).numeros, [{ nome: "constructor", atual: 4, original: 4 }]);
  assert.deepEqual(resumoDaFicha(null, null, null), { numeros: [], condicoes: [], mais: 0 });
});

test("moldurasParaLive: com ficha lida leva o resumo; sem, fica igual", () => {
  let arq = normalizar({
    portraits: [
      { id: "a", personagem: "Lia", ficha: "Lia.md", numeros: ["pv"] },
      { id: "b", personagem: "Bo" },
      { id: "c", personagem: "Cy", ficha: "Cy.md" },
    ],
  });
  arq = ligar(ligar(ligar(arq, "a", true), "b", true), "c", true);
  assert.deepEqual(fichasLigadas(arq), ["Lia.md", "Cy.md"]);
  assert.deepEqual(fichasLigadas(ligar(arq, "a", false)), ["Cy.md"]);
  const semFichas = moldurasParaLive(arq, "RPG", "#fff");
  assert.ok(semFichas.molduras.every((m) => !("ficha" in m)));
  const fichas = new Map([["Lia.md", { lista: LISTA, estado: doDisco({ numeros: { pv: { atual: 5 } }, condicoes: ["Caído"] }) }], ["Cy.md", { lista: null }]]);
  const live = moldurasParaLive(arq, "RPG", "#fff", fichas);
  assert.deepEqual(live.molduras.find((m) => m.id === "a").ficha, { numeros: [{ nome: "pv", atual: 5, original: 30 }], condicoes: ["Caído"], mais: 0 });
  assert.ok(!("ficha" in live.molduras.find((m) => m.id === "b")));
  assert.ok(!("ficha" in live.molduras.find((m) => m.id === "c"))); // ainda lendo
  // o resumo nunca vai pro arquivo
  assert.ok(arq.portraits.every((p) => !("resumo" in p)));
  assert.deepEqual(normalizar(JSON.parse(JSON.stringify(arq))), arq);
});

test("aviso do estado entre janelas: só a forma certa passa", () => {
  assert.equal(avisoValido({ rpg: "R", ficha: "a.md", dados: { numeros: {}, condicoes: [] } }), true);
  assert.equal(avisoValido({ rpg: "R", ficha: "a.md", dados: {} }), true);
  for (const ruim of [null, {}, { rpg: 1, ficha: "a", dados: {} }, { rpg: "R", ficha: "a", dados: [] }, { rpg: "R", ficha: "a", dados: { condicoes: "abc" } }, { rpg: "R", ficha: "a", dados: { numeros: [] } }]) {
    assert.equal(avisoValido(ruim), false, JSON.stringify(ruim));
  }
});

test("ficha modular: portrait antigo com pv continua igual; atual/máximo e grupo na moldura", async () => {
  const { lerCampos, numerosDaFicha } = await import("../ficha/campos.js");
  const { definirBonus, mexer, vazio: estadoVazio2 } = await import("../ficha/estado.js");
  // ficha antiga (pv: 30) e estado da etapa 10: igual a antes
  const antiga = numerosDaFicha(lerCampos({ pv: 30, pm: 10 }));
  const v1 = doDisco({ versao: 1, numeros: { pv: { atual: 23, base: 30 } }, condicoes: [], notas: "" });
  assert.deepEqual(resumoDaFicha(antiga, v1, ["pv"]).numeros, [{ nome: "pv", atual: 30, original: 30 }]);
  assert.deepEqual(resumoDaFicha(numerosDaFicha(lerCampos({ pv: 30 }), v1), v1, ["pv"]).numeros, [{ nome: "pv", atual: 23, original: 30 }]);
  // pv vira 9/16: mostra o atual (nunca NaN) e o máximo
  const campos = lerCampos({ pv: "9/16", arma: { carga: "6/6", dano: "1d6" } });
  let e = mexer(estadoVazio2(), "pv", 9, -2);
  e = mexer(e, "arma.carga", 6, -1);
  e = definirBonus(e, "pv", 4);
  const r = resumoDaFicha(numerosDaFicha(campos, e), e, ["pv", "arma.carga"]);
  assert.deepEqual(r.numeros, [
    { nome: "pv", atual: 7, original: 9, max: 20 },
    { nome: "arma.carga", atual: 5, original: 6, max: 6 },
  ]);
  assert.ok(r.numeros.every((n) => Number.isFinite(n.atual) && Number.isFinite(n.max)));
  // pela mesa: Map com { campos, estado }
  const arq = ligar(normalizar({ portraits: [{ id: "a", personagem: "Lia", ficha: "Lia.md", numeros: ["pv"] }] }), "a", true);
  const live = moldurasParaLive(arq, "R", "#fff", new Map([["Lia.md", { campos, estado: e }]]));
  assert.deepEqual(live.molduras[0].ficha.numeros, [{ nome: "pv", atual: 7, original: 9, max: 20 }]);
  assert.equal(avisoValido({ rpg: "R", ficha: "a.md", dados: { versao: 2, campos: {}, condicoes: [] } }), true);
  assert.equal(avisoValido({ rpg: "R", ficha: "a.md", dados: { campos: [] } }), false);
});
