// Só em desenvolvimento, fora do Tauri (abrindo http://127.0.0.1:1420 num navegador comum):
// responde aos comandos com dados falsos pra dar pra ver e testar as telas.
// Nunca entra no app de verdade: main.jsx só carrega isto com import.meta.env.DEV e sem Tauri.
import { mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";

const params = new URLSearchParams(location.search);
// ?cenario=sem-pasta | vazio | sem-layouts | erro
const cenario = params.get("cenario");

let raiz = cenario === "sem-pasta" ? null : "C:\\Usuários\\Mestre\\Documentos\\RPG";

const RPGS = [
  {
    pasta: "Campanha Sombria",
    nome: "Campanha Sombria",
    descricao: "Campanha de fantasia sombria (dados de teste).",
    sistema: "Sistema de teste",
    mestre: "Mestre de teste",
    jogadores: [{ jogador: "Jogadora 1", personagem: "Personagem A" }, { personagem: "Personagem B" }],
  },
  { pasta: "Heróis", nome: "Heróis" },
  {
    pasta: "RPG Teste",
    nome: "RPG Teste",
    descricao:
      "RPG de exemplo do HUB, com um caso de cada regra de leitura da pasta. Descrição longa pra testar o corte em duas linhas do cartão.",
    capa: "midia/mapa.png",
  },
];

// Mesma árvore que o Rust devolve pro exemplo/RPG Teste.
const md = (caminho, nome) => ({ tipo: "arquivo", nome, caminho, extensao: "md" });
const ARVORE = [
  { tipo: "pasta", nome: "bestiario", caminho: "bestiario", filhos: [md("bestiario/lobo-sombrio.md", "lobo-sombrio")] },
  { tipo: "pasta", nome: "encontros", caminho: "encontros", filhos: [md("encontros/emboscada.md", "emboscada")] },
  {
    tipo: "pasta", nome: "midia", caminho: "midia",
    filhos: [
      { tipo: "arquivo", nome: "manual", caminho: "midia/manual.pdf", extensao: "pdf" },
      { tipo: "arquivo", nome: "mapa", caminho: "midia/mapa.png", extensao: "png" },
      { tipo: "arquivo", nome: "nevoa", caminho: "midia/nevoa.mp4", extensao: "mp4" },
    ],
  },
  {
    tipo: "pasta", nome: "personagens", caminho: "personagens",
    filhos: [
      { tipo: "pasta", nome: "jogadores", caminho: "personagens/jogadores", filhos: [md("personagens/jogadores/heroi-teste.md", "heroi-teste")] },
      { tipo: "pasta", nome: "npcs", caminho: "personagens/npcs", filhos: [md("personagens/npcs/taverneiro.md", "taverneiro")] },
    ],
  },
  {
    tipo: "pasta", nome: "reinos", caminho: "reinos",
    filhos: [
      md("reinos/ilha-sul/ilha-sul.md", "ilha-sul"),
      {
        tipo: "pasta", nome: "reino-norte", caminho: "reinos/reino-norte", pagina: "reinos/reino-norte/reino-norte.md",
        filhos: [
          {
            tipo: "pasta", nome: "cidades", caminho: "reinos/reino-norte/cidades",
            filhos: [
              md("reinos/reino-norte/cidades/01-vila-alta.md", "vila-alta"),
              md("reinos/reino-norte/cidades/02-porto-cinza.md", "porto-cinza"),
              md("reinos/reino-norte/cidades/forte-sul.md", "forte-sul"),
            ],
          },
        ],
      },
    ],
  },
  {
    tipo: "pasta", nome: "sistemas", caminho: "sistemas",
    filhos: [
      md("sistemas/combate.md", "combate"),
      {
        tipo: "pasta", nome: "alquimia", caminho: "sistemas/alquimia",
        filhos: [
          md("sistemas/alquimia/alquimia-geral.md", "Alquimia (Mestre)"),
          { tipo: "arquivo", nome: "alquimia-rustica", caminho: "sistemas/alquimia/alquimia-rustica.pdf", extensao: "pdf" },
        ],
      },
      md("sistemas/magia.md", "magia"),
    ],
  },
  {
    tipo: "pasta", nome: "sons", caminho: "sons",
    filhos: ["batida na porta", "musica de teste", "vento"].map((nome) => ({
      tipo: "arquivo", nome, caminho: `sons/${nome}.mp3`, extensao: "mp3",
    })),
  },
  { tipo: "arquivo", nome: "notas", caminho: "notas.docx", extensao: "docx" },
];

// Textos trocados pelo console (pra testar o "arquivo mudou"): __textosMock["sistemas/magia.md"] = "# Novo"
const TEXTOS = {};
window.__textosMock = TEXTOS;

function textoDe(caminho) {
  if (TEXTOS[caminho]) return TEXTOS[caminho];
  const nome = caminho.split("/").pop().replace(/\.md$/, "");
  if (caminho === "sistemas/combate.md") {
    return `# Combate

1. Todos rolam **iniciativa** (1d20 + Agilidade).
2. Na sua vez: um movimento e uma ação.

| Ação | Custo |
|---|---|
| Atacar | ação |
| Beber poção | movimento |

Veja também [Magia](magia.md) e o [Lobo Sombrio](../bestiario/lobo-sombrio.md).
Link externo (não navega): [site](https://exemplo.com).

![mapa](../midia/mapa.png)
`;
  }
  return `# ${nome}\n\n> Texto de exemplo do mock (\`${caminho}\`).\n\nLorem ipsum dolor sit amet, consectetur adipiscing elit.\n`;
}

function todosCaminhos(nos, out = new Set()) {
  for (const no of nos) {
    out.add(no.pagina ?? no.caminho);
    if (no.filhos) todosCaminhos(no.filhos, out);
  }
  return out;
}
const EXISTEM = todosCaminhos(ARVORE);

// Caches (.hub/cache) em memória
const CACHES = new Map();
window.__cachesMock = CACHES;

// Layouts em memória (somem ao recarregar a página).
// grade(["a.md", ["b.png", "c.md"]]): a do lado de uma coluna com b em cima de c
function grade(partes) {
  const panels = {};
  let n = 0;
  const no = (p) => {
    if (Array.isArray(p)) return { type: "branch", size: 500, data: p.map(no) };
    const id = `${p}#${++n}`;
    const [nome, extensao] = p.split("/").pop().split(".");
    panels[id] = { id, contentComponent: "arquivo", title: nome, params: { caminho: p, extensao, nome } };
    return { type: "leaf", size: 500, data: { id: String(n), views: [id], activeView: id } };
  };
  return { grid: { root: no(partes), width: 1000, height: 750, orientation: "HORIZONTAL" }, panels, activeGroup: "1" };
}
const layouts = new Map([
  ["Combate.json", { versao: 1, nome: "Combate", dockview: grade(["sistemas/combate.md", ["midia/mapa.png", "bestiario/lobo-sombrio.md"]]), modificado: Date.now() - 3600e3 }],
  ["Sessão 2.json", { versao: 1, nome: "Sessão 2", dockview: grade(["midia/manual.pdf", "notas.docx", "encontros/emboscada.md"]), modificado: Date.now() - 86400e3 * 3 }],
  ["Sessão em Pedravale.json", { versao: 1, nome: "Sessão em Pedravale", dockview: null, modificado: Date.now() - 86400e3 * 9 }],
]);

function nomeLivre(nome) {
  const base = nome.replace(/[\\/:*?"<>|]/g, "").trim() || "Layout";
  for (let n = 0; ; n++) {
    const sufixo = n ? ` (${n})` : "";
    const arquivo = `${base}${sufixo}.json`;
    if (![...layouts.keys()].some((k) => k.toLowerCase() === arquivo.toLowerCase())) {
      return { arquivo, nome: `${nome}${sufixo}` };
    }
  }
}

mockIPC((cmd, args) => {
  if (cenario === "erro" && cmd !== "get_root") {
    throw "não foi possível ler: C:\\Usuários\\Mestre\\Documentos\\RPG";
  }
  switch (cmd) {
    case "get_root":
      return raiz;
    case "pick_root":
      raiz = "C:\\Usuários\\Mestre\\Documentos\\RPG";
      return raiz;
    case "list_rpgs":
      return cenario === "vazio"
        ? []
        : RPGS.map((r) => ({ ...r, ...JSON.parse(localStorage.getItem(`mock.rpg.${r.pasta}`)) }));
    case "get_tree":
      return ARVORE;
    case "read_file":
      if (!EXISTEM.has(args.path)) throw `não encontrado: ${args.path}`;
      return { caminho: args.path, cabecalho: {}, conteudo: textoDe(args.path) };
    case "read_raw":
      if (!EXISTEM.has(args.path)) throw `não encontrado: ${args.path}`;
      if (!args.path.endsWith(".md")) throw `caminho inválido: ${args.path}`;
      return { texto: textoDe(args.path) };
    case "write_file": {
      if (!EXISTEM.has(args.path)) throw `não encontrado: ${args.path}`;
      if (textoDe(args.path) !== args.original) throw `conflito: ${args.path} mudou fora do HUB`;
      TEXTOS[args.path] = args.texto;
      setTimeout(() => window.__simularMudanca(args.rpg, [args.path]), 300);
      return null;
    }
    case "read_texts":
      return args.paths.map((c) => ({
        caminho: c,
        texto: EXISTEM.has(c) && c.endsWith(".md") ? textoDe(c) : null,
      }));
    case "file_info":
      return args.paths.filter((c) => EXISTEM.has(c)).map((c) => ({ caminho: c, tamanho: 1000, modificado: 1 }));
    case "load_cache":
      return CACHES.get(`${args.rpg}/${args.nome}`) ?? null;
    case "save_cache":
      CACHES.set(`${args.rpg}/${args.nome}`, args.conteudo);
      return null;
    case "set_pending":
      window.__pendente = args.valor;
      return null;
    case "janela_pronta":
      window.__janelaPronta = (window.__janelaPronta ?? 0) + 1;
      return null;
    case "close_app":
      console.info("[HUB mock] close_app");
      window.__fechou = true;
      return null;
    case "read_file_bytes":
      // bytes de verdade: o Vite serve os arquivos do exemplo/ do repo
      if (!EXISTEM.has(args.path)) throw `não encontrado: ${args.path}`;
      return fetch(`/exemplo/RPG Teste/${args.path}`).then((r) => {
        if (!r.ok) throw `não encontrado: ${args.path}`;
        return r.arrayBuffer();
      });
    // mesa de som: no localStorage, pra valer entre abas (?janela=mesa e ?janela=live)
    case "load_data":
      return JSON.parse(localStorage.getItem(`mock.${args.nome}.${args.rpg}`));
    case "save_data":
      localStorage.setItem(`mock.${args.nome}.${args.rpg}`, JSON.stringify(args.dados));
      return null;
    case "load_estado":
      return JSON.parse(localStorage.getItem(`mock.estado.${args.rpg}.${args.ficha}`));
    case "save_estado":
      localStorage.setItem(`mock.estado.${args.rpg}.${args.ficha}`, JSON.stringify(args.dados));
      return null;
    case "list_estado_orfao": {
      const pre = `mock.estado.${args.rpg}.`;
      return Object.keys(localStorage)
        .filter((k) => k.startsWith(pre) && !EXISTEM.has(k.slice(pre.length)))
        .map((k) => k.slice(pre.length));
    }
    case "delete_estado_orfao":
      for (const f of args.fichas) localStorage.removeItem(`mock.estado.${args.rpg}.${f}`);
      return args.fichas.length;
    case "export_rpg":
      return { nome: `${args.rpg} - HUB.json`, estados_fora: 0 };
    case "pick_import":
      return {
        conteudo: "{}",
        previa: {
          rpg: "RPG do amigo",
          layouts: [{ nome: "Combate", igual: false }, { nome: "Taverna", igual: false }],
          listas: [{ nome: "Cidade", igual: true }],
          sites: [{ nome: "Roll20", igual: false }],
          cor: "azul",
          sites_nos_layouts: ["https://tabletopaudio.com/"],
          faltando: ["mapas/castelo.png", "sons/chuva.mp3"],
          portraits: [],
          links_camera: false,
          card: { entra: ["descricao", "sistema"], ja_tem: ["mestre"], jogadores_novos: 2 },
          capa_faltando: "imagens/capa.png",
          estados: { novos: ["personagens/lyra.md"], iguais: 1, ja_tem: ["personagens/bran.md"], sem_ficha: ["npcs/velho.md"], ignorados: 1 },
        },
      };
    case "import_rpg":
      return { layouts: args.partes.layouts ? 2 : 0, listas: 0, sites: args.partes.sites ? 1 : 0, cor: args.partes.cor ? "azul" : null, portraits: 0, arranjos: 0, card: args.partes.card ? { descricao: "Do amigo", sistema: "D20" } : null, estados: args.partes.estado ? 1 : 0 };
    case "open_site_panel":
    case "place_site_panel":
    case "navigate_site_panel":
    case "close_site_panel":
    case "close_site_panels":
      (window.__sitesMock ??= []).push([cmd, args]);
      return null;
    case "set_sites_dark":
      return null;
    case "open_site":
      console.info("[HUB mock] open_site", args.url);
      window.__site = args.url;
      return null;
    case "open_window":
      window.open(`?janela=${args.janela}`, args.janela);
      return null;
    case "toggle_fullscreen":
      return null;
    case "list_templates":
      return [{ arquivo: "Encontro.md", nome: "Encontro" }];
    case "create_file": {
      const base = args.nome.replace(/\.md$/i, "").replace(/[\/:*?"<>|]/g, "").trim();
      if (!base) throw `caminho inválido: ${args.nome}`;
      const caminho = (args.pasta ? `${args.pasta}/` : "") + `${base}.md`;
      if ([...EXISTEM].some((c) => c.toLowerCase() === caminho.toLowerCase())) throw `já existe: ${caminho}`;
      EXISTEM.add(caminho);
      TEXTOS[caminho] = args.texto ? args.texto : args.modelo
        ? `# ${base}

- **Onde:**
- **Inimigos:**
- **Recompensa:**
`
        : `# ${base}
`;
      // põe na árvore (na pasta certa) e avisa como o vigia de verdade faria
      const no = { tipo: "arquivo", nome: base, caminho, extensao: "md" };
      const acharPasta = (nos) => {
        for (const n of nos) {
          if (n.tipo !== "pasta") continue;
          if (n.caminho === args.pasta) return n;
          const f = acharPasta(n.filhos);
          if (f) return f;
        }
        return null;
      };
      (args.pasta ? acharPasta(ARVORE)?.filhos : ARVORE)?.push(no);
      setTimeout(() => window.__simularMudanca(args.rpg, [caminho]), 300);
      return caminho;
    }
    case "list_layouts":
      if (cenario === "sem-layouts" || args.rpg === "Heróis") return [];
      return [...layouts]
        .map(([arquivo, l]) => ({ arquivo, nome: l.nome, modificado: l.modificado }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { numeric: true }));
    case "load_layout": {
      const l = layouts.get(args.arquivo);
      if (!l) throw `não encontrado: ${args.arquivo}`;
      return { versao: l.versao, nome: l.nome, dockview: l.dockview };
    }
    case "save_layout": {
      const { arquivo, nome } = args.arquivo
        ? { arquivo: args.arquivo, nome: args.nome }
        : nomeLivre(args.nome);
      const modificado = Date.now();
      layouts.set(arquivo, { versao: 1, nome, dockview: args.dockview, modificado });
      window.__ultimoLayoutSalvo = { versao: 1, nome, dockview: args.dockview };
      return { arquivo, nome, modificado };
    }
    case "delete_layout":
      if (!layouts.delete(args.arquivo)) throw `não encontrado: ${args.arquivo}`;
      return null;
    default:
      throw `comando sem mock: ${cmd}`;
  }
}, { shouldMockEvents: true });

// Áudio e vídeo: o Vite serve os arquivos do exemplo/ ("RPG/pasta/arquivo" → sem o nome do RPG)
window.__TAURI_INTERNALS__.convertFileSrc = (caminho) =>
  `/exemplo/RPG Teste/${caminho.split("/").slice(1).join("/")}`;

// Simular uma mudança no disco pelo console: __simularMudanca("RPG Teste", ["sistemas/magia.md"])
window.__simularMudanca = (rpg, caminhos) =>
  emit("hub://mudou", { mudancas: [{ rpg, caminhos }], tudo: false });
// Simular o X da janela: __simularFechar()
window.__simularFechar = () => (window.__pendente ? emit("hub://fechar", null) : (window.__fechou = true));
// Arquivos "existentes" no mock (dá pra apagar um pra testar o "não encontrado")
window.__arquivosMock = EXISTEM;

console.info("[HUB] rodando fora do Tauri: usando dados falsos (src/dev/mock.js)");
