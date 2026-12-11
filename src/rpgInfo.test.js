// Testes do card da tela inicial (src/rpgInfo.js), node --test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { deslocamento, ehJogador, juntarPortraits, LIMITES, montarInfo } from "./rpgInfo.js";

const campos = (extra = {}) => ({ nome: "", descricao: "", sistema: "", mestre: "", jogadores: [], ...extra });

test("preserva capa, cor e chaves desconhecidas", () => {
  const atual = { capa: "x.png", cor: "roxo", outro: { a: 1 }, nome: "Velho" };
  const novo = montarInfo(atual, campos({ nome: "Novo", sistema: " D20 " }));
  assert.deepEqual(novo, { capa: "x.png", cor: "roxo", outro: { a: 1 }, nome: "Novo", sistema: "D20" });
  assert.equal(atual.nome, "Velho"); // não mexe no objeto lido
});

test("campo esvaziado remove só a chave conhecida", () => {
  const atual = { nome: "A", descricao: "d", mestre: "M", jogadores: [{ jogador: "J" }], cor: "azul" };
  assert.deepEqual(montarInfo(atual, campos({ nome: "  " })), { cor: "azul" });
});

test("sem rpg.json (null) grava só os campos", () => {
  assert.deepEqual(montarInfo(null, campos({ mestre: "Eu" })), { mestre: "Eu" });
});

test("rpg.json que não é objeto é recusado", () => {
  assert.throws(() => montarInfo([], campos({ nome: "A" })));
  assert.throws(() => montarInfo("x", campos({ nome: "A" })));
});

test("jogadores: linha vazia some, lado vazio omitido, limite", () => {
  const novo = montarInfo({}, campos({
    jogadores: [{ jogador: "Ana", personagem: " " }, { jogador: "  ", personagem: "" }, { personagem: "Lyra" }, null, 3],
  }));
  assert.deepEqual(novo.jogadores, [{ jogador: "Ana" }, { personagem: "Lyra" }]);
  const muitos = Array.from({ length: 40 }, (_, i) => ({ jogador: `J${i}` }));
  assert.equal(montarInfo({}, campos({ jogadores: muitos })).jogadores.length, LIMITES.jogadores);
});

test("textos longos são cortados sem quebrar acento ou emoji", () => {
  const novo = montarInfo({}, campos({ nome: "é🐉".repeat(250), descricao: "d".repeat(5000) }));
  assert.equal(Array.from(novo.nome).length, LIMITES.texto);
  assert.equal(novo.descricao.length, LIMITES.descricao);
  assert.ok(!novo.nome.includes("�"));
});

test("portraits entram sem duplicar", () => {
  const lista = [{ jogador: "Ana", personagem: "Lyra" }];
  const portraits = [
    { personagem: "lyra ", jogador: "ana" },
    { personagem: "Bran" },
    { personagem: "Bran" },
    { personagem: " " },
  ];
  assert.deepEqual(juntarPortraits(lista, portraits), [lista[0], { jogador: "", personagem: "Bran" }]);
  assert.deepEqual(juntarPortraits(lista, undefined), lista);
});

test("deslocamento: cresce do quadrado, ou abre direto", () => {
  const origem = { left: 0, top: 0, width: 100, height: 100 };
  const destino = { left: 100, top: 100, width: 400, height: 500 };
  assert.equal(deslocamento(origem, destino, false), "translate(-250px, -300px) scale(0.200)");
  assert.equal(deslocamento(origem, destino, true), null);
  assert.equal(deslocamento(null, destino, false), null);
});

test("papel: jogador grava a chave, mestre tira, resto intacto", () => {
  const atual = { capa: "x.png", cor: "roxo", outro: { a: 1 } };
  assert.deepEqual(montarInfo(atual, campos({ papel: "jogador" })), { ...atual, papel: "jogador" });
  assert.deepEqual(montarInfo({ ...atual, papel: "jogador" }, campos({ papel: "mestre" })), atual);
  assert.deepEqual(montarInfo({ ...atual, papel: "Jogador" }, campos()), atual);
  // RPG de mestre salvo de novo fica igual (sem chave papel nova)
  const mestre = { nome: "A", cor: "azul" };
  assert.deepEqual(montarInfo(mestre, campos({ nome: "A" })), mestre);
});

test("ehJogador só com papel jogador exato", () => {
  assert.equal(ehJogador({ papel: "jogador" }), true);
  for (const r of [{}, null, undefined, { papel: "Jogador" }, { papel: "mestre" }, { papel: 5 }]) {
    assert.equal(ehJogador(r), false);
  }
});
