// Testes das contas da mesa de som (node --test, sem navegador).
import assert from "node:assert/strict";
import { test } from "node:test";
import { MISTURA, formatarTempo, lerTempo, misturaDe, podePassarAgora, proximaLivre, proximaMusica } from "./tempo.js";

const musica = (id) => ({ id, nome: id, duracao: 120 });
const efeito = (id) => ({ id, nome: id, duracao: 5 });
const nada = new Set();

test("misturaDe: padrão, tetos (1/4 da música e o que resta), NaN e piso", () => {
  assert.equal(misturaDe({}, 120), MISTURA);
  assert.equal(misturaDe({ mistura: 10 }, 120), 10);
  assert.equal(misturaDe({ mistura: 30 }, 40), 10); // 1/4 da música
  assert.equal(misturaDe({ mistura: 10 }, 120, 3), 3); // o que resta
  assert.equal(misturaDe({ mistura: 6 }, NaN, NaN), 6); // sem metadados ainda: não limita
  assert.equal(misturaDe({ mistura: 0 }, 120), 0.05); // piso
});

test("proximaLivre: pula as que tocam, ignora efeito, ela mesma por último, nada sem música", () => {
  const sons = [musica("a"), musica("chuva"), efeito("x"), musica("b")];
  assert.equal(proximaLivre(sons, "a", nada).id, "chuva");
  assert.equal(proximaLivre(sons, "a", new Set(["a", "chuva"])).id, "b"); // como a live chama (ela mesma tocando)
  assert.equal(proximaLivre(sons, "a", new Map([["a", 12], ["chuva", 3]])).id, "b"); // como a mesa chama (Map)
  assert.equal(proximaLivre(sons, "a", new Set(["a", "chuva", "b"])).id, "a");
  assert.equal(proximaLivre([efeito("x")], "x", nada), undefined);
});

test("podePassarAgora: só música, com outra pra entrar", () => {
  assert.equal(podePassarAgora(musica("a"), musica("b")), true);
  assert.equal(podePassarAgora(musica("a"), musica("a")), false);
  assert.equal(podePassarAgora(musica("a"), undefined), false);
  assert.equal(podePassarAgora(efeito("x"), musica("b")), false);
});

test("regressão: proximaMusica, formatarTempo e lerTempo", () => {
  const sons = [musica("a"), efeito("x"), musica("b")];
  assert.equal(proximaMusica(sons, "a").id, "b");
  assert.equal(proximaMusica(sons, "b").id, "a");
  assert.equal(formatarTempo(83.5), "1:23,5");
  assert.equal(formatarTempo(null), "");
  assert.equal(lerTempo("1:23,5"), 83.5);
  assert.equal(lerTempo(" "), null);
  assert.equal(lerTempo("abc"), undefined);
});
