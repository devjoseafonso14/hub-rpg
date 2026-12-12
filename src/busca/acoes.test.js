// Testes da busca de ações (Ctrl+K) e da regra do Enter.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alvoDoEnter, procurarAcoes, soAcoes } from "./acoes.js";

const ACOES = [
  { id: "mesa", nome: "Abrir a mesa de som", palavras: ["mesa", "som", "música", "áudio", "trilha"] },
  { id: "parar", nome: "Parar todo o som", palavras: ["parar tudo", "silêncio", "som", "música", "calar"] },
  { id: "salvar", nome: "Salvar o layout", palavras: ["salvar", "gravar"] },
  { id: "salvar-como", nome: "Salvar como…", palavras: ["salvar", "cópia", "nome"], desabilitada: true },
  { id: "arquivos", nome: "Esconder os arquivos", palavras: ["lateral", "sidebar", "pastas"] },
  { id: "novo", nome: "Novo arquivo", palavras: ["criar", "nota", "md", "texto"] },
  { id: "sites", nome: "Sites favoritos", palavras: ["site", "link", "favoritos", "abas"] },
];
const ids = (l) => l.map((a) => a.id);

test("acha pelo nome e pela palavra-chave, sem acento e sem caixa", () => {
  assert.equal(procurarAcoes(ACOES, "mesa")[0].id, "mesa");
  assert.ok(ids(procurarAcoes(ACOES, "MÚSICA")).includes("mesa"));
  assert.deepEqual(ids(procurarAcoes(ACOES, "musica")), ids(procurarAcoes(ACOES, "Música")));
});

test("cada palavra do termo precisa bater", () => {
  assert.deepEqual(ids(procurarAcoes(ACOES, "abrir mesa")), ["mesa"]);
  assert.deepEqual(procurarAcoes(ACOES, "abrir xyz"), []);
});

test("tolera erro de digitação", () => {
  assert.equal(procurarAcoes(ACOES, "parra tudo")[0]?.id, "parar");
});

test("nome que começa com o termo vem antes de palavra-chave", () => {
  const l = ids(procurarAcoes(ACOES, "som"));
  assert.ok(l.indexOf("mesa") > -1 && l.indexOf("parar") > -1);
  assert.equal(ids(procurarAcoes(ACOES, "salv"))[0], "salvar");
  // "pastas" é só palavra-chave; "Parar" começa com "pa"
  assert.equal(ids(procurarAcoes(ACOES, "pa"))[0], "parar");
});

test('">" sozinho devolve todas, na ordem; com termo, só as que batem', () => {
  assert.deepEqual(ids(procurarAcoes(ACOES, ">")), ids(ACOES));
  assert.deepEqual(ids(procurarAcoes(ACOES, ">salv")), ["salvar", "salvar-como"]);
  assert.deepEqual(ids(procurarAcoes(ACOES, "  >  mesa")), ids(procurarAcoes(ACOES, "mesa")));
});

test("termo vazio ou só espaço não devolve nada", () => {
  assert.deepEqual(procurarAcoes(ACOES, ""), []);
  assert.deepEqual(procurarAcoes(ACOES, "   "), []);
});

test('sem ">", no máximo 5; com ">", todas', () => {
  const muitas = Array.from({ length: 8 }, (_, i) => ({ id: `a${i}`, nome: `Ação ${i}`, palavras: [] }));
  assert.equal(procurarAcoes(muitas, "acao").length, 5);
  assert.equal(procurarAcoes(muitas, ">acao").length, 8);
});

test("ação desabilitada aparece na lista (o botão é que fica desligado)", () => {
  const l = procurarAcoes(ACOES, "salvar como");
  assert.equal(l[0].id, "salvar-como");
  assert.equal(l[0].desabilitada, true);
});

test("Enter no campo nunca faz ação sem \">\"", () => {
  assert.equal(soAcoes("  >mesa"), true);
  assert.equal(soAcoes("mesa"), false);
  assert.equal(alvoDoEnter("salvar", true), "arquivo");
  assert.equal(alvoDoEnter("salvar", false), "focarAcao");
  assert.equal(alvoDoEnter(">salvar", true), "acao");
  assert.equal(alvoDoEnter(" > parar", false), "acao");
});

test("procurarAcoes aceita outro limite (mesa)", () => {
  const muitas = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, nome: `Tocar: som ${i}`, palavras: [] }));
  assert.equal(procurarAcoes(muitas, "tocar").length, 5);
  assert.equal(procurarAcoes(muitas, "tocar", 8).length, 8);
  assert.equal(procurarAcoes(muitas, ">tocar", 8).length, 12);
});
