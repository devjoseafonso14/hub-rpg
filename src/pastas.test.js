// Testes das pastas numa lista só (sites e fila de imagens), node --test.
import assert from "node:assert/strict";
import { test } from "node:test";
import { nomePastaOk, pastasDe, trocarPasta } from "./pastas.js";

const site = (url, pasta) => (pasta ? { nome: url, url, pasta } : { nome: url, url });
const img = (arquivo, pasta) => (pasta ? { arquivo, pasta } : { arquivo });
const ehSite = (s) => s.url;
const ehImagem = (i) => (i.arquivo ?? i.url ?? null) !== null;

test("pastasDe: ordem da primeira aparição, inclusive a vazia", () => {
  assert.deepEqual(pastasDe([{ pasta: "B" }, img("a", "A"), img("b", "B"), img("c"), { pasta: "" }]), ["B", "A"]);
  assert.deepEqual(pastasDe([]), []);
});

for (const [nome, fazer, tem] of [
  ["sites", site, ehSite],
  ["imagens", img, ehImagem],
]) {
  test(`trocarPasta (${nome}): renomear, juntar e desfazer`, () => {
    const itens = [fazer("1"), { pasta: "A" }, fazer("2", "A"), { pasta: "B" }, fazer("3", "B")];
    // renomear
    assert.deepEqual(pastasDe(trocarPasta(itens, "A", "C", tem)), ["C", "B"]);
    // juntar com uma que já existe
    const junta = trocarPasta(itens, "A", "B", tem);
    assert.deepEqual(pastasDe(junta), ["B"]);
    assert.equal(junta.filter((i) => tem(i) && i.pasta === "B").length, 2);
    // desfazer: o marcador some e o item fica solto
    const desfeita = trocarPasta(itens, "A", undefined, tem);
    assert.deepEqual(pastasDe(desfeita), ["B"]);
    assert.equal(desfeita.length, 4);
    assert.equal(desfeita.find((i) => tem(i) && (i.url ?? i.arquivo) === "2").pasta, undefined);
    // desfazer pasta vazia
    assert.deepEqual(trocarPasta([{ pasta: "V" }, fazer("1")], "V", undefined, tem), [fazer("1")]);
  });
}

test("nomePastaOk: igual ao Rust", () => {
  for (const ok of ["Sessão 3", "a", "x".repeat(80), "Cena: o chefão!", "é".repeat(80)]) assert.equal(nomePastaOk(ok), true, ok);
  for (const ruim of ["", "x".repeat(81), "a/b", "a\b", "linha\nnova", "tab\t", null, undefined, 3]) assert.equal(nomePastaOk(ruim), false, String(ruim));
});
