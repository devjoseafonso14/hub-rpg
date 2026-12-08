// Testes da abertura da live (node --test, sem navegador).
import assert from "node:assert/strict";
import { test } from "node:test";
import { completar, ehVideoChave, fimDaAbertura, normalizarAbertura, primeiroFundo } from "./fila.js";

test("completar: mesa sem abertura fica com null; abertura estragada vira null", () => {
  assert.equal(completar({}).abertura, null);
  for (const a of [null, "x", [], {}, { fundo: {} }, { fundo: 3 }, { fundo: { pasta: "P" } }]) {
    assert.equal(completar({ abertura: a }).abertura, null);
  }
});

test("normalizarAbertura: preenche e prende os campos; é idempotente", () => {
  const a = normalizarAbertura({ fundo: "abre.mp4", som: "", volume: 300, segundos: -5, somDoVideo: "sim", lixo: 1 });
  assert.deepEqual(a, { fundo: { arquivo: "abre.mp4" }, som: null, volume: 100, somDoVideo: false, segundos: 1 });
  assert.deepEqual(normalizarAbertura(a), a);
  const b = normalizarAbertura({ fundo: { url: "https://a.com/x.png", troca: { tipo: "corte" }, pasta: "P" }, som: "m.mp3" });
  assert.deepEqual(b, { fundo: { url: "https://a.com/x.png", troca: { tipo: "corte" } }, som: "m.mp3", volume: 70, somDoVideo: false, segundos: 10 });
  assert.deepEqual(completar(completar({ abertura: b })).abertura, b);
});

test("fimDaAbertura: vídeo, imagem com música, imagem sem música", () => {
  assert.equal(fimDaAbertura({ fundo: { arquivo: "a/Abre.MP4" }, som: "m.mp3" }), "video");
  assert.equal(fimDaAbertura({ fundo: { url: "https://a.com/v.webm?x=1" }, som: null }), "video");
  assert.equal(fimDaAbertura({ fundo: { arquivo: "capa.png" }, som: "m.mp3" }), "som");
  assert.equal(fimDaAbertura({ fundo: { url: "https://a.com/imagem" }, som: null }), "tempo");
  assert.equal(ehVideoChave("pasta.mp4/capa.png"), false);
});

test("primeiroFundo: soltas antes das pastas, pula pasta vazia, aceita link", () => {
  assert.equal(primeiroFundo([]), null);
  assert.equal(primeiroFundo([{ pasta: "Vazia" }]), null);
  assert.deepEqual(primeiroFundo([{ arquivo: "a.png", pasta: "P" }, { url: "https://a.com/x.png" }]), { url: "https://a.com/x.png" });
  assert.deepEqual(
    primeiroFundo([{ pasta: "Vazia" }, { arquivo: "b.png", pasta: "Q" }, { arquivo: "c.png", pasta: "Vazia" }]),
    { arquivo: "c.png", pasta: "Vazia" }, // a ordem das pastas é a da primeira aparição
  );
});
