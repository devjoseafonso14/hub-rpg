// Ficha modular (fase A): o cabeçalho de uma ficha .md vira uma árvore de campos. O tipo vem do
// jeito do valor, nunca do nome (nada aqui sabe de um RPG):
//   grupo (objeto) · lista (- itens) · numero (6, "1%", "12 kg") · recurso (9/16, 9/10+res)
//   formula (3+agilidade) · dados (1d4+força) · texto (o resto)
// O caminho de um campo é o nome dos pais e o dele juntados por "." (`arma esquerda.carga`), montado
// andando no objeto (nunca dividido por "."). Funções puras (node --test).
import { comoNumero, LIMITES } from "./numeros.js";
import { bonusDe, valorDe } from "./estado.js";
import { somarDados } from "./efeitos.js";

export const LIM = { niveis: 3, itens: 50, item: 200, texto: 400, expressao: 200, dadosN: 100, dadosM: 1000 };

/**
 * Chaves do cabeçalho que o HUB usa: `ordem` (a sidebar) e `molde` (o molde da ficha, fase B) no 1º
 * nível, `rolar` dentro de grupo.
 */
const DO_HUB_RAIZ = new Set(["ordem", "molde", "valores"]);
export const CHAVE_ROLAR = "rolar";
/** Fase D: `valores: [força, ...]` no 1º nível marca os números fixos (sem −/+ em jogo). */
export const CHAVE_VALORES = "valores";

/** Nome pra comparar: sem acento, sem maiúscula, espaços simples. */
export const normalizar = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

const cortar = (t, max) => Array.from(t).slice(0, max).join("");
export const formatar = (n) => String(n).replace(".", ",");
const arred = (n) => {
  const r = Math.round(n * 1e6) / 1e6;
  const l = Math.max(-LIMITES.valor, Math.min(LIMITES.valor, r));
  return l === 0 ? 0 : l;
};

const NOME_NA_CONTA = /^[\p{L}\p{N}_ .'’]+$/u;
const UNIDADE = /^([+-]?\d+(?:\.\d+)?)\s*([\p{L}%°º$€£][\p{L}%°º$€£ ]{0,7})$/u;

function lerTermo(t) {
  if (!t) return null;
  const n = comoNumero(t);
  if (n !== null) return { numero: n };
  const d = /^(\d*)d(\d+)$/i.exec(t);
  if (d) {
    const qtd = d[1] === "" ? 1 : Number(d[1]);
    const faces = Number(d[2]);
    if (qtd < 1 || qtd > LIM.dadosN || faces < 1 || faces > LIM.dadosM) return null;
    return { dado: { n: qtd, m: faces } };
  }
  if (/\p{L}/u.test(t) && NOME_NA_CONTA.test(t)) return { nome: t };
  return null;
}

/** Conta com `+`/`-`: [{ sinal, numero | dado | nome }] ou null. Lida por um laço simples (sem eval). */
export function lerExpressao(texto) {
  if (typeof texto !== "string") return null;
  const s = texto.trim();
  if (!s || s.length > LIM.expressao) return null;
  const termos = [];
  let sinal = 1;
  let ini = 0;
  if (s[0] === "+" || s[0] === "-") {
    sinal = s[0] === "-" ? -1 : 1;
    ini = 1;
  }
  for (let i = ini; i <= s.length; i++) {
    const ch = s[i];
    if (i < s.length && ch !== "+" && ch !== "-") continue;
    const termo = lerTermo(s.slice(ini, i).trim());
    if (!termo) return null;
    termos.push({ sinal, ...termo });
    if (i < s.length) {
      sinal = ch === "-" ? -1 : 1;
      ini = i + 1;
    }
  }
  return termos;
}

/** Tipo de um valor que não é grupo nem lista. */
export function classificar(v) {
  const n = comoNumero(v);
  if (n !== null) return { tipo: "numero", valor: n };
  if (typeof v !== "string") return { tipo: "texto", texto: v === null || v === undefined ? "" : cortar(String(v), LIM.texto) };
  const s = v.trim();
  const texto = { tipo: "texto", texto: cortar(s, LIM.texto) };
  if (s.length > LIM.expressao) return texto;
  const u = UNIDADE.exec(s);
  if (u && u[2].trim()) {
    const valor = comoNumero(u[1]);
    return valor === null ? texto : { tipo: "numero", valor, unidade: u[2].trim() };
  }
  const barra = s.indexOf("/");
  if (barra > 0) {
    const atual = comoNumero(s.slice(0, barra).trim());
    const resto = s.slice(barra + 1).trim();
    if (atual === null) return texto;
    const maxNumero = comoNumero(resto);
    if (maxNumero !== null) return maxNumero < 0 ? texto : { tipo: "recurso", atual, maxNumero };
    const termos = lerExpressao(resto);
    if (!termos || termos.some((t) => t.dado)) return texto;
    return { tipo: "recurso", atual, maxTermos: termos };
  }
  const termos = lerExpressao(s);
  if (!termos) return texto;
  if (termos.some((t) => t.dado)) return { tipo: "dados", termos };
  // conta precisa de um operador e de um nome; "Pistola" ou "Arco-íris" sem nome achado ficam texto
  if (termos.length >= 2 && termos.some((t) => t.nome)) return { tipo: "formula", termos };
  return texto;
}

function lerLista(arr) {
  const itens = [];
  for (const x of arr) {
    if (itens.length === LIM.itens) break;
    if (x === null || x === undefined) itens.push("");
    else if (typeof x === "object") itens.push("…");
    else itens.push(cortar(String(x), LIM.item));
  }
  return { tipo: "lista", itens, mais: Math.max(0, arr.length - LIM.itens) };
}

const ehObjeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const nomeValido = (k) => k.trim() !== "" && Array.from(k).length <= LIMITES.nome;
const usaveis = new Set(["numero", "formula", "valor"]); // o que pode entrar numa conta

/**
 * Lê o cabeçalho. `caminhos` = caminhos na ordem escrita (`caminhos` do read_file), `ordem` = as
 * chaves do 1º nível (`ordem` do read_file, pra quando não vier `caminhos`); o resto vai pro fim.
 * → { arvore: [nó], lista: [nó que não é grupo], porCaminho: Map, cortados, avisos: [texto] }
 * nó: { caminho, nome, pai, nivel, tipo, bruto, ... } (grupo: filhos, rolar; lista: itens;
 * numero: valor, unidade; recurso: atual, maxNumero | maxTermos; formula/dados: termos; texto: texto, aviso)
 */
export function lerCampos(cabecalho, caminhos = [], ordem = []) {
  const porCaminho = new Map();
  const lista = [];
  const avisos = [];
  let cortados = false;
  const pos = new Map((Array.isArray(caminhos) ? caminhos : []).map((k, i) => [k, i]));
  const posRaiz = new Map((Array.isArray(ordem) ? ordem : []).map((k, i) => [k, i]));

  function ler(obj, pai, nivel) {
    const entradas = Object.entries(obj)
      .map(([k, v], i) => {
        const caminho = pai ? `${pai}.${k}` : k;
        const p = pos.get(caminho) ?? (!pai && posRaiz.has(k) ? 1e6 + posRaiz.get(k) : 2e6 + i);
        return { k, v, caminho, p };
      })
      .sort((a, b) => a.p - b.p);
    const nos = [];
    let rolar;
    for (const { k, v, caminho } of entradas) {
      if (!pai && DO_HUB_RAIZ.has(k)) continue;
      if (pai && k === CHAVE_ROLAR) {
        if (typeof v === "string") rolar = v;
        continue;
      }
      if (!nomeValido(k) || Array.from(caminho).length > LIMITES.caminho) continue;
      if (porCaminho.has(caminho)) {
        avisos.push(`"${caminho}" aparece duas vezes (com e sem grupo): a segunda ficou de fora`);
        continue;
      }
      if (porCaminho.size >= LIMITES.campos) {
        cortados = true;
        break;
      }
      const base = { caminho, nome: k, pai, nivel, bruto: v };
      let no;
      if (ehObjeto(v)) {
        if (nivel >= LIM.niveis) no = { ...base, tipo: "texto", texto: "{…}" }; // 4º nível
        else {
          no = { ...base, tipo: "grupo" };
          porCaminho.set(caminho, no);
          const filhos = ler(v, caminho, nivel + 1);
          no.filhos = filhos.nos;
          no.rolarEscrito = filhos.rolar;
          nos.push(no);
          continue;
        }
      } else if (Array.isArray(v)) no = { ...base, ...lerLista(v) };
      else no = { ...base, ...classificar(v) };
      porCaminho.set(caminho, no);
      lista.push(no);
      nos.push(no);
    }
    return { nos, rolar };
  }

  const arvore = ehObjeto(cabecalho) ? ler(cabecalho, "", 0).nos : [];
  marcarValores(ehObjeto(cabecalho) ? cabecalho[CHAVE_VALORES] : undefined, porCaminho, avisos);
  resolverNomes(lista, porCaminho);
  for (const g of porCaminho.values()) if (g.tipo === "grupo") ligarRolar(g);
  return { arvore, lista, porCaminho, cortados, avisos };
}

/**
 * `valores:` (lista de caminhos): o número de cada um vira "valor" (fixo). Nome que não existe ou
 * não é número é ignorado; repetido conta uma vez. Acha pelo caminho exato ou sem acento/maiúscula.
 */
function marcarValores(v, porCaminho, avisos) {
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) {
    avisos.push('"valores:" não é uma lista: nenhum campo ficou fixo');
    return;
  }
  const porNome = new Map();
  for (const [c, n] of porCaminho) if (!porNome.has(normalizar(c))) porNome.set(normalizar(c), n);
  for (const item of v.slice(0, LIMITES.campos)) {
    if (typeof item !== "string" && typeof item !== "number") continue;
    const n = porCaminho.get(String(item)) ?? porNome.get(normalizar(item));
    if (n?.tipo === "numero") n.tipo = "valor";
  }
}

function virarTexto(no, aviso) {
  for (const k of ["termos", "maxTermos", "maxNumero", "atual", "valor", "unidade"]) delete no[k];
  no.tipo = "texto";
  no.texto = cortar(String(no.bruto ?? ""), LIM.texto);
  if (aviso) no.aviso = aviso;
}

export const termosDe = (no) => (no.tipo === "formula" || no.tipo === "dados" ? no.termos : no.tipo === "recurso" ? no.maxTermos ?? [] : []);

/**
 * Achador de nomes de conta: `achar(nome, pai)` → caminho, ou { erro }. Procura o caminho inteiro,
 * senão um irmão do mesmo grupo, senão um nome único na ficha (sem acento e sem maiúscula). Só
 * número e conta entram. Usado no leitor e no modo edição (pra escrever o nome mais curto que acha).
 */
export function criarAchador(lista) {
  const porNorma = new Map(); // nome normalizado → nós
  const porCaminhoNorma = new Map();
  for (const n of lista) {
    if (!usaveis.has(n.tipo)) continue;
    const k = normalizar(n.nome);
    porNorma.set(k, [...(porNorma.get(k) ?? []), n]);
    const c = normalizar(n.caminho);
    porCaminhoNorma.set(c, [...(porCaminhoNorma.get(c) ?? []), n]);
  }
  return (nome, pai) => {
    const k = normalizar(nome);
    const inteiro = porCaminhoNorma.get(k) ?? [];
    if (inteiro.length === 1 && inteiro[0].caminho.includes(".")) return inteiro[0].caminho;
    const todos = porNorma.get(k) ?? [];
    const irmaos = todos.filter((n) => n.pai === pai);
    if (irmaos.length === 1) return irmaos[0].caminho;
    if (irmaos.length > 1) return { erro: `"${nome}" tem mais de um campo com esse nome` };
    if (todos.length === 1) return todos[0].caminho;
    if (todos.length > 1) return { erro: `"${nome}" tem mais de um campo com esse nome` };
    return { erro: `não achei o campo "${nome}"` };
  };
}

/** Liga cada nome de conta a um caminho (ver `criarAchador`). */
function resolverNomes(lista, porCaminho) {
  const usavel = (n) => usaveis.has(n.tipo);
  const achar = criarAchador(lista);
  for (const n of lista) {
    const termos = termosDe(n);
    if (!termos.some((t) => t.nome)) continue;
    let erro = null;
    let achou = 0;
    for (const t of termos) {
      if (!t.nome) continue;
      const r = achar(t.nome, n.pai);
      if (typeof r === "string") {
        t.ref = r;
        achou++;
      } else erro ??= r.erro;
    }
    if (!erro) continue;
    // "Corre - rápido" (nenhum nome achado e nenhum número) é só texto, sem aviso
    const pareceConta = achou > 0 || termos.some((t) => t.numero !== undefined || t.dado) || n.tipo === "recurso";
    virarTexto(n, pareceConta ? erro : undefined);
  }
  // conta que usa campo que virou texto, ou que dá volta nela mesma: vira texto (até parar de mudar)
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const n of lista) {
      if (n.tipo === "texto") continue;
      const ruim = termosDe(n).find((t) => t.ref && !usavel(porCaminho.get(t.ref)));
      if (ruim) {
        virarTexto(n, `usa "${ruim.nome}", que não é um número`);
        mudou = true;
      }
    }
    if (mudou) continue;
    for (const c of acharCiclos(lista, porCaminho)) {
      virarTexto(porCaminho.get(c), "a conta dá volta nela mesma");
      mudou = true;
    }
  }
}

function acharCiclos(lista, porCaminho) {
  const cor = new Map();
  const ciclo = new Set();
  const pilha = [];
  const visitar = (n) => {
    cor.set(n.caminho, 1);
    pilha.push(n);
    for (const t of n.termos) {
      const alvo = t.ref && porCaminho.get(t.ref);
      if (!alvo || alvo.tipo !== "formula") continue;
      const c = cor.get(alvo.caminho);
      if (c === 1) for (let k = pilha.indexOf(alvo); k < pilha.length; k++) ciclo.add(pilha[k].caminho);
      else if (!c) visitar(alvo);
    }
    pilha.pop();
    cor.set(n.caminho, 2);
  };
  for (const n of lista) if (n.tipo === "formula" && !cor.get(n.caminho)) visitar(n);
  return ciclo;
}

/** `rolar: <campo>` dentro de um grupo vale só se o campo for um dado do próprio grupo. */
function ligarRolar(g) {
  const escrito = g.rolarEscrito;
  delete g.rolarEscrito;
  if (typeof escrito !== "string" || !escrito.trim()) return;
  const k = normalizar(escrito);
  const alvos = (g.filhos ?? []).filter((f) => f.tipo === "dados" && normalizar(f.nome) === k);
  if (alvos.length === 1) g.rolar = alvos[0].caminho;
}

/**
 * Os valores com o estado em jogo (`estado` = o da store, ou null = só a ficha).
 * → Map caminho → resultado:
 *   numero  { tipo, ficha, atual, bonus, valor, mudou, base, unidade }
 *   formula { tipo, ficha, bonus, valor, conta }
 *   recurso { tipo, ficha, atual, mudou, base, bonus, maxFicha, max, conta? }
 *   dados   { tipo, partes: [{ sinal, dado: {n,m} } | { sinal, numero }], texto }
 *   lista   { tipo, itens, mais } · texto { tipo, texto, aviso }
 * `valor` = o que entra nas contas (atual + bônus). Contas em volta já viraram texto no `lerCampos`.
 * Fase F: `efeitos` = os efeitos de habilidade ligados (`efeitos.js`). Entram só no campo-alvo, como
 * camada própria (`efeito` = a soma, `deEfeitos` = a lista); as contas leem o `valor` já com eles.
 */
export function calcular(campos, estado, efeitos = null) {
  const e = estado && estado.campos ? estado : null;
  const res = new Map();
  const porAlvo = new Map();
  for (const x of efeitos ?? []) {
    if (!porAlvo.has(x.alvo)) porAlvo.set(x.alvo, []);
    porAlvo.get(x.alvo).push(x);
  }
  const extra = (n) => {
    const lista = (porAlvo.get(n.caminho) ?? []).filter((x) => x.n !== undefined);
    return { efeito: arred(lista.reduce((s, x) => s + x.n, 0)), deEfeitos: lista };
  };
  const porCaminho = campos?.porCaminho ?? new Map();
  const soma = (termos, chave) =>
    arred(termos.reduce((s, t) => s + t.sinal * (t.ref ? de(porCaminho.get(t.ref))[chave] : t.numero), 0));

  function de(n) {
    const pronto = res.get(n.caminho);
    if (pronto) return pronto;
    const bonus = e ? bonusDe(e, n.caminho) : 0;
    const { efeito, deEfeitos } = extra(n);
    let r;
    if (n.tipo === "numero") {
      const v = e ? valorDe(e, n.caminho, n.valor) : { atual: n.valor, mudou: false };
      r = { tipo: n.tipo, ficha: n.valor, atual: v.atual, bonus, valor: arred(v.atual + bonus + efeito), mudou: v.mudou, base: v.base, unidade: n.unidade };
    } else if (n.tipo === "valor") {
      // fixo: o estado em jogo (atual e bônus) não vale aqui
      r = { tipo: n.tipo, ficha: n.valor, atual: n.valor, bonus: 0, valor: arred(n.valor + efeito), mudou: false, unidade: n.unidade };
    } else if (n.tipo === "formula") {
      r = { tipo: n.tipo, ficha: soma(n.termos, "ficha"), bonus, conta: n.bruto };
      r.valor = arred(soma(n.termos, "valor") + bonus + efeito);
    } else if (n.tipo === "recurso") {
      const v = e ? valorDe(e, n.caminho, n.atual) : { atual: n.atual, mudou: false };
      const maxFicha = n.maxTermos ? soma(n.maxTermos, "ficha") : n.maxNumero;
      const maxJogo = n.maxTermos ? soma(n.maxTermos, "valor") : n.maxNumero;
      r = { tipo: n.tipo, ficha: n.atual, atual: v.atual, valor: v.atual, mudou: v.mudou, base: v.base, bonus, maxFicha, max: arred(maxJogo + bonus + efeito) };
      if (n.maxTermos) r.conta = String(n.bruto).slice(String(n.bruto).indexOf("/") + 1).trim();
    } else if (n.tipo === "dados") {
      const dEf = (porAlvo.get(n.caminho) ?? []).filter((x) => x.dado);
      let partes = n.termos.map((t) =>
        t.dado ? { sinal: t.sinal, dado: t.dado } : { sinal: t.sinal, numero: t.ref ? de(porCaminho.get(t.ref)).valor : t.numero },
      );
      if (dEf.length) partes = somarDados(partes, dEf.map((x) => x.dado));
      r = { tipo: n.tipo, partes, texto: textoDosDados(partes) };
      if (dEf.length) r.deEfeitos = dEf;
    } else if (n.tipo === "lista") r = { tipo: n.tipo, itens: n.itens, mais: n.mais };
    else r = { tipo: "texto", texto: n.texto ?? "", aviso: n.aviso };
    if (efeito || deEfeitos.length) Object.assign(r, { efeito, deEfeitos });
    res.set(n.caminho, r);
    return r;
  }

  for (const n of campos?.lista ?? []) de(n);
  return res;
}

/** `1d4+8` a partir das partes (os campos já trocados pelos valores). */
export function textoDosDados(partes) {
  let s = "";
  partes.forEach((p, i) => {
    const neg = p.dado ? p.sinal < 0 : p.sinal * p.numero < 0;
    const corpo = p.dado ? `${p.dado.n}d${p.dado.m}` : formatar(Math.abs(p.numero));
    s += neg ? `-${corpo}` : i === 0 ? corpo : `+${corpo}`;
  });
  return s;
}

const NUMERICOS = new Set(["numero", "valor", "formula", "recurso"]);

/**
 * Os campos numéricos (número, conta, atual/máximo) com o caminho como nome, na ordem da ficha:
 * [{ nome, valor (o da ficha), atual (em jogo, com bônus), max? }]. É o que o combate e a moldura
 * dos portraits listam. Pra uma ficha só de números dá a mesma lista que `numerosDoCabecalho`.
 */
export function numerosDaFicha(campos, estado = null, efeitos = null) {
  const calc = calcular(campos, estado, efeitos);
  const out = [];
  for (const n of campos?.lista ?? []) {
    if (!NUMERICOS.has(n.tipo)) continue;
    const r = calc.get(n.caminho);
    const item = { nome: n.caminho, valor: r.ficha, atual: r.valor };
    if (n.tipo === "recurso") item.max = r.max;
    out.push(item);
  }
  return out;
}

/** Rótulo de um caminho pra tela: "arma esquerda › carga". */
export const rotuloDoCaminho = (campos, caminho) => {
  const partes = [];
  for (let n = campos?.porCaminho?.get(caminho); n; n = n.pai ? campos.porCaminho.get(n.pai) : null) partes.unshift(n.nome);
  return partes.length ? partes.join(" › ") : caminho;
};

/** A ficha tem algo pra mostrar na faixa? (qualquer campo que não seja só texto) */
export const temCamposDeJogo = (campos) => (campos?.lista ?? []).some((n) => n.tipo !== "texto" && n.tipo !== "lista");
