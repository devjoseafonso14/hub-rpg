import { test } from "node:test";
import assert from "node:assert/strict";
import { calcular, lerCampos, numerosDaFicha } from "./campos.js";
import { acharEfeitos, compilar, erroDoPadrao, ligados, padroesDoTexto, somarDados, MAX } from "./efeitos.js";
import { alternarEfeito, definirBonus, doDisco, limparOrfaos, mexer, praDisco, vazio } from "./estado.js";

const P1 = "Aumenta {campo} em +{n}";
const P2 = "Aumenta o dano em +{dado} do mesmo tipo da {campo}";
const achar = (cab, padroes = [P1, P2]) => {
  const campos = lerCampos(cab);
  return { campos, ...acharEfeitos(campos, compilar(padroes)) };
};
const valor = (campos, efeitos, c, estado = null) => calcular(campos, estado, efeitos).get(c);

test("DEFESA 12 + 'Aumenta a DEFESA em +2' = 14; a ficha diz 12", () => {
  const { campos, efeitos, avisos } = achar({ DEFESA: 12, habilidades: ["Pele de Pedra: aumenta a DEFESA em +2"] });
  assert.equal(efeitos.length, 1);
  assert.equal(avisos.length, 0);
  assert.equal(efeitos[0].alvo, "DEFESA");
  const r = valor(campos, efeitos, "DEFESA");
  assert.equal(r.valor, 14);
  assert.equal(r.ficha, 12);
  assert.equal(r.atual, 12);
  assert.equal(r.efeito, 2);
});

test("dano 1d6+2 + '+1d do mesmo tipo da arma x' = 2d6+2; a rolagem usa as partes", () => {
  const { campos, efeitos } = achar({ "arma x": { dano: "1d6+2", rolar: "dano" }, habilidades: ["Aumenta o dano em +1d do mesmo tipo da arma x."] });
  assert.equal(efeitos.length, 1);
  assert.deepEqual(efeitos[0].dado, { sinal: 1, n: 1, m: 6 });
  assert.equal(valor(campos, efeitos, "arma x.dano").texto, "2d6+2");
  // sem efeito fica igual a antes
  assert.equal(valor(campos, [], "arma x.dano").texto, "1d6+2");
});

test("dados: lado do 1º dado, lado diferente à parte, sinal diferente não junta, teto 100", () => {
  assert.deepEqual(somarDados([{ sinal: 1, dado: { n: 1, m: 6 } }, { sinal: 1, numero: 2 }], [{ sinal: 1, n: 1, m: 8 }]).map((p) => p.dado ?? p.numero), [
    { n: 1, m: 6 },
    { n: 1, m: 8 },
    2,
  ]);
  assert.equal(somarDados([{ sinal: 1, dado: { n: 1, m: 6 } }], [{ sinal: -1, n: 1, m: 6 }]).length, 2);
  assert.equal(somarDados([{ sinal: 1, dado: { n: 99, m: 6 } }], [{ sinal: 1, n: 5, m: 6 }])[0].dado.n, 100);
  const { efeitos } = achar({ "arma x": { dano: "2d6+1d8", rolar: "dano" }, h: ["Aumenta o dano em +1d do mesmo tipo da arma x"] });
  assert.equal(efeitos[0].dado.m, 6);
  const { campos: c2, efeitos: e2 } = achar({ "arma x": { dano: "1d6", rolar: "dano" }, h: ["Aumenta o dano em +1d8 do mesmo tipo da arma x"] });
  assert.equal(valor(c2, e2, "arma x.dano").texto, "1d6+1d8");
});

test("alvo sem dado pra copiar o tipo = aviso e nada muda", () => {
  const { campos, efeitos, avisos } = achar({ "arma x": { dano: "2+força", rolar: "dano" }, força: 3, h: ["Aumenta o dano em +1d do mesmo tipo da arma x"] });
  assert.equal(efeitos.length, 0);
  assert.equal(avisos.length, 1);
  assert.equal(campos.porCaminho.get("arma x").rolar, undefined); // "2+força" é conta, não dado: o grupo não rola
});

test("conta que usa campo com efeito sobe uma vez só; efeito direto na conta também", () => {
  const { campos, efeitos } = achar({ forca: 3, ataque: "3+forca", h: ["aumenta a forca em +2"] });
  assert.equal(valor(campos, efeitos, "forca").valor, 5);
  assert.equal(valor(campos, efeitos, "ataque").valor, 8);
  assert.equal(valor(campos, efeitos, "ataque").ficha, 6);
  const d = achar({ forca: 3, ataque: "3+forca", h: ["aumenta o ataque em +2"] });
  assert.equal(valor(d.campos, d.efeitos, "ataque").valor, 8);
  assert.equal(valor(d.campos, d.efeitos, "forca").valor, 3);
});

test("efeito + bônus na hora no mesmo campo; dois efeitos somam e cada um desliga sozinho", () => {
  const { campos, efeitos } = achar({ DEFESA: 12, h: ["aumenta a DEFESA em +2", "Aumenta DEFESA em +3"] });
  assert.equal(efeitos.length, 2);
  assert.notEqual(efeitos[0].id, efeitos[1].id);
  const e = definirBonus(vazio(), "DEFESA", 1);
  assert.equal(valor(campos, efeitos, "DEFESA", e).valor, 18);
  const sem = ligados(efeitos, [efeitos[0].id]);
  assert.equal(valor(campos, sem, "DEFESA", e).valor, 16);
  assert.equal(valor(campos, sem, "DEFESA", e).atual, 12); // o efeito não entra no atual
});

test("a mesma frase em duas listas = 2 efeitos", () => {
  const { efeitos } = achar({ DEFESA: 10, a: ["aumenta a DEFESA em +2"], b: ["aumenta a DEFESA em +2"] });
  assert.equal(efeitos.length, 2);
});

test("valor fixo recebe efeito; recurso só no máximo", () => {
  const f = achar({ DEFESA: 12, valores: ["DEFESA"], h: ["aumenta a DEFESA em +2"] });
  assert.equal(f.campos.porCaminho.get("DEFESA").tipo, "valor");
  assert.equal(valor(f.campos, f.efeitos, "DEFESA").valor, 14);
  const r = achar({ pv: "9/16", h: ["aumenta o pv em +4"] });
  const v = valor(r.campos, r.efeitos, "pv");
  assert.equal(v.max, 20);
  assert.equal(v.atual, 9);
  assert.equal(v.maxFicha, 16);
});

test("negativo, vírgula, maiúscula e acento", () => {
  const { campos, efeitos } = achar({ Esquiva: 5 }, ["Reduz {campo} em -{n}", "Aumenta {campo} em +{n}"]);
  assert.equal(efeitos.length, 0);
  const a = achar({ Esquiva: 5, h: ["REDUZ a ESQUIVA em -1,5", "AUMENTA a ésquiva em +1"] }, ["Reduz {campo} em -{n}", "Aumenta {campo} em +{n}"]);
  assert.deepEqual(a.efeitos.map((e) => e.n), [-1.5, 1]);
  assert.equal(valor(a.campos, a.efeitos, "Esquiva").valor, 4.5);
  assert.ok(campos);
});

test("inexistente, ambíguo e tipo que não serve = aviso, nada muda", () => {
  const a = achar({ PV: 3, h: ["aumenta a DEFESA em +2"] });
  assert.equal(a.efeitos.length, 0);
  assert.match(a.avisos[0].motivo, /não existe/);
  const b = achar({ "arma 1": { carga: 1 }, "arma 2": { carga: 2 }, h: ["aumenta a carga em +1"] });
  assert.equal(b.efeitos.length, 0);
  assert.match(b.avisos[0].motivo, /mais de um/);
  const c = achar({ nome: "Zé", h: ["aumenta o nome em +1"] });
  assert.equal(c.efeitos.length, 0);
  assert.match(c.avisos[0].motivo, /não serve/);
  // pelo caminho não é ambíguo
  const d = achar({ "arma 1": { carga: 1 }, "arma 2": { carga: 2 }, h: ["aumenta arma 1.carga em +1"] });
  assert.equal(d.efeitos[0]?.alvo, "arma 1.carga");
});

test("padrão mal escrito é ignorado e nunca vira regex crua", () => {
  for (const p of ["", "   ", "Aumenta em +{n}", "Aumenta {campo} em +", "{campo} {n}", "Aumenta {campo} {x} em {n}", "Aumenta {campo em {n}", "a".repeat(201) + "{campo}{n}"]) {
    assert.ok(erroDoPadrao(p), p);
  }
  assert.equal(compilar(["Aumenta {campo} em {n}", ".*", "(", "Aumenta {campo} em {n} {"]).length, 1);
  // caracteres especiais no texto fixo valem como texto
  const { efeitos } = achar({ DEF: 1, h: ["(x) DEF.+ 2", "(x) DEFxx 2"] }, ["(x) {campo}.+ {n}"]);
  assert.equal(efeitos.length, 1);
  assert.equal(padroesDoTexto("Aumenta {campo} em +{n}\n\nruim").erros.length, 1);
  assert.deepEqual(padroesDoTexto(" Aumenta {campo} em +{n} \n").dados, { versao: 1, padroes: ["Aumenta {campo} em +{n}"] });
});

test("{campo} no fim para na pontuação", () => {
  const { efeitos, avisos } = achar({ "arma x": { dano: "1d6", rolar: "dano" }, força: 2, h: ["Aumenta o dano em +1d do mesmo tipo da arma x. Aumenta a força em +1"] });
  assert.equal(avisos.length, 0);
  assert.deepEqual(efeitos.map((e) => e.alvo), ["força", "arma x.dano"]);
});

test("número grudado num dado não vira efeito de número", () => {
  const { efeitos, avisos } = achar({ "arma x": { dano: "1d6", rolar: "dano" }, dano: 1, h: ["Aumenta o dano em +1d do mesmo tipo da arma x"] });
  assert.equal(efeitos.length, 1);
  assert.ok(efeitos[0].dado);
  assert.equal(avisos.length, 0);
});

test("limites: 10 por item, 200 no total, rápido com 300 itens e texto enorme", () => {
  const um = achar({ D: 1, h: [Array.from({ length: 30 }, () => "aumenta D em +1").join(" ")] });
  assert.equal(um.efeitos.length, MAX.porItem);
  const itens = Array.from({ length: 300 }, (_, i) => `aumenta D em +${i + 1}`);
  const t0 = performance.now();
  const muitos = achar({ D: 1, h: itens.slice(0, 50), g: itens.slice(50, 100), k: itens.slice(100, 150), m: itens.slice(150, 200), n: itens.slice(200, 250), o: itens.slice(250) });
  assert.equal(muitos.efeitos.length, MAX.total);
  const grande = achar({ D: 1, t: "x".repeat(100000) + "aumenta D em +1" });
  assert.equal(grande.efeitos.length, 0);
  const ruim = acharEfeitos(lerCampos({ D: 1, h: Array.from({ length: 50 }, () => "aumenta ".repeat(25)) }), compilar([P1, P2]));
  assert.equal(ruim.efeitos.length, 0);
  assert.ok(performance.now() - t0 < 200, `${performance.now() - t0} ms`);
});

test("ficha sem padrões = igual a hoje", () => {
  const cab = { DEFESA: 12, pv: "9/16", ataque: "3+DEFESA", "arma x": { dano: "1d6+2", rolar: "dano" }, h: ["aumenta a DEFESA em +2"] };
  const campos = lerCampos(cab);
  assert.deepEqual(acharEfeitos(campos, compilar([])), { efeitos: [], avisos: [] });
  assert.deepEqual([...calcular(campos, null, [])], [...calcular(campos, null)]);
  assert.deepEqual(numerosDaFicha(campos, null, []), numerosDaFicha(campos));
});

test("estado: desligados ida e volta, limites, órfãos e estado antigo", () => {
  assert.deepEqual(praDisco(vazio()), { versao: 2, campos: {}, condicoes: [], notas: "" });
  assert.deepEqual(doDisco({ versao: 2, campos: {}, condicoes: [], notas: "" }).desligados, []);
  let e = alternarEfeito(vazio(), "h[0]|x", false);
  e = alternarEfeito(e, "h[0]|x", false);
  assert.deepEqual(praDisco(e).desligados, ["h[0]|x"]);
  assert.deepEqual(doDisco(praDisco(e)).desligados, ["h[0]|x"]);
  assert.deepEqual(alternarEfeito(e, "h[0]|x", true).desligados, []);
  assert.equal(alternarEfeito(vazio(), "a".repeat(201), false).desligados.length, 0);
  for (let i = 0; i < 120; i++) e = alternarEfeito(e, `i${i}`, false);
  assert.equal(e.desligados.length, 100);
  assert.deepEqual(limparOrfaos(alternarEfeito(vazio(), "velho", false), ["novo"]).desligados, []);
  assert.deepEqual(doDisco({ versao: 2, campos: {}, condicoes: [], notas: "", desligados: [1, "", "ok", "ok"] }).desligados, ["ok"]);
  // o resto do estado segue igual
  const m = mexer(vazio(), "pv", 10, -1);
  assert.deepEqual(praDisco(m).campos, { pv: { atual: 9, base: 10 } });
});
