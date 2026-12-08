// Testes da fila de imagens da live e da troca entre fundos (node --test, sem navegador).
import assert from "node:assert/strict";
import { test } from "node:test";
import { TROCA_PADRAO, chave, classeDaTroca, completar, deveEsperar, dominioDoLink, extensaoDoLink, grupoDe, imagensDa, linkDeMidia, nomeDoLink, normalizarTroca, textoDaTroca, trocaDoItem, vizinha } from "./fila.js";

const corte = { tipo: "corte", tempo: 0, esperar: false };
const misturar = (tempo) => ({ tipo: "misturar", tempo, esperar: false });

test("completar: transicao antiga vira troca", () => {
  assert.deepEqual(completar({ transicao: 0 }).troca, corte);
  assert.deepEqual(completar({ transicao: 1 }).troca, misturar(1));
  assert.deepEqual(completar({ transicao: 3 }).troca, misturar(3));
  assert.deepEqual(completar({}).troca, misturar(1)); // ausente = suave
  assert.equal("transicao" in completar({ transicao: 3 }), false);
  assert.deepEqual(completar({ transicao: 0, troca: { tipo: "escurecer", tempo: 2 } }).troca, { tipo: "escurecer", tempo: 2, esperar: false });
});

test("completar: fila de textos, mesa sem fila, vazia e estragada", () => {
  assert.deepEqual(completar({ fila: ["a.png", "b.mp4"] }).fila, [{ arquivo: "a.png" }, { arquivo: "b.mp4" }]);
  assert.deepEqual(completar({ fundo: "a.png" }).fila, [{ arquivo: "a.png" }]); // antes da fila
  assert.deepEqual(completar({ fundo: "a.png", fila: [] }).fila, []);
  for (const m of [null, undefined, {}, [], "x", { fila: "x" }, { fila: null }]) {
    const c = completar(m);
    assert.deepEqual(c.fila, []);
    assert.deepEqual(c.troca, TROCA_PADRAO);
    assert.equal(c.versao, 1);
  }
});

test("completar: descarta item lixo e mantém campos do item", () => {
  const fila = [1, null, [], {}, { arquivo: 3 }, { pasta: 2 }, { arquivo: 3, pasta: "x" }, "a.png", { arquivo: "b.png", troca: corte, pasta: "Cena", extra: 1 }, { pasta: "Vazia" }, { url: "https://x/" }];
  assert.deepEqual(completar({ fila }).fila, [
    { arquivo: "a.png" },
    { arquivo: "b.png", troca: corte, pasta: "Cena", extra: 1 },
    { pasta: "Vazia" },
    { url: "https://x/" },
  ]);
});

test("completar é idempotente", () => {
  for (const m of [{ transicao: 3, fila: ["a.png", 5, { arquivo: "b.png" }], fundo: "a.png", listas: [{ id: 1 }] }, {}, { fundo: "x.png" }]) {
    const uma = completar(m);
    assert.deepEqual(completar(uma), uma);
    assert.deepEqual(completar(JSON.parse(JSON.stringify(uma))), uma);
  }
});

test("normalizarTroca: sempre válida", () => {
  for (const t of [undefined, null, 3, "misturar", [], { tipo: "Misturar" }, { tipo: "deslizar", tempo: 1 }]) {
    assert.equal(normalizarTroca(t).tipo, "misturar");
  }
  assert.equal(normalizarTroca({ tempo: NaN }).tempo, 1);
  assert.equal(normalizarTroca({ tempo: "2" }).tempo, 1);
  assert.equal(normalizarTroca({ tempo: -1 }).tempo, 0);
  assert.equal(normalizarTroca({ tempo: 99 }).tempo, 10);
  assert.equal(normalizarTroca({ tempo: Infinity }).tempo, 1);
  assert.equal(normalizarTroca({ esperar: "sim" }).esperar, false);
  assert.equal(normalizarTroca({ esperar: true }).esperar, true);
});

test("chave e trocaDoItem", () => {
  assert.equal(chave({ arquivo: "a.png" }), "a.png");
  assert.equal(chave({ url: "https://x/" }), "https://x/");
  assert.equal(chave({ pasta: "P" }), null);
  assert.equal(chave(undefined), null);
  const padrao = { tipo: "escurecer", tempo: 2, esperar: true };
  assert.deepEqual(trocaDoItem({ arquivo: "a" }, padrao), padrao);
  assert.deepEqual(trocaDoItem({ arquivo: "a", troca: corte }, padrao), corte);
  assert.deepEqual(trocaDoItem(undefined, undefined), TROCA_PADRAO);
});

test("deveEsperar: só com esperar e vídeo em cima", () => {
  assert.equal(deveEsperar({ esperar: true }, true), true);
  assert.equal(deveEsperar({ esperar: true }, false), false);
  assert.equal(deveEsperar({ esperar: false }, true), false);
  assert.equal(deveEsperar(undefined, true), false);
});

test("classeDaTroca e textoDaTroca", () => {
  assert.deepEqual(classeDaTroca(misturar(2)), { classe: "live-pronta", duracao: 2 });
  assert.deepEqual(classeDaTroca({ tipo: "escurecer", tempo: 0.5 }), { classe: "live-escurece", duracao: 0.5 });
  assert.deepEqual(classeDaTroca({ tipo: "corte", tempo: 5 }), { classe: "live-pronta", duracao: 0 });
  assert.deepEqual(classeDaTroca(null), { classe: "live-pronta", duracao: 1 });
  assert.equal(textoDaTroca(misturar(1)), "misturar, 1 s");
  assert.equal(textoDaTroca({ tipo: "escurecer", tempo: 1.5 }), "escurecer e clarear, 1,5 s");
  assert.equal(textoDaTroca(corte), "corte seco");
});

test("completar: arquivo nulo conta como ausente e chave repetida fica uma só", () => {
  assert.deepEqual(completar({ fila: [{ arquivo: null, pasta: "Nula" }, { arquivo: "c.png", url: null }, { arquivo: null }] }).fila, [
    { pasta: "Nula" },
    { arquivo: "c.png" },
  ]);
  const fila = completar({ fila: ["a.png", { arquivo: "a.png", pasta: "P" }, { pasta: "V" }, { pasta: "V" }, "b.png", "b.png"] }).fila;
  assert.deepEqual(fila, [{ arquivo: "a.png" }, { pasta: "V" }, { pasta: "V" }, { arquivo: "b.png" }]);
});

test("trocaDoItem: ajuste próprio estragado cai no padrão da mesa", () => {
  const padrao = { tipo: "escurecer", tempo: 2, esperar: true };
  for (const troca of [null, "corte", 3, []]) assert.deepEqual(trocaDoItem({ arquivo: "a", troca }, padrao), padrao);
});

const fila3 = [
  { arquivo: "s1" },
  { pasta: "Vazia" },
  { arquivo: "a1", pasta: "A" },
  { arquivo: "s2" },
  { arquivo: "a2", pasta: "A" },
  { arquivo: "b1", pasta: "B" },
];

test("imagensDa pula as pastas vazias", () => {
  assert.deepEqual(imagensDa(fila3).map(chave), ["s1", "a1", "s2", "a2", "b1"]);
  assert.deepEqual(imagensDa([{ pasta: "V" }]), []);
});

test("vizinha: anda dentro da pasta da imagem na tela", () => {
  assert.equal(vizinha(fila3, "a1", 1), "a2");
  assert.equal(vizinha(fila3, "a2", 1), "a1"); // dá a volta
  assert.equal(vizinha(fila3, "a1", -1), "a2");
  assert.equal(vizinha(fila3, "s1", 1), "s2"); // soltas andam entre as soltas
  assert.equal(vizinha(fila3, "s2", -1), "s1");
  assert.equal(vizinha(fila3, "b1", 1), null); // pasta com uma só: não anda
  assert.deepEqual(grupoDe(fila3, "b1").map(chave), ["b1"]);
  // fundo fora da fila (ou nenhum): começa pela primeira das soltas
  assert.equal(vizinha(fila3, "sumiu.png", 1), "s1");
  assert.equal(vizinha(fila3, null, -1), "s1");
  // sem soltas: a primeira pasta da lista (a ordem das pastas é a da primeira aparição)
  const semSoltas = [{ pasta: "B" }, { arquivo: "a1", pasta: "A" }, { arquivo: "b1", pasta: "B" }];
  assert.equal(vizinha(semSoltas, null, 1), "b1");
  assert.equal(vizinha([], null, 1), null);
  assert.equal(vizinha([{ pasta: "V" }], null, 1), null);
  // uma imagem e uma pasta vazia: nada de setas
  assert.equal(grupoDe([{ arquivo: "x" }, { pasta: "V" }], "x").length, 1);
});

// A mesma lista de `ler_url_midia_mesma_lista_do_front` (pacote.rs).
test("linkDeMidia: só https, sem senha, sem rede de casa", () => {
  for (const bom of ["https://a.com/x.png", "https://a.com/x.png?token=1&b=2", "https://cdn.exemplo.com.br/v/rio.mp4"]) {
    assert.equal(linkDeMidia(bom), bom, bom);
  }
  assert.equal(linkDeMidia("https://AÇÃO.com/x.png"), "https://xn--ao-siap.com/x.png");
  const ruins = [
    "http://a.com/x.png", "data:image/png;base64,AAAA", "file:///C:/x.png", "javascript:alert(1)",
    "blob:https://a.com/1", "//a.com/x", "https://user:senha@a.com/", "https://user@a.com/", "", "   ",
    `https://a.com/${"x".repeat(2000)}`, "https://a.com/x y.png", "https://a.com/x\ny.png", "https://localhost/",
    "https://x.localhost/", "https://192.168.0.1/", "https://127.0.0.1/", "https://10.0.0.5/x.png",
    "https://169.254.1.1/", "https://[::1]/", "https://[fe80::1]/", "https://[::ffff:192.168.0.1]/",
    "https://0x7f000001/", "https://0.0.0.0/", "https://localhost./x.png", "ftp://a.com/x.png",
    "https://nas/x.png", "https://nas./x.png", "https://tv.local/x.png", "https://pc.lan/x.png",
    "https://a.home.arpa/x.png", "https://b.internal/x.png",
    null, 5,
  ];
  for (const ruim of ruins) assert.equal(linkDeMidia(ruim), null, String(ruim));
  assert.equal(linkDeMidia("https://172.15.0.1/x.png"), "https://172.15.0.1/x.png"); // fora do 172.16/12
});

test("nome, domínio e extensão do link", () => {
  assert.equal(nomeDoLink("https://a.com/fotos/Ca%C3%A7a.png?token=9"), "Caça.png");
  assert.equal(nomeDoLink("https://www.a.com/"), "www.a.com");
  assert.equal(dominioDoLink("https://www.a.com/x.png"), "a.com");
  assert.equal(extensaoDoLink("https://a.com/v/Rio.MP4?x=1.png"), "mp4");
  assert.equal(extensaoDoLink("https://a.com/imagem"), "");
  assert.equal(chave({ url: "https://a.com/x.png" }), "https://a.com/x.png");
});
