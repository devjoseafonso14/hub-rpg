// Números do cabeçalho de uma ficha .md (etapa 10): os campos que viram −/+ na faixa "Controlar".
// Nomes livres (pv, pm, sanidade...): nada aqui sabe de um RPG. Funções puras (node --test).

/** Mesmos limites do Rust (`src-tauri/src/commands/estado.rs`), mais o do valor. */
export const LIMITES = { numeros: 50, nome: 60, condicoes: 30, condicao: 60, notas: 4000, valor: 1e9, campos: 200, caminho: 200 };

/** Campos do cabeçalho que o próprio HUB usa (a sidebar): nunca viram número controlável. */
const DO_HUB = new Set(["ordem"]);

const NUMERO = /^[+-]?\d+(\.\d+)?$/;

/**
 * Número de um valor do cabeçalho (ou digitado), ou null. Vale número finito ou texto que é só um
 * número ("30", " -2 ", "+5", "1.5"); fica de fora "1e3", "0x1F", "1,5", "2d6+3", vazio, bool,
 * lista, objeto e o que passar de 1e9. -0 vira 0.
 */
export function comoNumero(v) {
  let n;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && NUMERO.test(v.trim())) n = Number(v.trim());
  else return null;
  if (!Number.isFinite(n) || Math.abs(n) > LIMITES.valor) return null;
  return n === 0 ? 0 : n;
}

const nomeValido = (nome) => nome.trim() !== "" && Array.from(nome).length <= LIMITES.nome && !DO_HUB.has(nome);

/**
 * Os números da ficha, na ordem do cabeçalho: { lista: [{ nome, valor }], cortados }.
 * `ordem` = as chaves como estão escritas no .md (o `ordem` do read_file; o mapa do cabeçalho vem
 * em ordem alfabética); o que não estiver nela vai pro fim.
 * `cortados` = tinha mais que LIMITES.numeros (mostra os primeiros e avisa).
 */
export function numerosDoCabecalho(cabecalho, ordem = []) {
  const lista = [];
  let cortados = false;
  if (!cabecalho || typeof cabecalho !== "object" || Array.isArray(cabecalho)) return { lista, cortados };
  const pos = new Map((Array.isArray(ordem) ? ordem : []).map((k, i) => [k, i]));
  const entradas = Object.entries(cabecalho)
    .map((e, i) => [e, pos.get(e[0]) ?? pos.size + i])
    .sort((a, b) => a[1] - b[1])
    .map(([e]) => e);
  for (const [nome, v] of entradas) {
    if (!nomeValido(nome)) continue;
    const valor = comoNumero(v);
    if (valor === null) continue;
    if (lista.length === LIMITES.numeros) {
      cortados = true;
      break;
    }
    lista.push({ nome, valor });
  }
  return { lista, cortados };
}
