// Único lugar do front que chama o Rust. Toda leitura/escrita de disco passa por aqui.
// Erros chegam como texto em português (ex.: "caminho inválido: ../x").
import { convertFileSrc, invoke } from "@tauri-apps/api/core";

/** Pasta raiz em uso, ou null se nenhuma foi escolhida. */
export function getRoot() {
  return invoke("get_root");
}

/** Abre o seletor de pasta do sistema. Devolve a pasta nova, ou null se cancelou. */
export function pickRoot() {
  return invoke("pick_root");
}

/**
 * RPGs da pasta raiz: [{ pasta, nome, descricao?, capa?, cor?, sistema?, mestre?, jogadores? }], com
 * jogadores = [{ jogador?, personagem? }]. `pasta` identifica o RPG.
 */
export function listRpgs() {
  return invoke("list_rpgs");
}

/**
 * Árvore da sidebar de um RPG. Cada nó é
 * { tipo: "pasta", nome, caminho, pagina?, icone?, filhos } ou
 * { tipo: "arquivo", nome, caminho, extensao, icone? }.
 */
export function getTree(rpg) {
  return invoke("get_tree", { rpg });
}

/** Texto de um arquivo: { caminho, cabecalho, conteudo } (conteúdo sem o cabeçalho). */
export function readFile(rpg, path) {
  return invoke("read_file", { rpg, path });
}

/** Bytes crus de um arquivo (PDF, imagem): ArrayBuffer. */
export function readFileBytes(rpg, path) {
  return invoke("read_file_bytes", { rpg, path });
}

/** Modelos do RPG (.hub/modelos/*.md): [{ arquivo, nome }]. */
export function listTemplates(rpg) {
  return invoke("list_templates", { rpg });
}

/**
 * Cria um .md novo na pasta (relativa ao RPG; "" = a pasta do RPG). Nunca sobrescreve:
 * se já existir, dá erro "já existe: ...". Devolve o caminho do arquivo criado.
 * `texto`: o conteúdo pronto (no lugar do modelo).
 */
export function createFile(rpg, pasta, nome, modelo = null, texto = null) {
  return invoke("create_file", { rpg, pasta, nome, modelo, texto });
}

/** Layouts salvos do RPG: [{ arquivo, nome, modificado? }] (modificado em ms). */
export function listLayouts(rpg) {
  return invoke("list_layouts", { rpg });
}

/** Conteúdo de um layout: { versao, nome, dockview }. */
export function loadLayout(rpg, arquivo) {
  return invoke("load_layout", { rpg, arquivo });
}

/**
 * Salva um layout. Com `arquivo`, sobrescreve esse arquivo; sem, cria um novo
 * (nome repetido ganha " (1)"). Devolve { arquivo, nome, modificado }.
 */
export function saveLayout(rpg, nome, dockview, arquivo = null) {
  return invoke("save_layout", { rpg, nome, dockview, arquivo });
}

/** Apaga um layout (só o arquivo em .hub/layouts). */
export function deleteLayout(rpg, arquivo) {
  return invoke("delete_layout", { rpg, arquivo });
}

/** Moldes de ficha do RPG (`.hub/moldes`): [{ arquivo, nome }]. Os estragados ficam de fora. */
export function listMoldes(rpg) {
  return invoke("list_moldes", { rpg });
}

/** Um molde: { versao, nome, folhas: [{ arquivo, pagina, caixas: [{ campo, x, y, l, a }] }] }. */
export function loadMolde(rpg, arquivo) {
  return invoke("load_molde", { rpg, arquivo });
}

/** Salva um molde (só no "Salvar" do editor). Sem `arquivo`, cria um novo. Devolve { arquivo, nome }. */
export function saveMolde(rpg, molde, arquivo = null) {
  return invoke("save_molde", { rpg, molde, arquivo });
}

/** Texto inteiro de um .md (com cabeçalho, quebras de linha "\n"), pro editor: { texto }. */
export function readRaw(rpg, path) {
  return invoke("read_raw", { rpg, path });
}

/**
 * Grava um .md que já existe. `original` = o texto que o editor abriu: se o arquivo mudou
 * fora do HUB desde então, dá erro "conflito: ..." e não grava. A versão anterior fica
 * guardada em .hub/versoes/.
 */
export function writeFile(rpg, path, texto, original) {
  return invoke("write_file", { rpg, path, texto, original });
}

/**
 * Grava um .docx que já existe (Uint8Array). `original` = os bytes que o editor abriu: mesmas
 * regras do writeFile (conflito, versão anterior guardada).
 */
export function writeDocx(rpg, path, novo, original) {
  const corpo = new Uint8Array(original.length + novo.length);
  corpo.set(original);
  corpo.set(novo, original.length);
  return invoke("write_docx", corpo, {
    headers: {
      rpg: encodeURIComponent(rpg),
      caminho: encodeURIComponent(path),
      original: String(original.length),
    },
  });
}

/** Avisa o Rust se tem coisa não salva (aí o X da janela pergunta antes de fechar). */
export function setPending(valor) {
  return invoke("set_pending", { valor });
}

/** A primeira tela está desenhada: o Rust mostra a janela principal (abre escondida). */
export function janelaPronta() {
  return invoke("janela_pronta");
}

/** Fecha o app de vez (depois que o mestre confirmou). */
export function closeApp() {
  return invoke("close_app");
}

/** Texto de vários .md de uma vez (pra busca): [{ caminho, texto | null }]. */
export function readTexts(rpg, paths) {
  return invoke("read_texts", { rpg, paths });
}

/** Tamanho e data (ms) de arquivos: [{ caminho, tamanho, modificado }] (os que existem). */
export function fileInfo(rpg, paths) {
  return invoke("file_info", { rpg, paths });
}

/** Cache do RPG em .hub/cache/<nome> (texto JSON), ou null. */
export function loadCache(rpg, nome) {
  return invoke("load_cache", { rpg, nome });
}

export function saveCache(rpg, nome, conteudo) {
  return invoke("save_cache", { rpg, nome, conteudo });
}

/** Dados do RPG guardados na .hub: "mesa" (listas de som) ou "sites" (favoritos). null = ainda não tem. */
export function loadData(rpg, nome) {
  return invoke("load_data", { rpg, nome });
}

export function saveData(rpg, nome, dados) {
  return invoke("save_data", { rpg, nome, dados });
}

/**
 * Estado em jogo de uma ficha .md (`.hub/estado/<ficha>.json`): { versao, numeros, condicoes, notas },
 * ou null se ainda não tem. Erro = estragado ou de versão nova (não gravar por cima).
 */
export function loadEstado(rpg, ficha) {
  return invoke("load_estado", { rpg, ficha });
}

/** Grava o estado da ficha (que tem que existir). O .md não é tocado. */
export function saveEstado(rpg, ficha, dados) {
  return invoke("save_estado", { rpg, ficha, dados });
}

/** Fichas que têm estado guardado em `.hub/estado` mas não existem mais no RPG. */
export function listEstadoOrfao(rpg) {
  return invoke("list_estado_orfao", { rpg });
}

/** Apaga o estado guardado dessas fichas (só se a ficha não existir mais). Devolve quantos. */
export function deleteEstadoOrfao(rpg, fichas) {
  return invoke("delete_estado_orfao", { rpg, fichas });
}

/**
 * Exporta num .json o que foi montado no HUB. partes: { layouts, mesa, sites, portraits,
 * links_camera, cor, card, estado } (true/false). O Rust pergunta onde salvar.
 * Devolve { nome, estados_fora } (estados de ficha que não couberam), ou null se cancelou.
 */
export function exportRpg(rpg, partes) {
  return invoke("export_rpg", { rpg, partes });
}

/**
 * Pergunta qual .json importar e mostra o que entraria, sem gravar: { conteudo, previa }, ou null.
 * previa.card = { entra, ja_tem, jogadores_novos } ou null; previa.capa_faltando;
 * previa.estados = { novos, iguais, ja_tem, sem_ficha, ignorados }.
 */
export function pickImport(rpg) {
  return invoke("pick_import", { rpg });
}

/**
 * Fase G: exporta o pacote da ficha (`texto` = a ficha em branco ou como está; `molde` = o arquivo
 * do molde dela, ou null). O Rust pergunta onde salvar. Devolve o nome do arquivo, ou null.
 */
export function exportFicha(rpg, ficha, texto, molde) {
  return invoke("export_ficha", { rpg, ficha, texto, molde });
}

/** Escolhe um .hubficha e mostra onde cada coisa vai ficar, sem gravar: { id, plano }, ou null. */
export function previewFicha(rpg) {
  return invoke("preview_ficha", { rpg });
}

/**
 * Importa o pacote da prévia `id` (uma vez só). `efeitos` = levar os padrões de efeito (fase F2).
 * → { ficha, molde, fundos, reusados, erro, padroes, erro_padroes }
 */
export function importFicha(rpg, id, efeitos = true) {
  return invoke("import_ficha", { rpg, id, efeitos });
}

/** Cancelou a prévia: o Rust solta o pacote. */
export function cancelFicha() {
  return invoke("cancel_ficha");
}

/**
 * Importa as partes escolhidas (card só completa o vazio; estado só entra em ficha sem estado).
 * Devolve quanto entrou: { layouts, listas, sites, portraits, arranjos, cor, card, estados }.
 */
export function importRpg(rpg, conteudo, partes) {
  return invoke("import_rpg", { rpg, conteudo, partes });
}

// Modo escuro nos sites: vale pros abertos e pros próximos, em todas as janelas.
export const sitesEscuros = () => localStorage.getItem("hub.sitesEscuros") === "sim";

export function setSitesDark(escuro) {
  localStorage.setItem("hub.sitesEscuros", escuro ? "sim" : "nao");
  return invoke("set_sites_dark", { escuro });
}

/** Abre um site (https://...) numa janela separada e isolada. */
export function openSite(url) {
  return invoke("open_site", { url, escuro: sitesEscuros() });
}

/** Abre (ou traz pra frente) a janela "mesa" ou "live". */
export function openWindow(janela) {
  return invoke("open_window", { janela });
}

/** Liga/desliga a tela cheia da tela da live. */
export function toggleFullscreen() {
  return invoke("toggle_fullscreen");
}

// Site dentro de um painel (um navegador por cima da janela). area: { x, y, largura, altura }.
export function openSitePanel(id, url, area) {
  return invoke("open_site_panel", { id, url, area, escuro: sitesEscuros() });
}

/** Com área, mostra ali; com null, esconde (o site continua rodando). */
export function placeSitePanel(id, area) {
  return invoke("place_site_panel", { id, area });
}

/** acao: "voltar" | "avancar" | "recarregar" */
export function navigateSitePanel(id, acao) {
  return invoke("navigate_site_panel", { id, acao });
}

export function closeSitePanel(id) {
  return invoke("close_site_panel", { id });
}

export function closeSitePanels() {
  return invoke("close_site_panels");
}

/** Endereço pra tocar áudio/vídeo do RPG direto do disco, aos pedaços (protocolo `midia:`). */
export function urlMidia(rpg, path) {
  return convertFileSrc(`${rpg}/${path}`, "midia");
}

/** Tem `yt-dlp.exe` no computador? Só olha o PATH (não roda nada). */
export function temYtDlp() {
  return invoke("tem_ytdlp");
}

/** Baixa o áudio do link com o yt-dlp e guarda como `<pasta>/<nome>.<ext>` (nunca substitui). Devolve o caminho. */
export function baixarAudio(rpg, url, pasta, nome) {
  return invoke("baixar_audio", { rpg, url, pasta, nome });
}

/** Para o download que estiver rodando (sem download: não faz nada). */
export function cancelarDownload() {
  return invoke("cancelar_download");
}
