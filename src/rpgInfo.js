// Informações do card da tela inicial (nome, descrição, sistema, mestre, jogadores), guardadas no
// `.hub/rpg.json`. Funções puras (testadas com node --test); quem grava é o Home, pelo src/api.js.

/** Mesmos limites do Rust (`src-tauri/src/commands/rpgs.rs`). */
export const LIMITES = { texto: 200, descricao: 2000, jogadores: 30, capa: 800 };

/**
 * Caminho de capa aceito (mesma regra do `capa_valida` em `rpgs.rs`): relativo ao RPG, sem `..`,
 * sem barra no começo, sem `:` (letra de unidade, fluxo alternativo) e sem trecho terminado em ponto ou espaço.
 */
export function capaValida(caminho) {
  if (typeof caminho !== "string" || !caminho || Array.from(caminho).length > LIMITES.capa) return false;
  if (/^[\\/]/.test(caminho) || caminho.includes(":")) return false;
  // trecho terminado em ponto ou espaço (".. ", "...") o Windows lê como outro nome: recusa
  return !caminho.split(/[\\/]/).some((parte) => parte === ".." || /[. ]$/.test(parte));
}

const TEXTOS = ["nome", "descricao", "sistema", "mestre"];

function cortar(valor, max) {
  const s = typeof valor === "string" ? valor.trim() : "";
  const letras = Array.from(s);
  return letras.length > max ? letras.slice(0, max).join("").trimEnd() : s;
}

/** Linhas de jogador limpas: sem linha vazia, lado vazio omitido, no máximo LIMITES.jogadores. */
export function limparJogadores(lista) {
  const out = [];
  for (const j of Array.isArray(lista) ? lista : []) {
    if (!j || typeof j !== "object") continue;
    const jogador = cortar(j.jogador, LIMITES.texto);
    const personagem = cortar(j.personagem, LIMITES.texto);
    if (!jogador && !personagem) continue;
    const linha = {};
    if (jogador) linha.jogador = jogador;
    if (personagem) linha.personagem = personagem;
    out.push(linha);
    if (out.length === LIMITES.jogadores) break;
  }
  return out;
}

/**
 * Junta os campos do card com o rpg.json atual. `atual` null (sem arquivo) vira {}; se não for um
 * objeto simples (lista, texto), dá erro e nada é gravado. Campo esvaziado tem a chave removida;
 * qualquer outra chave do arquivo (capa, cor, desconhecidas) fica como está.
 */
export function montarInfo(atual, campos) {
  if (atual == null) atual = {};
  if (typeof atual !== "object" || Array.isArray(atual)) {
    throw new Error("o rpg.json deste RPG não está no formato esperado; nada foi gravado");
  }
  const novo = { ...atual };
  for (const chave of TEXTOS) {
    const valor = cortar(campos[chave], chave === "descricao" ? LIMITES.descricao : LIMITES.texto);
    if (valor) novo[chave] = valor;
    else delete novo[chave];
  }
  const jogadores = limparJogadores(campos.jogadores);
  if (jogadores.length) novo.jogadores = jogadores;
  else delete novo.jogadores;
  // capa: só mexe se o formulário trouxer a chave; "" tira; caminho fora da regra não grava nada
  if ("capa" in campos) {
    const capa = typeof campos.capa === "string" ? campos.capa.trim() : "";
    if (!capa) delete novo.capa;
    else if (capaValida(capa)) novo.capa = capa;
    else throw new Error("a capa precisa ser uma imagem de dentro do RPG; nada foi gravado");
  }
  // papel: só "jogador" grava a chave; mestre (o padrão) tira, pra RPG de mestre não ganhar chave nova
  if (campos.papel === "jogador") novo.papel = "jogador";
  else delete novo.papel;
  return novo;
}

/** RPG em que quem usa o HUB é jogador (só esconde botões de mestre; não protege nada). */
export function ehJogador(rpg) {
  return rpg?.papel === "jogador";
}

/** Acrescenta os pares dos portraits que ainda não estão na lista (compara sem caixa e espaços). */
export function juntarPortraits(lista, portraits) {
  const chave = (j) => `${(j.jogador ?? "").trim().toLowerCase()}|${(j.personagem ?? "").trim().toLowerCase()}`;
  const tem = new Set(lista.map(chave));
  const out = [...lista];
  for (const p of Array.isArray(portraits) ? portraits : []) {
    const par = { jogador: p?.jogador ?? "", personagem: p?.personagem ?? "" };
    if (!par.jogador.trim() && !par.personagem.trim()) continue;
    if (tem.has(chave(par))) continue;
    tem.add(chave(par));
    out.push(par);
  }
  return out;
}

/**
 * Transform inicial pro card "crescer" a partir do quadrado (`origem` e `destino` = retângulos da
 * tela). null = abrir direto (reduzir movimento, ou sem medida).
 */
export function deslocamento(origem, destino, reduzir) {
  if (reduzir || !origem || !destino || !destino.width || !destino.height) return null;
  const dx = origem.left + origem.width / 2 - (destino.left + destino.width / 2);
  const dy = origem.top + origem.height / 2 - (destino.top + destino.height / 2);
  const escala = Math.min(origem.width / destino.width, origem.height / destino.height);
  return `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${escala.toFixed(3)})`;
}
