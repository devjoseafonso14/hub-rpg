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
  ligar,
  limparMoldura,
  linkDeCamera,
  moldurasParaLive,
  motivoDoLink,
  mover,
  moverMoldura,
  moverNaLive,
  normalizar,
  redimensionar,
  salvarArranjo,
  salvarPortrait,
  sortear,
  srcDaCamera,
  textoCurto,
  trocarArranjo,
  vazio,
} from "./portraits.js";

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
