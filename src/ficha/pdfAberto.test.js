import assert from "node:assert/strict";
import { test } from "node:test";
import { CANCELADO, criarAbridor, criarFila, pertoDaTela } from "./pdfAberto.js";

/** Abridor falso: conta aberturas e fechamentos; `falhar` faz a próxima abertura dar erro. */
function falso() {
  const conta = { abriu: 0, fechou: 0, falhar: false };
  const abridor = criarAbridor(async (rpg, arquivo) => {
    conta.abriu++;
    if (conta.falhar) throw new Error("quebrado");
    return { doc: { arquivo }, fechar: () => conta.fechou++ };
  });
  return { conta, abridor };
}
const rodar = () => new Promise((r) => setImmediate(r));

test("pdfAberto: o mesmo arquivo abre uma vez e fecha quando o último solta", async () => {
  const { conta, abridor } = falso();
  const a = abridor.usar("R", "f.pdf", 1);
  const b = abridor.usar("R", "f.pdf", 1); // antes da 1ª terminar: mesma promessa
  assert.equal(a.promessa, b.promessa);
  assert.deepEqual(await a.promessa, { arquivo: "f.pdf" });
  assert.equal(conta.abriu, 1);
  a.soltar();
  a.soltar(); // soltar a mais não derruba o de b
  await rodar();
  assert.equal(conta.fechou, 0);
  assert.equal(abridor.abertos(), 1);
  b.soltar();
  await rodar();
  assert.equal(conta.fechou, 1);
  assert.equal(abridor.abertos(), 0);
});

test("pdfAberto: abrir, soltar e abrir de novo reabre (StrictMode); versão nova é outro documento", async () => {
  const { conta, abridor } = falso();
  const a = abridor.usar("R", "f.pdf", 1);
  a.soltar();
  const b = abridor.usar("R", "f.pdf", 1);
  await b.promessa;
  await rodar();
  assert.equal(conta.abriu, 2);
  assert.equal(conta.fechou, 1, "só o primeiro fechou");
  const c = abridor.usar("R", "f.pdf", 2);
  await c.promessa;
  assert.equal(conta.abriu, 3);
  b.soltar();
  await rodar();
  assert.equal(conta.fechou, 2, "a versão velha fecha quando ninguém mais usa");
  c.soltar();
  await rodar();
  assert.equal(conta.fechou, 3);
});

test("pdfAberto: falha ao abrir chega a todos e não fica guardada", async () => {
  const { conta, abridor } = falso();
  conta.falhar = true;
  const a = abridor.usar("R", "f.pdf", 1);
  const b = abridor.usar("R", "f.pdf", 1);
  await assert.rejects(a.promessa, /quebrado/);
  await assert.rejects(b.promessa, /quebrado/);
  assert.equal(abridor.abertos(), 0);
  a.soltar();
  b.soltar();
  conta.falhar = false;
  const c = abridor.usar("R", "f.pdf", 1);
  await c.promessa;
  assert.equal(conta.abriu, 2);
  c.soltar();
});

test("fila: uma tarefa por vez, na ordem; cancelada antes da vez nem roda", async () => {
  const fila = criarFila();
  const log = [];
  let soltar;
  const espera = new Promise((r) => (soltar = r));
  const a = fila.vez(async () => {
    log.push("a começa");
    await espera;
    log.push("a acaba");
    return "a";
  });
  const b = fila.vez(async () => log.push("b"));
  const c = fila.vez(async (cancelado) => (cancelado() ? "parou" : "c"));
  b.cancelar();
  await rodar();
  assert.deepEqual(log, ["a começa"]);
  soltar();
  assert.equal(await a.promessa, "a");
  await assert.rejects(b.promessa, new RegExp(CANCELADO));
  assert.equal(await c.promessa, "c");
  assert.deepEqual(log, ["a começa", "a acaba"]);
});

test("fila: uma tarefa que falha não trava as próximas", async () => {
  const fila = criarFila();
  const a = fila.vez(async () => {
    throw new Error("x");
  });
  const b = fila.vez(async () => "b");
  await assert.rejects(a.promessa, /x/);
  assert.equal(await b.promessa, "b");
});

test("perto da tela: entra a uma tela, sai a duas, entre as duas fica como estava", () => {
  assert.equal(pertoDaTela(false, true, true), true);
  assert.equal(pertoDaTela(true, false, true), true);
  assert.equal(pertoDaTela(false, false, true), false);
  assert.equal(pertoDaTela(true, false, false), false);
});
