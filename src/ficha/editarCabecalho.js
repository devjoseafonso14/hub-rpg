// Modo edição da ficha (fase A2): um rascunho do cabeçalho que o mestre monta na tela e que só vai
// pro .md no Salvar. O Salvar reescreve só as linhas do que mudou: o que não foi mexido sai igual,
// byte a byte (com comentários, blocos `|` e listas complicadas). Linha que o HUB não entende dentro
// de algo que precisa reescrever = erro, nada é gravado (tudo ou nada). Nada aqui sabe de um RPG.
// Funções puras (node --test); quem grava é o painel, por `salvarRascunho` (api injetada).
import { lerCabecalhoTexto } from "./cabecalhoTexto.js";
import { classificar, criarAchador, lerCampos, normalizar, rotuloDoCaminho, termosDe } from "./campos.js";
import { comoNumero, LIMITES } from "./numeros.js";

const NIVEIS = 3;
const ehObjeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const escalarSimples = (v) => v === null || ["string", "number", "boolean"].includes(typeof v);

let seq = 0;
const novoId = () => `n${++seq}`;

/** Valor do YAML como texto pro formulário. */
const comoTexto = (v) => (v === null || v === undefined ? "" : String(v));

// ---------------------------------------------------------------- montar o rascunho

/**
 * Nó: { id, nome, tipo, orig, oculto? }
 *   tipo "valor" (valor: texto) · "lista" (itens: [texto]) · "grupo" (filhos) · "rolar" (valor; oculto,
 *   dentro de grupo) · "fixo" (o que não dá pra editar aqui: lista com objeto, 4º nível, `ordem`).
 *   orig = como estava no arquivo ({ caminho, nome, valor/itens, bruto, filhos: [ids] }) ou null (novo).
 */
function montarNos(obj, pai, nivel, pos, posRaiz, gruposVazios) {
  const entradas = Object.entries(obj)
    .map(([k, v], i) => {
      const caminho = pai ? `${pai}.${k}` : k;
      const p = pos.get(caminho) ?? (!pai && posRaiz.has(k) ? 1e6 + posRaiz.get(k) : 2e6 + i);
      return { k, v, caminho, p };
    })
    .sort((a, b) => a.p - b.p);
  return entradas.map(({ k, v, caminho }) => {
    const base = { id: novoId(), nome: k };
    let no;
    if (!pai && k === "ordem") no = { ...base, tipo: "fixo", oculto: true };
    // o molde da ficha (fase B): muda pelo botão "Molde", não como campo
    else if (!pai && k === "molde" && escalarSimples(v)) no = { ...base, tipo: "valor", valor: comoTexto(v), oculto: true };
    else if (!pai && k === "molde") no = { ...base, tipo: "fixo", oculto: true };
    // fase D: `valores:` (os números fixos) muda pela marca "valor fixo" de cada campo
    else if (!pai && k === "valores" && Array.isArray(v) && v.every(escalarSimples)) no = { ...base, tipo: "lista", itens: v.map(comoTexto), oculto: true };
    else if (!pai && k === "valores") no = { ...base, tipo: "fixo", oculto: true };
    else if (pai && k === "rolar" && typeof v === "string") no = { ...base, tipo: "rolar", valor: v, oculto: true };
    else if (ehObjeto(v) && nivel < NIVEIS) no = { ...base, tipo: "grupo", filhos: montarNos(v, caminho, nivel + 1, pos, posRaiz, gruposVazios) };
    // `grupo:` sem nada embaixo (o YAML lê vazio): é um grupo vazio, não um texto
    else if (v === null && nivel < NIVEIS && gruposVazios.has(caminho)) no = { ...base, tipo: "grupo", filhos: [] };
    else if (Array.isArray(v) && v.every(escalarSimples)) no = { ...base, tipo: "lista", itens: v.map(comoTexto) };
    else if (escalarSimples(v)) no = { ...base, tipo: "valor", valor: comoTexto(v) };
    else no = { ...base, tipo: "fixo" };
    no.orig = { caminho, nome: k, bruto: v, valor: no.valor, itens: no.itens && [...no.itens], filhos: no.filhos?.map((f) => f.id) };
    return no;
  });
}

/**
 * Rascunho a partir do texto do .md (o `readRaw`) e do cabeçalho lido (o `read_file`).
 * → { original, cab, semCabecalho, quebrado, raiz: [nó], cabecalho }
 */
export function criarRascunho(texto, cabecalho, caminhos = [], ordem = []) {
  const original = typeof texto === "string" ? texto : "";
  const cab = lerCabecalhoTexto(original);
  const primeira = (original.startsWith("\uFEFF") ? original.slice(1) : original).split("\n")[0].replace(/\r$/, "");
  const pos = new Map((caminhos ?? []).map((k, i) => [k, i]));
  const posRaiz = new Map((ordem ?? []).map((k, i) => [k, i]));
  const gruposVazios = new Set((cab?.chaves ?? []).filter((c) => c.grupo).map((c) => c.caminho));
  const raiz = ehObjeto(cabecalho) ? montarNos(cabecalho, "", 0, pos, posRaiz, gruposVazios) : [];
  return {
    original,
    cab,
    semCabecalho: !cab && primeira !== "---",
    quebrado: !cab && primeira === "---",
    cabecalho: ehObjeto(cabecalho) ? cabecalho : {},
    raiz,
    inicial: structuredClone(raiz), // como abriu (mesmos ids): pra saber o que saiu
  };
}

// ---------------------------------------------------------------- andar na árvore

function acharEm(nos, id, dono = null, prefixo = "") {
  for (let i = 0; i < nos.length; i++) {
    const n = nos[i];
    const caminho = prefixo ? `${prefixo}.${n.nome}` : n.nome;
    if (n.id === id) return { no: n, irmaos: nos, i, dono, caminho };
    if (n.filhos) {
      const r = acharEm(n.filhos, id, n, caminho);
      if (r) return r;
    }
  }
  return null;
}

/** O nó e onde ele está: { no, irmaos, i, dono, caminho } (caminho com os nomes de agora). */
export const acharNo = (r, id) => acharEm(r.raiz, id);

const clonar = (r) => ({ ...r, raiz: structuredClone(r.raiz) });

/** Objeto simples com o rascunho (o que o .md vai ter), pro leitor `lerCampos` mostrar os tipos. */
export function paraObjeto(nos) {
  const o = Object.create(null);
  for (const n of nos) {
    if (n.tipo === "grupo") o[n.nome] = paraObjeto(n.filhos);
    else if (n.tipo === "lista") o[n.nome] = [...n.itens];
    else if (n.tipo === "fixo") o[n.nome] = n.orig?.bruto;
    else o[n.nome] = n.valor;
  }
  return o;
}

/** Todos os nós (na ordem), com o caminho de agora. */
function todos(nos, prefixo = "", out = []) {
  for (const n of nos) {
    const caminho = prefixo ? `${prefixo}.${n.nome}` : n.nome;
    out.push({ no: n, caminho });
    if (n.filhos) todos(n.filhos, caminho, out);
  }
  return out;
}

/**
 * T3: o nó do rascunho ligado a uma caixa do molde, pelo caminho (sem acento/maiúscula, como o leitor).
 * Só procura: não achou → null (a caixa só mostra; nada é criado).
 */
export function noPorCaminho(r, caminho) {
  const alvo = normalizar(String(caminho ?? ""));
  if (!r || !alvo) return null;
  return todos(r.raiz).find((x) => !x.no.oculto && normalizar(x.caminho) === alvo) ?? null;
}

// ---------------------------------------------------------------- validar nomes

/**
 * Nome válido pra um campo em `idDono` (null = 1º nível)? → texto do erro ou null. `idProprio` = o
 * nó que está sendo renomeado (não conta como repetido).
 */
export function erroNoNome(r, idDono, nome, idProprio = null) {
  const n = typeof nome === "string" ? nome.trim() : "";
  if (!n) return "Dê um nome.";
  if (n.includes(".")) return "O nome não pode ter ponto.";
  if (Array.from(n).length > LIMITES.nome) return `Nome longo demais (até ${LIMITES.nome} letras).`;
  if (!idDono && n === "ordem") return '"ordem" é usado pelo HUB na lateral.';
  if (!idDono && n === "valores") return '"valores" é usado pelo HUB (marque "valor fixo" no campo).';
  if (!idDono && n === "molde") return '"molde" é usado pelo HUB (escolha no botão "Molde").';
  if (idDono && n === "rolar") return '"rolar" é usado pelo HUB (escolha em "Ao clicar no nome").';
  const irmaos = idDono ? acharNo(r, idDono)?.no.filhos ?? [] : r.raiz;
  if (irmaos.some((x) => x.id !== idProprio && normalizar(x.nome) === normalizar(n))) return "Já tem um campo com esse nome aqui.";
  return null;
}

// ---------------------------------------------------------------- operações (devolvem um rascunho novo)

/** O `molde:` do 1º nível (fase B), ou "". */
export const moldeDe = (r) => r.raiz.find((n) => n.nome === "molde" && n.oculto && n.tipo === "valor")?.valor ?? "";

/** Põe (ou troca) o `molde:` no rascunho; vazio tira. Só vai pro .md no Salvar. */
export function definirMolde(r, nome) {
  const atual = r.raiz.find((n) => n.nome === "molde" && n.oculto);
  if (atual?.tipo === "fixo") return r; // escrito de um jeito que o HUB não reescreve
  if (!nome) return atual ? tirar(r, atual.id) : r;
  if (atual) return mudarValor(r, atual.id, nome);
  const novo = clonar(r);
  novo.raiz.unshift({ id: novoId(), nome: "molde", tipo: "valor", valor: String(nome), oculto: true, orig: null });
  return novo;
}

// ---------------------------------------------------------------- fase D: valores fixos

const noValores = (r) => r.raiz.find((n) => n.nome === "valores" && n.oculto);

/** Os caminhos marcados como valor fixo (`valores:`), como escritos. */
export const valoresDe = (r) => {
  const n = noValores(r);
  return n?.tipo === "lista" ? n.itens : [];
};

/** O campo `caminho` está marcado como valor fixo? (sem acento/maiúscula, como o leitor) */
export const ehValor = (r, caminho) => valoresDe(r).some((c) => normalizar(c) === normalizar(caminho));

/**
 * Marca (ou desmarca) `caminho` como valor fixo. Repetido não entra duas vezes; lista vazia tira a
 * linha `valores:`. `valores:` escrito de um jeito que o HUB não reescreve: nada muda.
 */
export function marcarValor(r, caminho, sim) {
  const atual = noValores(r);
  if (atual?.tipo === "fixo") return r;
  const itens = valoresDe(r).filter((c) => normalizar(c) !== normalizar(caminho));
  if (sim) itens.push(caminho);
  return comValores(r, itens);
}

function comValores(r, itens) {
  const atual = noValores(r);
  if (!itens.length) return atual ? tirarSo(r, atual.id) : r;
  if (atual) return mudarItens(r, atual.id, itens);
  const novo = clonar(r);
  novo.raiz.push({ id: novoId(), nome: "valores", tipo: "lista", itens: [...itens], oculto: true, orig: null });
  return novo;
}

/** `valores:` depois de renomear (`mapa` caminho velho → novo) ou tirar (`fora(caminho)`). */
function acertarValores(r, mapa, fora = () => false) {
  const atual = noValores(r);
  if (atual?.tipo !== "lista") return r;
  const itens = atual.itens.filter((c) => !fora(c)).map(mapa);
  return itens.length === atual.itens.length && itens.every((c, i) => c === atual.itens[i]) ? r : comValores(r, itens);
}

/** Expressão de volta pra texto (`3+agilidade`), com os números com ponto. */
const textoDosTermos = (termos) =>
  termos
    .map((t, i) => {
      const sinal = t.sinal < 0 ? "-" : i === 0 ? "" : "+";
      const corpo = t.dado ? `${t.dado.n}d${t.dado.m}` : t.nome !== undefined ? t.nome : String(t.numero);
      return sinal + corpo;
    })
    .join("");

/** Nome mais curto que o leitor liga a `alvo` a partir de um campo do grupo `pai`. */
export function nomeParaConta(campos, pai, alvo) {
  const no = campos.porCaminho.get(alvo);
  if (!no) return alvo;
  return criarAchador(campos.lista)(no.nome, pai) === alvo ? no.nome : alvo;
}

/**
 * Renomeia e corrige as contas e dados que usavam o campo (ou o que está dentro do grupo).
 * Supõe o nome já validado (`erroNoNome`).
 */
export function renomear(r, id, nome) {
  const achado = acharNo(r, id);
  if (!achado || achado.no.nome === nome.trim()) return r;
  const velho = achado.caminho;
  const antes = lerCampos(paraObjeto(r.raiz));
  const novo = clonar(r);
  const nomeVelho = achado.no.nome;
  const alvo = acharNo(novo, id);
  alvo.no.nome = nome.trim();
  const novoCaminho = acharNo(novo, id).caminho; // o caminho já com o nome novo
  // o "rolar" do grupo segue o nome novo do dado
  const rolar = alvo.irmaos.find((x) => x.tipo === "rolar");
  if (rolar && normalizar(rolar.valor) === normalizar(nomeVelho)) rolar.valor = alvo.no.nome;
  const mapa = (c) => (c === velho ? novoCaminho : c.startsWith(`${velho}.`) ? novoCaminho + c.slice(velho.length) : c);
  const depois = lerCampos(paraObjeto(novo.raiz));
  const porCaminho = new Map(todos(novo.raiz).map((x) => [x.caminho, x.no]));
  for (const n of antes.lista) {
    const termos = termosDe(n);
    if (!termos.some((t) => t.ref && mapa(t.ref) !== t.ref)) continue;
    const pai = n.pai ? mapa(n.pai) : "";
    const trocados = termos.map((t) => (t.ref && mapa(t.ref) !== t.ref ? { ...t, nome: nomeParaConta(depois, pai, mapa(t.ref)) } : t));
    const dono = porCaminho.get(mapa(n.caminho));
    if (!dono || dono.tipo !== "valor") continue;
    const expr = textoDosTermos(trocados);
    dono.valor = n.tipo === "recurso" ? `${String(n.bruto).slice(0, String(n.bruto).indexOf("/")).trim()}/${expr}` : expr;
  }
  // os valores fixos seguem o nome novo (o campo ou o que está dentro do grupo)
  const nv = normalizar(velho);
  return acertarValores(novo, (c) => {
    const k = normalizar(c);
    return k === nv ? novoCaminho : k.startsWith(`${nv}.`) ? novoCaminho + c.slice(velho.length) : c;
  });
}

export function mudarValor(r, id, valor) {
  const novo = clonar(r);
  const a = acharNo(novo, id);
  if (a?.no.tipo === "valor") a.no.valor = String(valor);
  return novo;
}

export function mudarItens(r, id, itens) {
  const novo = clonar(r);
  const a = acharNo(novo, id);
  if (a?.no.tipo === "lista") a.no.itens = itens.map(String);
  return novo;
}

export function tirar(r, id) {
  const a = acharNo(r, id);
  if (!a) return r;
  // tirar um campo (ou grupo) tira ele dos valores fixos
  const nv = normalizar(a.caminho);
  const fora = (c) => normalizar(c) === nv || normalizar(c).startsWith(`${nv}.`);
  return a.no.nome === "valores" && a.no.oculto ? tirarSo(r, id) : acertarValores(tirarSo(r, id), (c) => c, fora);
}

function tirarSo(r, id) {
  const novo = clonar(r);
  const a = acharNo(novo, id);
  if (!a) return r;
  a.irmaos.splice(a.i, 1);
  // tirar o dado que o grupo rola ao clicar tira o "rolar" junto (senão ele apontaria pro nada)
  const k = a.irmaos.findIndex((x) => x.tipo === "rolar" && normalizar(x.valor) === normalizar(a.no.nome));
  if (k >= 0) a.irmaos.splice(k, 1);
  return novo;
}

function porNo(r, idDono, no) {
  const novo = clonar(r);
  const lista = idDono ? acharNo(novo, idDono)?.no.filhos : novo.raiz;
  if (!lista) return r;
  // o `rolar` (oculto) fica no fim do grupo: o que é novo entra antes dele
  const k = lista.findIndex((x) => x.tipo === "rolar");
  lista.splice(k < 0 ? lista.length : k, 0, no);
  return novo;
}

export const addCampo = (r, idDono, nome, valor = "") => porNo(r, idDono, { id: novoId(), nome: nome.trim(), tipo: "valor", valor, orig: null });
export const addLista = (r, idDono, nome) => porNo(r, idDono, { id: novoId(), nome: nome.trim(), tipo: "lista", itens: [], orig: null });
export const addGrupo = (r, idDono, nome) => porNo(r, idDono, { id: novoId(), nome: nome.trim(), tipo: "grupo", filhos: [], orig: null });

/** Copia `forma` (nós, de `formaDe`) como um grupo novo `nome`. */
export const addItem = (r, idDono, nome, forma) =>
  porNo(r, idDono, { id: novoId(), nome: nome.trim(), tipo: "grupo", filhos: forma, orig: null });

/** "Ao clicar no nome, rolar": `nome` de um dado do grupo, ou "" pra nenhum. */
export function mudarRolar(r, idGrupo, nome) {
  const novo = clonar(r);
  const g = acharNo(novo, idGrupo)?.no;
  if (!g?.filhos) return r;
  const k = g.filhos.findIndex((x) => x.tipo === "rolar");
  if (!nome) {
    if (k >= 0) g.filhos.splice(k, 1);
  } else if (k >= 0) g.filhos[k].valor = nome;
  else g.filhos.push({ id: novoId(), nome: "rolar", tipo: "rolar", valor: nome, oculto: true, orig: null });
  return novo;
}

/** O `rolar` do grupo (o nome do dado), ou "". */
export const rolarDe = (g) => g?.filhos?.find((x) => x.tipo === "rolar")?.valor ?? "";

/**
 * A forma de um item pra copiar: os mesmos campos com os números zerados (número → 0, atual/máximo →
 * `0/<máx>` se o máximo é conta, senão `0/0`), contas e dados iguais, texto e lista vazios, `rolar`
 * igual. O que não dá pra editar aqui fica de fora.
 */
export function formaDe(nos) {
  const out = [];
  for (const n of nos ?? []) {
    const base = { id: novoId(), nome: n.nome, orig: null };
    if (n.tipo === "grupo") out.push({ ...base, tipo: "grupo", filhos: formaDe(n.filhos) });
    else if (n.tipo === "lista") out.push({ ...base, tipo: "lista", itens: [] });
    else if (n.tipo === "rolar") out.push({ ...base, tipo: "rolar", valor: n.valor, oculto: true });
    else if (n.tipo === "valor") {
      const c = classificar(n.valor);
      let valor = "";
      if (c.tipo === "numero") valor = c.unidade ? `0 ${c.unidade}` : "0";
      else if (c.tipo === "recurso") valor = c.maxTermos ? `0/${n.valor.slice(n.valor.indexOf("/") + 1).trim()}` : "0/0";
      else if (c.tipo === "formula" || c.tipo === "dados") valor = n.valor;
      out.push({ ...base, tipo: "valor", valor });
    }
  }
  return out;
}

/** Grupos com campos (pra "+ item"): [{ id, rotulo }]. */
export function gruposCopiaveis(r) {
  const campos = lerCampos(paraObjeto(r.raiz));
  return todos(r.raiz)
    .filter(({ no }) => no.tipo === "grupo" && no.filhos.some((f) => !f.oculto && f.tipo !== "fixo"))
    .map(({ no, caminho }) => ({ id: no.id, rotulo: rotuloDoCaminho(campos, caminho) }));
}

/** Monta o texto de um dado: `1d4+força-1`. `somar` = caminhos de números da ficha, `fixo` = número. */
export function montarDado(r, idDono, { quantos = 1, lados = 6, somar = [], fixo = 0 }) {
  const n = Math.max(1, Math.min(100, Math.round(Number(quantos) || 1)));
  const m = Math.max(1, Math.min(1000, Math.round(Number(lados) || 6)));
  const campos = lerCampos(paraObjeto(r.raiz));
  const pai = idDono ? acharNo(r, idDono)?.caminho ?? "" : "";
  let s = `${n}d${m}`;
  for (const c of somar) s += `+${nomeParaConta(campos, pai, c)}`;
  const f = comoNumero(fixo) ?? 0;
  if (f) s += f > 0 ? `+${f}` : `${f}`;
  return s;
}

// ---------------------------------------------------------------- o que mudou

const mesmaLista = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

/** O nó está igual ao do arquivo (ele e tudo dentro)? */
function intacto(n) {
  if (!n.orig || n.nome !== n.orig.nome) return false;
  if (n.tipo === "valor" || n.tipo === "rolar") return n.valor === n.orig.valor;
  if (n.tipo === "lista") return mesmaLista(n.itens, n.orig.itens);
  if (n.tipo === "grupo") return mesmaLista(n.filhos.map((f) => f.id), n.orig.filhos) && n.filhos.every(intacto);
  return true;
}

/** Caminhos antigos → novos de tudo que mudou de caminho (pra levar o estado em jogo junto). */
export function caminhosMudados(r) {
  const mapa = new Map();
  for (const { no, caminho } of todos(r.raiz)) if (no.orig && no.orig.caminho !== caminho) mapa.set(no.orig.caminho, caminho);
  return mapa;
}

/**
 * Resumo pro Salvar: { adicionados, mudados, tirados, renomeados, quebrados, perdas, erro, vazio }
 * (rótulos prontos). `quebrados` = contas que funcionavam e vão parar de funcionar.
 */
export function resumo(r) {
  const agora = todos(r.raiz);
  const ids = new Set(agora.map((x) => x.no.id));
  const rotulo = (no, caminho) => (no.tipo === "rolar" ? `${caminho.slice(0, -".rolar".length)} (rolar)` : caminho);
  const novos = [];
  const mudados = [];
  const renomeados = [];
  for (const { no, caminho } of agora) {
    if (no.oculto && no.tipo === "fixo") continue;
    if (!no.orig) {
      novos.push({ caminho, rotulo: rotulo(no, caminho) });
      continue;
    }
    if (no.nome !== no.orig.nome) renomeados.push(`${no.orig.caminho} → ${caminho}`);
    const proprio =
      no.tipo === "lista" ? !mesmaLista(no.itens, no.orig.itens) : no.tipo === "valor" || no.tipo === "rolar" ? no.valor !== no.orig.valor : false;
    if (proprio) mudados.push(rotulo(no, caminho));
  }
  // dentro de um grupo novo, só o grupo conta
  const adicionados = novos.filter((x) => !novos.some((a) => a !== x && x.caminho.startsWith(`${a.caminho}.`))).map((x) => x.rotulo);
  const tirados = [];
  const procurar = (nos) => {
    for (const n of nos) {
      if (!ids.has(n.id)) tirados.push(rotulo(n, n.orig.caminho));
      else if (n.filhos) procurar(n.filhos);
    }
  };
  procurar(r.inicial ?? []);
  const comAviso = (campos) => new Set(campos.lista.filter((n) => n.aviso).map((n) => n.caminho));
  const antes = comAviso(lerCampos(r.cabecalho));
  const quebrados = [...comAviso(lerCampos(paraObjeto(r.raiz)))].filter((c) => !antes.has(c));
  const plano = planejar(r);
  return {
    adicionados,
    mudados,
    tirados,
    renomeados,
    quebrados,
    perdas: plano.perdas,
    erro: plano.erro,
    vazio: !plano.erro && plano.texto === r.original,
  };
}

// ---------------------------------------------------------------- gerar o texto

const ESPECIAIS = new Set(["true", "false", "yes", "no", "on", "off", "y", "n", "null", "~", ".inf", "-.inf", "+.inf", ".nan"]);
const PARECE_NUMERO_YAML = /^[-+]?(0x[0-9a-f_]+|0o[0-7_]+|0b[01_]+|[\d_]*\.?[\d_]+(e[-+]?\d+)?|[\d_]+\.|\d[\d_]*(:[0-5]?\d)+(\.\d*)?)$/i;

/**
 * Texto do YAML pra um valor digitado: sem aspas quando o YAML lê igual; senão aspas duplas (o
 * escape do JSON vale no YAML). Número (do jeito do `comoNumero`) vai sem aspas.
 */
export function escalar(s) {
  const t = String(s);
  if (comoNumero(t) !== null && t === t.trim()) return t;
  const simples =
    t !== "" &&
    t === t.trim() &&
    !/^[-?:,[\]{}#&*!|>'"%@`]/.test(t) &&
    !/: |:$| #|\t|[\u0000-\u001f\u007f\u0085\u2028\u2029\uFEFF]/.test(t) &&
    !ESPECIAIS.has(t.toLowerCase()) &&
    !PARECE_NUMERO_YAML.test(t);
  // o JSON deixa estes crus nas aspas, e o YAML pode ler alguns como quebra de linha
  return simples ? t : JSON.stringify(t).replace(/[\u007f\u0085\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

/** Chave: como o valor, mas número vira texto entre aspas (a chave é sempre texto). */
const chave = (nome) => (comoNumero(nome) !== null ? JSON.stringify(nome) : escalar(nome));

function linhasNovas(n, recuo, unidade) {
  const pad = " ".repeat(recuo);
  const k = chave(n.nome);
  if (n.tipo === "valor" || n.tipo === "rolar") return [`${pad}${k}: ${escalar(n.valor)}`];
  if (n.tipo === "lista") {
    if (!n.itens.length) return [`${pad}${k}: []`];
    return [`${pad}${k}:`, ...n.itens.map((x) => `${pad}${" ".repeat(unidade)}- ${escalar(x)}`)];
  }
  if (n.tipo === "grupo") {
    if (!n.filhos.length) return [`${pad}${k}: {}`];
    return [`${pad}${k}:`, ...n.filhos.flatMap((f) => linhasNovas(f, recuo + unidade, unidade))];
  }
  throw new Error(`"${n.nome}" não dá pra escrever aqui`);
}

/**
 * Monta o texto novo. → { texto, perdas: [texto], erro }. Sem cabeçalho: cria um no topo.
 * Cabeçalho que começa e não fecha: erro.
 */
export function planejar(r) {
  const perdas = [];
  const { cab, original } = r;
  if (r.quebrado) return { texto: original, perdas, erro: "O cabeçalho da ficha começa com --- e não fecha. Arrume no editor de texto." };
  const bom = original.startsWith("\uFEFF");
  const corpo = bom ? original.slice(1) : original;
  try {
    if (!cab) {
      if (!r.raiz.length) return { texto: original, perdas };
      const eol = corpo.includes("\r\n") ? "\r\n" : "\n";
      const linhas = ["---", ...r.raiz.flatMap((n) => linhasNovas(n, 0, 2)), "---"];
      return { texto: (bom ? "\uFEFF" : "") + linhas.join(eol) + eol + corpo, perdas };
    }
    const { linhas, unidade } = cab;
    const cr = cab.crlf ? "\r" : "";
    const contagem = new Map();
    for (const c of cab.chaves) contagem.set(c.caminho, (contagem.get(c.caminho) ?? 0) + 1);
    const repetida = [...contagem].find(([, n]) => n > 1);
    if (repetida) throw new Error(`"${repetida[0]}" aparece duas vezes no cabeçalho. Arrume no editor de texto.`);
    const trecho = (caminho) => cab.chaves.find((c) => c.caminho === caminho) ?? null;
    // toda chave escrita tem que ser conhecida do rascunho (senão as linhas dela sumiriam)
    const conhecidos = new Set(todos(r.inicial ?? []).map((x) => x.no.orig?.caminho));
    const vazia = (l) => {
      const t = l.replace(/\r$/, "").trim();
      return t === "" || t.startsWith("#");
    };
    const novas = (n, recuo) => linhasNovas(n, recuo, unidade).map((l) => l + cr);

    // linhas de [de, ate] que nenhum filho (do arquivo) cobre = o HUB não sabe reescrever
    const conferirCobertura = (de, ate, filhosOrig, onde) => {
      const cobertas = new Set();
      for (const c of filhosOrig) {
        if (c.caminho !== undefined && !conhecidos.has(c.caminho)) throw new Error(`${onde} tem "${c.caminho}", que o HUB não conseguiu ler. Arrume no editor de texto.`);
        for (let k = c.ini; k <= c.fim; k++) cobertas.add(k);
      }
      for (let k = de; k <= ate; k++) {
        if (!cobertas.has(k) && !vazia(linhas[k])) throw new Error(`${onde} tem linhas que o HUB não sabe reescrever (linha ${k + 1}). Arrume no editor de texto.`);
      }
    };
    const filhosDoTrecho = (caminho, partes) => cab.chaves.filter((c) => c.partes.length === partes + 1 && c.caminho.startsWith(`${caminho}.`));

    const doNo = (n, recuo, caminhoAgora) => {
      const t = n.orig ? trecho(n.orig.caminho) : null;
      if (t && intacto(n)) return linhas.slice(t.ini, t.fim + 1);
      if (!t) {
        if (n.tipo === "fixo") throw new Error(`"${caminhoAgora}" não dá pra reescrever aqui. Arrume no editor de texto.`);
        if (n.tipo === "grupo") return grupoSemTrecho(n, recuo, caminhoAgora);
        return novas(n, recuo);
      }
      const acima = linhas.slice(t.ini, t.i);
      if (n.tipo === "grupo") {
        const nomeIgual = n.nome === n.orig.nome;
        let chaveLinha;
        if (nomeIgual && t.grupo) chaveLinha = linhas[t.i]; // igual, com o comentário
        else {
          const vazioEmLinha = ehObjeto(n.orig.bruto) && Object.keys(n.orig.bruto).length === 0;
          if (t.comentario || (!t.grupo && !vazioEmLinha)) perdas.push(`${caminhoAgora}: o comentário ou o valor escrito na linha do grupo some`);
          chaveLinha = `${" ".repeat(t.recuo)}${chave(n.nome)}:${cr}`;
        }
        const filhosOrig = filhosDoTrecho(n.orig.caminho, t.partes.length);
        if (t.grupo) conferirCobertura(t.i + 1, t.fim, filhosOrig, `O grupo "${caminhoAgora}"`);
        const recuoFilho = t.grupo && filhosOrig.length ? filhosOrig[0].recuo : t.recuo + unidade;
        if (!n.filhos.length) {
          if (t.comentario) perdas.push(`${caminhoAgora}: o comentário na linha do grupo some`);
          return [...acima, `${" ".repeat(t.recuo)}${chave(n.nome)}: {}${cr}`];
        }
        return [...acima, chaveLinha, ...n.filhos.flatMap((f) => doNo(f, recuoFilho, `${caminhoAgora}.${f.nome}`))];
      }
      if (n.tipo === "fixo") {
        if (n.nome === n.orig.nome) return linhas.slice(t.ini, t.fim + 1);
        throw new Error(`"${caminhoAgora}" não dá pra renomear aqui. Use o editor de texto.`);
      }
      if (t.comentario || t.fim > t.i) perdas.push(`${caminhoAgora}: o comentário ou o texto de várias linhas que estava ali some`);
      return [...acima, ...novas(n, t.recuo)];
    };
    const grupoSemTrecho = (n, recuo, caminhoAgora) => {
      if (!n.filhos.length) return novas({ ...n }, recuo);
      return [`${" ".repeat(recuo)}${chave(n.nome)}:${cr}`, ...n.filhos.flatMap((f) => doNo(f, recuo + unidade, `${caminhoAgora}.${f.nome}`))];
    };

    const raizOrig = cab.chaves.filter((c) => c.partes.length === 1);
    const raizIntacta = r.raiz.length === raizOrig.length && r.raiz.every((n, i) => n.orig && n.orig.caminho === raizOrig[i]?.caminho && intacto(n));
    if (raizIntacta) return { texto: original, perdas };
    conferirCobertura(1, cab.fim - 1, [...raizOrig, { ini: cab.cauda, fim: cab.fim - 1 }], "O cabeçalho");
    const meio = r.raiz.flatMap((n) => doNo(n, 0, n.nome));
    const cauda = linhas.slice(cab.cauda, cab.fim);
    const novo = [linhas[0], ...meio, ...cauda, ...linhas.slice(cab.fim)];
    return { texto: (cab.bom ? "\uFEFF" : "") + novo.join("\n"), perdas };
  } catch (e) {
    return { texto: original, perdas, erro: String(e?.message ?? e) };
  }
}

/**
 * Grava o rascunho (`api` = { writeFile }). Devolve o mapa de caminhos que mudaram (pro estado em
 * jogo ir junto). Erro (inclusive "conflito": o arquivo mudou fora) sobe pra quem chamou.
 */
export async function salvarRascunho(api, rpg, ficha, r) {
  const plano = planejar(r);
  if (plano.erro) throw new Error(plano.erro);
  if (plano.texto !== r.original) await api.writeFile(rpg, ficha, plano.texto, r.original);
  return caminhosMudados(r);
}

/**
 * Fase G: a ficha "em branco" pro pacote: números viram 0, saldo vira `0/<máx>` (`0/0` se o máximo
 * é número), textos e listas ficam vazios; contas, dados, `rolar:`, `valores:`, `molde:` e o que o
 * HUB não reescreve ficam. Mexe só no rascunho (o `planejar` dá o texto, só com as linhas mudadas).
 */
export function emBranco(r) {
  const limpar = (nos) =>
    nos.map((n) => {
      if (n.oculto || n.tipo === "fixo" || n.tipo === "rolar") return n;
      if (n.tipo === "grupo") return { ...n, filhos: limpar(n.filhos) };
      if (n.tipo === "lista") return { ...n, itens: [] };
      if (n.tipo !== "valor") return n;
      const c = classificar(n.valor);
      if (c.tipo === "formula" || c.tipo === "dados") return n;
      if (c.tipo === "numero") return { ...n, valor: c.unidade ? `0 ${c.unidade}` : "0" };
      if (c.tipo === "recurso") return { ...n, valor: c.maxTermos ? `0/${n.valor.slice(n.valor.indexOf("/") + 1).trim()}` : "0/0" };
      return { ...n, valor: "" };
    });
  return { ...r, raiz: limpar(r.raiz) };
}
