# Briefing: HUB de RPG (escudo de mestre local)

> Escrito em 01/dez/2026. Copie este arquivo pra raiz do repo `hub-rpg`. Pra usar no Claude Code: "siga o BRIEFING.md, etapa N". Uma etapa por conversa.

## Só local

Este projeto é um app de desktop (Tauri) que roda só na máquina de quem usa. Não gastar tempo com servidor remoto, deploy, domínio, banco de dados, login, Docker ou nuvem. **Não existe servidor HTTP:** o front (React) chama funções em Rust direto pelo `invoke` do Tauri, e o Rust lê as pastas do próprio PC. Persistência = arquivos nas pastas (`.md`, `.json`). Se alguma etapa parecer pedir infraestrutura, a resposta é: não precisa.

## Estrutura de diretórios

### Repo do HUB

```
hub-rpg/
├─ BRIEFING.md
├─ README.md
├─ package.json                   ← front + scripts do Tauri
├─ vite.config.js
├─ index.html
├─ .gitignore
├─ Abrir HUB.bat                 ← duplo clique: confere dependências e roda o modo dev
├─ src/                           ← front (React)
│  ├─ main.jsx
│  ├─ App.jsx                     ← rotas: Início → RPG → Layout
│  ├─ pages/
│  │  ├─ Home.jsx                 ← lista de RPGs + "Trocar pasta"
│  │  ├─ Layouts.jsx              ← layouts do RPG + "Criar layout"
│  │  └─ Workspace.jsx            ← sidebar + dockview
│  ├─ components/
│  │  ├─ Sidebar.jsx
│  │  └─ Dialogo.jsx              ← pedir nome / confirmar (sem prompt() do navegador)
│  ├─ dnd.js                      ← arrastar item da sidebar (tipo application/x-hub-item)
│  ├─ viewers/
│  │  ├─ registry.js              ← extensão → viewer
│  │  ├─ caminhos.js              ← links relativos entre arquivos
│  │  ├─ MarkdownViewer.jsx
│  │  ├─ PdfViewer.jsx
│  │  └─ ImageViewer.jsx
│  ├─ api.js                      ← único lugar que chama invoke() do Tauri
│  ├─ store.js                    ← zustand (navegação entre telas)
│  ├─ styles.css
│  └─ dev/mock.js                 ← só dev, fora do Tauri: dados falsos pra ver as telas no navegador
├─ src-tauri/                     ← backend (Rust)
│  ├─ Cargo.toml
│  ├─ tauri.conf.json
│  ├─ capabilities/default.json   ← permissões do app (mínimas)
│  └─ src/
│     ├─ main.rs
│     ├─ lib.rs                   ← registra os comandos
│     ├─ config.rs                ← pasta raiz (AppData) ou exemplo/
│     ├─ error.rs                 ← erros em português pro front
│     ├─ paths.rs                 ← resolve e valida caminhos (bloqueia ../)
│     ├─ sort.rs                  ← ordem sem acento/maiúscula, números naturais
│     ├─ frontmatter.rs           ← cabeçalho dos .md (titulo, ordem, oculto, icone)
│     ├─ tree.rs                  ← regras de leitura da pasta
│     ├─ commands/
│     │  ├─ root.rs               ← get_root, pick_root (seletor de pasta no Rust)
│     │  ├─ rpgs.rs               ← list_rpgs
│     │  ├─ tree.rs               ← get_tree
│     │  ├─ file.rs               ← read_file, read_file_bytes, create_file
│     │  └─ layouts.rs            ← list/load/save/delete_layout
│     └─ watcher.rs               ← notify + eventos do Tauri
└─ exemplo/
   └─ RPG Teste/                  ← tem um caso de cada regra de leitura
      ├─ .hub/                    ← ✎ pasta administrada pelo HUB
      │  ├─ rpg.json              ← ✎ nome, descrição, capa
      │  └─ layouts/
      │     └─ Sessão Exemplo.json ← ✎
      ├─ sistemas/
      │  ├─ magia.md
      │  ├─ combate.md            (cabeçalho: ordem: 1)
      │  └─ alquimia/
      │     ├─ alquimia-geral.md  (cabeçalho: titulo: "Alquimia (Mestre)")
      │     └─ alquimia-rustica.pdf
      ├─ reinos/
      │  ├─ reino-norte/
      │  │  ├─ reino-norte.md     ← página da pasta
      │  │  └─ cidades/
      │  │     ├─ 02-porto-cinza.md
      │  │     ├─ 01-vila-alta.md
      │  │     └─ forte-sul.md    ← sem prefixo, fica por último
      │  └─ ilha-sul/
      │     └─ ilha-sul.md        ← pasta só com a própria página: vira item
      ├─ personagens/
      │  ├─ jogadores/
      │  │  ├─ heroi-teste.md
      │  │  └─ rascunho.md        (cabeçalho: oculto: true)
      │  └─ npcs/
      │     └─ taverneiro.md
      ├─ bestiario/
      │  └─ lobo-sombrio.md
      ├─ encontros/
      │  ├─ emboscada.md
      │  └─ vazios/
      │     └─ .gitkeep           ← mantém a pasta no git; ignorado, pasta não aparece
      ├─ midia/
      │  ├─ mapa.png
      │  ├─ manual.pdf
      │  └─ Thumbs.db             ← lixo do sistema, ignorado
      └─ notas.docx               ← abre no leitor de .docx (só leitura)
```

O Git não guarda pasta vazia, então pasta vazia de exemplo leva um `.gitkeep`. Como começa com `.`, a leitura já ignora (o HUB nunca cria `.gitkeep` nas pastas do usuário).

### Pasta de RPGs do usuário (fora do repo)

```
Documents/RPG/                    ← pasta raiz escolhida no app
├─ Campanha Sombria/
│  ├─ .hub/
│  │  ├─ rpg.json
│  │  ├─ layouts/
│  │  └─ estado/                  ← só na etapa 10
│  ├─ sistemas/ …
│  ├─ reinos/ …
│  ├─ personagens/ …
│  └─ bestiario/ …
└─ Heróis/
   └─ …
```

`.hub/` é a pasta que o HUB administra (layouts, estado, versões): lá ele cria, sobrescreve e apaga à vontade. Fora dela, ele só cria `.md` novo (etapa 8) e edita `.md` quando o mestre clica em Salvar no editor. Nunca apaga nem renomeia arquivo do RPG. Pastas e arquivos que começam com `.` não aparecem na sidebar.

### Como o HUB lê uma pasta (exemplo)

O que está no disco:

```
Campanha Sombria/
L .hub/
  L rpg.json
  L layouts/
    L combate.json
L Sistemas/
  L Alquimia/
    L Alquimia Rustica.pdf
    L Alquimia Geral.md          (cabeçalho: titulo: "Alquimia (Mestre)", ordem: 1)
    L sigilos.png
  L Paladinos.md
L Reinos/
  L Pedravale/
    L Pedravale.md
    L Cidades/
      L Forte Velho.md
      L 02-Vila do Moinho.md
      L 01-Porto Raso.md
  L Ventoluz/
    L Ventoluz.md
L Personagens/
  L NPCs/
    L Marta.md
  L Jogadores/
    L Caio.md
    L Bruna.md
    L rascunho.md                (cabeçalho: oculto: true)
L Bestiario/
  L Culto das Cinzas/
    L Carniçal.md
L notas.docx
L Thumbs.db
```

O que aparece na sidebar:

```
Campanha Sombria
L Bestiario
  L Culto das Cinzas
    L Carniçal                    [md]
L Personagens
  L Jogadores
    L Bruna                     [md]
    L Caio                    [md]
  L NPCs
    L Marta                        [md]
L Reinos
  L Pedravale                      [md: Pedravale.md abre ao clicar na pasta]
    L Cidades
      L Porto Raso                [md]
      L Vila do Moinho            [md]
      L Forte Velho                [md]
  L Ventoluz                       [md: Ventoluz.md]
L Sistemas
  L Alquimia
    L Alquimia (Mestre)            [md]
    L Alquimia Rustica             [pdf]
    L sigilos                      [img]
  L Paladinos                      [md]
L notas                            [sem viewer: aparece apagado, não abre]
```

Regras que o exemplo mostra:

- **Pasta vira grupo (dropdown); arquivo vira item.** `Sistemas/Alquimia/Alquimia Rustica.pdf` = pasta mãe › pasta filha › arquivo. O nome mostrado é o nome do arquivo sem extensão.
- **Ordem, dentro de cada nível:**
  1. itens com `ordem` no cabeçalho, pelo número (vale pra pasta também, via página da pasta);
  2. pastas;
  3. arquivos com prefixo numérico, pelo número;
  4. o resto.

  Dentro de cada grupo, alfabética pelo nome mostrado (já com `titulo` aplicado), sem diferenciar maiúscula, ignorando acento e com números em ordem natural (`2` antes de `10`).
- **Prefixo numérico** (`01-`, `02-`; regex `^\d+-`) define a ordem e some do nome mostrado (por isso Forte Velho fica por último).
- **Cabeçalho manda mais que o nome do arquivo:** `titulo` troca o nome, `ordem` passa na frente, `oculto: true` esconde.
- **Pasta com arquivo de mesmo nome** (`Pedravale/Pedravale.md`): o arquivo vira a página da pasta. Clicar na pasta abre ele, e ele não aparece repetido como item. O cabeçalho dele vale pra pasta (`titulo`, `ordem`, `oculto`). Se a pasta só tem a própria página (`Ventoluz/Ventoluz.md`), ela aparece como item simples, sem dropdown.
- **Ignorados:** tudo que começa com `.` (como `.hub/` e `.gitkeep`) e lixo do sistema (`Thumbs.db`, `desktop.ini`, `.DS_Store`).
- **Formato sem viewer** (ex.: `.xlsx`, `.mp3`): aparece apagado e não abre. Formato novo começa a funcionar quando ganhar um viewer. (`notas.docx` era o exemplo disso; desde a v0.3.0 o `.docx` abre no leitor.)
- **Pasta vazia** (ou só com arquivos ignorados) não aparece.
- **Cada item guarda o caminho relativo** à pasta do RPG (ex.: `Reinos/Pedravale/Cidades/Forte Velho.md`), sempre com `/`. É esse caminho que vai do front pro Rust e pro JSON do layout; nunca o caminho absoluto.

## Repositório e instalação

- **Repo próprio, privado no GitHub,** sem conteúdo de nenhum RPG real. Nome sugerido: `hub-rpg`.
- **RPG de exemplo dentro do repo:** `exemplo/RPG Teste/`, com um caso de cada regra de leitura. Serve pra testar as funcionalidades e como base fixa dos testes automatizados.
- **Pasta raiz dos RPGs:**
  - Escolhida no próprio app, com o seletor de pasta do sistema (botão "Trocar pasta" na tela inicial).
  - Fica salva fora do repo, na pasta de configuração do app (`%APPDATA%\app.hubrpg\config.json` no Windows; o nome vem do `identifier` do Tauri).
  - Sem pasta escolhida: em modo dev, usa `exemplo/`; no app instalado, a tela inicial pede pra escolher.
- **Uso no dia a dia:** instalar o `.exe` gerado pelo `npm run tauri build`. Pra atualizar, gerar e instalar o novo. Nada de rodar o app de uso a partir da pasta do código.
- **`.gitignore` mínimo:** `node_modules/`, `dist/`, `src-tauri/target/`, `.env`, e `.hub/` fora da pasta `exemplo/`.
- **README** com: requisitos, `npm install`, `npm run tauri dev`, `npm run tauri build`, onde fica o `.exe` gerado e como atualizar.
- **Requisitos pra desenvolver (Windows):** Node LTS, Rust (`rustup`), Visual Studio Build Tools (2026 ou mais novo; o pacote 2022 do winget falha) com "Desenvolvimento para desktop com C++", WebView2 (já vem no Windows 10/11 atualizado). Quem só usa o `.exe` não precisa de nada disso.

## O que é

Um escudo de mestre que roda no PC. Lê pastas de documentos de RPG e mostra o conteúdo em painéis que você monta, redimensiona e salva. É genérico: serve pra qualquer RPG e pra colegas usarem com as pastas deles.

## Fluxo de uso

1. **Tela inicial:** título e a lista de RPGs. Cada subpasta da pasta raiz é um RPG (ex.: `Campanha Sombria`, `Heróis`). Botão "Trocar pasta".
2. **Tela de layouts do RPG:** lista os layouts salvos daquele RPG, com o botão "Criar layout" (aparece em destaque se não houver nenhum).
3. **Layout aberto:**
   - Sidebar à esquerda, que dá pra ocultar, com a árvore de pastas do RPG.
   - Arrastar um item da sidebar pra área central abre em tela cheia.
   - Arrastar outro pra borda de um painel divide ali; dá pra dividir de novo, inserir entre dois e arrastar as bordas pra redimensionar.
   - Salvar o arranjo como layout ("Combate", "Sessão em Pedravale") e abrir tudo de uma vez depois.
   - O arquivo do layout tem o nome do jeito que a pessoa digitou, com acento e espaço (`Sessão em Pedravale.json`); só tira os caracteres que o Windows proíbe (`\ / : * ? " < > |`). Nome repetido ganha ` (1)`, ` (2)`... no fim. "Salvar" num layout já aberto sobrescreve o próprio arquivo.
   - Se um painel aponta pra arquivo que não existe mais, ele abre com o aviso "arquivo não encontrado" em vez de quebrar o layout.
4. **Criar conteúdo pelo HUB:** um encontro novo, por exemplo, vira um arquivo novo na pasta.

## Regras

- **A pasta é a fonte.** O HUB lê, cria `.md` novo e edita `.md` só quando o mestre salva no editor; nunca apaga nem renomeia. Antes de gravar, guarda a versão anterior em `.hub/versoes/<caminho>/<data UTC>.md` (as 20 últimas) e recusa se o arquivo mudou fora do HUB desde que o editor abriu (conflito). Dentro de `.hub/` ele altera o que quiser.
- **Sidebar = pastas.** `sistemas/alquimia/rustica.md` aparece como Sistemas › Alquimia › Rustica. Cabeçalho (frontmatter) opcional só ajusta a exibição: `titulo`, `ordem`, `oculto`, `icone`. Sem cabeçalho, usa o nome do arquivo.
- **Config:** só a pasta raiz (ver "Repositório e instalação"). Cada subpasta é um RPG. Capa e descrição opcionais em `<rpg>/.hub/rpg.json`.
- **Layouts ficam dentro da pasta do RPG:** `<rpg>/.hub/layouts/*.json`. Quem copia a pasta leva os layouts.
- **Formatos:** markdown primeiro; depois PDF e imagem. Cada formato é um "viewer" registrado no front (`src/viewers/registry.js`); formato novo = viewer novo, sem mexer no resto. O Rust só entrega o conteúdo (texto ou bytes); não sabe nada de formato além de "tem viewer ou não", e essa lista de extensões vem do front.
- **Nada específico de um RPG no código.** Nem taxonomia, nem nome de pasta fixo.
- **Arrastar no Windows:** a janela do Tauri precisa de `"dragDropEnabled": false` (`tauri.conf.json`); senão o Tauri captura todo arrasto e o arrastar da sidebar pros painéis não funciona.
- **Fronteira front ↔ Rust:** todo acesso a disco passa por comandos Rust próprios do HUB, chamados só a partir de `src/api.js`. O front não recebe o plugin genérico de arquivos do Tauri (`fs`); as `capabilities` liberam só o necessário (comandos do HUB, seletor de pasta).
- **Segurança:** não há servidor, então nenhum site consegue falar com o HUB. O que resta é não deixar um caminho vindo do front sair da pasta raiz:
  - bloquear `..`, caminho absoluto, letra de unidade (`C:`), caminho de rede (`\\`) e `:` no nome;
  - depois de montar o caminho, conferir com `canonicalize` que o destino final (depois de atalhos/symlinks) continua dentro da raiz;
  - o nome do RPG passa pela mesma validação.

  Ter teste pra isso.
- **Caminhos:** sempre com `std::path::Path`/`PathBuf` no Rust (Windows, Mac e Linux). Nunca juntar string com `/` ou `\`. No front e no JSON, caminho relativo com `/`.
- **Sem rede, menos nos sites que o mestre abre** (etapa 13). O resto do HUB não usa internet e não se integra ao Roll20: cada pessoa roda o próprio HUB.

## Stack

| Peça | Escolha | Por quê |
|---|---|---|
| App | Tauri 2 | `.exe` leve, sem servidor, seletor de pasta nativo |
| Backend | Rust (comandos do Tauri) | Lê e grava as pastas do PC |
| Varrer pastas | `std::fs::read_dir` | A árvore é recursiva e pequena; não precisou de crate |
| Cabeçalho | `gray_matter` + `serde` | Frontmatter dos `.md` |
| Ordenação | `unicode-normalization` + comparação natural própria (`sort.rs`) | Ordem ignorando acento e maiúscula, `2` antes de `10` |
| JSON | `serde_json` | Layouts, `rpg.json`, estado |
| Ao vivo | `notify-debouncer-mini` (300 ms) + evento `hub://mudou` | Vigia a pasta raiz inteira; o front recarrega sidebar, painéis e listas (`src/mudancas.js`) |
| Seletor de pasta | `tauri-plugin-dialog`, chamado só pelo Rust | Escolher a pasta raiz; o front não recebe permissão de diálogo nem manda caminho de pasta |
| Front | React + Vite | Padrão, muito material |
| Painéis | `dockview-react` (v8; o pacote `dockview` virou só o núcleo) | Divide, insere, redimensiona, abas, layout em JSON (`toJSON`/`fromJSON`). Arrasto externo com `dndStrategy="html5"` + `onUnhandledDragOver` |
| Markdown | react-markdown + remark-gfm | Tabelas das fichas |
| PDF | react-pdf v11 (recebe os bytes do Rust) | Viewer de PDF. Usar `suspense={false}` no `Document` (com Suspense o painel remonta e entra em loop). Fontes/cmaps/wasm do pdf.js servidos localmente em `/pdfjs/` (plugin no `vite.config.js`); a CSP tem `'wasm-unsafe-eval'` pros decodificadores |
| Imagem | bytes do Rust (`read_file_bytes`, chega como `ArrayBuffer`) → `Blob` → `<img>` | Sem abrir o disco inteiro pro front. Vale pra imagem no markdown e capa do `rpg.json` |
| Busca | Fuse.js | Busca aproximada (a decidir se entra e em que etapa) |
| Estado | zustand | Estado de interface |
| Testes | `cargo test` (Rust) + `node --test` (contas puras do front, como `src/som/tempo.test.js`); os dois rodam no `npm test` | Testes de atalho usam junction (`mklink /J`), que não pede administrador |
| Ver telas sem o Tauri | `mockIPC` de `@tauri-apps/api/mocks` (`src/dev/mock.js`) | Abrir `http://127.0.0.1:1420` num navegador com o modo dev rodando |

## Etapas

Cada uma termina com o critério de pronto atendido e testes passando.

**Andamento (04/dez/2026):** ✅ pronta, ⬜ falta fazer.

- **Prontas:** etapas 0 a 9, 11 (introdução), 12 (mesa de som e tela da live), 13 (sites) e 15 (exportar e importar), mais edição de `.md` e `.docx`, busca e o visual com guia e dicas.
- **Faltam:** 10 (ficha controlável) e 14 (portraits). A conferir: a emenda do loop dos vídeos da live. Ideias pra depois: busca numa pasta e, na etapa 12, pastas na fila de imagens, link na live, abertura da live, ajustes da troca entre fundos, efeitos de som na hora e baixar áudio por link.
- **Feito em 07/dez/2026 (falta o mestre ouvir):** passagem entre músicas na hora, com o botão "Passar agora" (etapa 12).
- **Conferido pelo mestre (07/dez/2026):** a tela da live numa chamada do Discord fica boa, e o `.docx` editado no HUB abre no Word (edição simples).
- **Instalador:** `HUB de RPG_0.5.0_x64-setup.exe`, na pasta principal (gerado por `Gerar instalador.bat`), com tudo que está pronto acima.

Como ficou o layout aberto (etapas 4 e 5): clicar num item abre como aba na área ativa (se já estiver aberto, só traz pra frente); arrastar solta onde cair (centro = aba, borda = divide). Links entre `.md` abrem num painel novo; links externos não navegam. "Salvar" (Ctrl+S) sobrescreve o layout aberto; layout novo pede nome. "Salvar como…" sempre cria outro. Sair com mudanças não salvas pergunta antes (tamanhos de painel não contam como mudança). Layouts podem ser apagados na tela do RPG, com confirmação.

0. ✅ **Repo.** Projeto Tauri 2 + React + Vite, `.gitignore`, README e o `exemplo/RPG Teste/` completo, já com um caso de cada regra de leitura (ver a árvore acima). Pronto: `npm run tauri dev` abre a janela sem erro, sem pasta configurada (usando `exemplo/`).
1. ✅ **Backend.** Comandos `list_rpgs` (subpastas da raiz), `get_tree(rpg)` (árvore) e `read_file(rpg, path)` (conteúdo + cabeçalho). Pronto: devolve a árvore do `RPG Teste`; `path = "../x"` dá erro. Testes (`cargo test`) da validação de caminho e da árvore, cobrindo cada regra de "Como o HUB lê uma pasta".
2. ✅ **Tela inicial** com os RPGs e o botão "Trocar pasta" (seletor nativo via `tauri-plugin-dialog`, salva em `%APPDATA%\app.hubrpg\config.json`).
3. ✅ **Tela de layouts** do RPG, com "Criar layout" (comando `list_layouts`). "Criar layout" abre um layout novo, sem nome; o nome é pedido ao salvar (etapa 5).
4. ✅ **Layout livre:** sidebar (ocultável) + dockview + viewer de markdown. Arrastar da sidebar abre; arrastar pra borda divide.
5. ✅ **Salvar e carregar layouts** em `.hub/layouts/`. Formato: `{ "versao": 1, "nome": "...", "dockview": <toJSON do dockview> }`. O `Sessão Exemplo.json` do exemplo ainda está com `dockview: null`; preencher nesta etapa.
6. ✅ **Viewers de PDF e imagem** (comando `read_file_bytes`).
7. ✅ **Watcher:** `notify` no Rust + evento do Tauri pro front.
8. ✅ **Criar conteúdo** pelo HUB (comando `create_file`: só cria; recusa se o arquivo já existir). Feito como "+ Novo arquivo" na sidebar (e "+" em cada pasta): nome, pasta e modelo. Modelos = `.md` em `<rpg>/.hub/modelos/`, com `{{nome}}` trocado pelo nome digitado; nada de modelo fixo no código.
✅ **Editar `.md` (depois da 9):** botão "Editar" no painel de markdown mostra o texto cru (cabeçalho incluso). O que se digita é rascunho (sobrevive a fechar a aba) e só vai pro disco em "Salvar arquivo" ou Ctrl+S no editor (comando `write_file`: grava num temporário oculto e troca; mantém CRLF e BOM do arquivo). Dois modos: **Visual** (Milkdown, carregado só ao editar: barra com título, negrito, itálico, riscado, listas, citação, tabela com linhas/colunas, link escolhido da lista de arquivos do RPG, linha; o cabeçalho fica fora e volta intacto) e **Markdown** (texto cru). Conflito com mudança de fora mostra "Ficar com o do disco" ou "Gravar o meu por cima". Sair do layout ou fechar a janela com rascunho ou layout não salvo pergunta antes (o Rust segura o fechamento e avisa o front por `hub://fechar`).
✅ **Leitor de `.docx`:** desenha o documento quase como no Word (`docx-preview`) e entra na busca.
✅ **Editar `.docx`:** botão "Editar", igual ao `.md` (rascunho, Ctrl+S, aviso de conflito, versão anterior em `.hub/versoes`, as últimas 8). Só o parágrafo que mudou é escrito de novo; o resto do `document.xml` é copiado letra por letra e os outros arquivos de dentro do `.docx` não são tocados (`src/docx/modelo.js`). Texto, estilos, listas e células de tabela são editáveis; imagem, caixa de texto, sumário, campos e revisões aparecem como itens fixos, que não dá pra apagar. Antes de gravar, o resultado é reaberto e conferido. Documento assinado é recusado. Teste fora do app: `node src/docx/teste.mjs <arquivos>` (não altera os arquivos).
✅ **Busca (depois da edição):** campo no topo da sidebar + Ctrl+K. Índice em memória no front (`src/busca/`): nomes da árvore (aproximado, tolera 1–2 letras erradas) e texto dos `.md` (como aparece na tela, sem endereço de link) e dos PDFs (pdf.js, por página, guardado em `.hub/cache/busca-pdf.json` com tamanho e data pra saber se ainda vale). Busca no texto = frase inteira, sem acento/maiúscula, mínimo 2 letras. Resultado abre o arquivo com o termo destacado (CSS Custom Highlight API, sem mexer no HTML) e barra ▲▼. Comandos novos: `read_texts`, `file_info`, `load_cache`, `save_cache`.
    - **Depois: busca numa pasta.** Escolher uma pasta da sidebar (botão na pasta ou filtro no campo de busca) e procurar só dentro dela, nos nomes e no texto.
✅ **Visual (feito em 04/dez/2026):** ícones desenhados no próprio app (`components/Icone.jsx`; o `icone:` do cabeçalho aceita um nome de lá ou um emoji), tela inicial com "Continuar" e capas, minimapa dos painéis em cada layout, arquivo em foco destacado na sidebar, cara de ficha no markdown, mesa de som com o "tocando agora" no rodapé e cor por RPG (`cor` no `rpg.json`, nomes em `src/cores.js`). Ajuda em `src/ajuda/`: guia no botão "?" ou F1 (abre como painel no layout e na mesa, e não conta como mudança no layout) e dicas na primeira vez em cada tela. Regra pra continuar leve: nada de animação que fica rodando (a barra de progresso animada gastava mais que tocar os sons).

9. ✅ **Instalador:** ícone, nome, versão e `npm run tauri build` gerando o `.exe` pros colegas. README com como instalar. Feito só com NSIS (`installMode: currentUser`, idioma PortugueseBR); ícone do app (escudo) em `src-tauri/app-icon.svg` (gerar tamanhos com `npx tauri icon`).
10. ⬜ **Extra: ficha controlável (modo jogador e combate interativo).** Mesma base pros dois:
    - Fichas ganham números no cabeçalho (`pv`, `pm`, `defesa`, `iniciativa`...).
    - O que muda em jogo (PV e PM atuais, condições, anotações) fica em `.hub/estado/<ficha>.json`; a ficha `.md` não é tocada. "Resetar" = apagar o estado.
    - Modo jogador: cada jogador roda o próprio HUB com as fichas dele, tela "Minhas fichas".
    - Combate: tipo de layout com iniciativa e PV, lendo o cabeçalho e o estado.
11. ✅ **Extra: introdução no estilo VEED.** Animação de abertura de uns 2 segundos ao abrir o app: o escudo (logo) à esquerda e, do lado, símbolos aleatórios que vão virando as letras de "HUB de RPG" (efeito de "decifrar" o texto). Depois some e mostra a tela inicial.
    - Leve: só texto e CSS (opacidade/transform), sem vídeo nem biblioteca; respeita "reduzir movimento" do Windows.
    - Dá pra pular (clique ou tecla) e dá pra desativar de vez nas Configurações. Aparece uma vez por abertura do app (`components/Intro.jsx`).
12. ✅ **Mesa de som e tela da live.** Duas janelas além da principal (`src/som/`): a mesa de som, que só o mestre vê, e a tela da live, que ele transmite.
    - **Tela da live:** mostra APENAS o fundo escolhido na mesa (imagem ou vídeo sem som, em loop sem corte seco), um por vez; trocar de fundo também é suave. É ela que toca os sons, pra saírem junto na transmissão. Dois cliques ou F11 = tela cheia.
    - **Mesa de som:** listas criadas pelo mestre, cada uma num painel (os mesmos do layout: abas, arrastar, redimensionar; o arranjo fica salvo na mesa). Fechar uma lista não para o que está tocando. "Parar tudo" e a faixa "tocando agora" ficam sempre à vista.
    - **Cada som tem:** volume próprio, loop (efeito também), início e fim ("Aqui" marca o momento que está tocando). Vários tocam juntos, inclusive músicas. Efeito de até 10 s sem loop toca de novo a cada clique; o resto liga e desliga. Som de mais de 30 s já entra em loop. Som de até 30 s tem o modo **natural**: cada repetição muda o volume e espera uma pausa sorteada (até o máximo escolhido), pra pássaros, passos e trovões não soarem repetidos.
    - **Arquivos:** áudio, imagem e vídeo ficam na pasta do RPG; listas e ajustes em `.hub/som/mesa.json`. O arquivo de áudio não é alterado.
    - **Motor (`motor.js`, Web Audio):** até 30 s vai pra memória, com o fim já misturado no começo pro loop não ter corte; mais longo toca aos pedaços pelo protocolo `midia:` (`midia.rs`), misturando o fim com o começo. As janelas conversam por `BroadcastChannel`.
    - **Captura do som:** o WebView2 toca o áudio num processo "neto" do HUB, que o Windows não inclui ao capturar o app. Por isso `additionalBrowserArgs` desliga `AudioServiceOutOfProcess` (medido: sem isso, a captura do HUB vem muda). As opções têm que ser iguais em todas as janelas.
    - **Fila de imagens:** painel "Imagens da live" (`Imagens.jsx`), com miniaturas, ordem por arrasto e troca direta, suave ou bem lenta. As setas na barra passam pra anterior e pra próxima.
    - **Passagem entre músicas:** o botão "Passar agora" (seta, na linha da música que toca) mistura na hora, de onde ela está, com a próxima música da lista, que entra em "Próxima entra em"; a mistura dura "Mistura" (no máximo 1/4 da música e o que resta dela, `misturaDe` em `tempo.js`). A próxima que já está tocando (uma chuva de fundo) é pulada (`proximaLivre`). A caixinha "Passar sozinha pra próxima" faz a mesma passagem sozinha no "Passa em" (ou no fim); "Testar a passagem automática" toca 5 s antes desse ponto. Quem faz a passagem é a live (mensagem `passarAgora`); "Parar tudo" cala também quem está sumindo numa mistura. Plano: `planos/passagem-na-hora.md`.
    - **A conferir: emenda do loop dos vídeos da live.** Hoje o fim do vídeo se mistura com o começo em 1,5 s (`EMENDA` em `Fundo.jsx`). Ver se a emenda fica boa em vídeos de tamanhos diferentes e se não pisca nem dá um salto.
    - **Depois: ajustes da troca entre fundos.** Hoje são três opções pra todos (direta, suave, bem lenta). Ideia: escolher o tempo da mistura, o tipo (misturar, escurecer e clarear, corte seco) e se espera o vídeo atual terminar a volta antes de trocar; dá pra deixar um ajuste diferente em cada imagem.
    - **Depois: link na live.** Pôr na fila um endereço de imagem ou vídeo da internet, além dos arquivos do RPG. Usa internet só enquanto o link estiver na tela; o link precisa ser liberado no CSP da tela da live, e só nela.
    - **Depois: abertura da live.** Definir uma abertura da sessão (uma imagem ou vídeo, com música, que entra quando a live começa) e passar pro primeiro fundo da fila quando ela acabar.
    - **Depois: pastas na fila de imagens.** A fila já é de cada RPG; dentro dele, separar as imagens da live em pastas (por lugar, por sessão), com renomear e arrastar, como as pastas dos sites.
    - **Depois: efeitos na hora:** reverse, abafado (debaixo d'água), chiado (rádio velho) e ecoante (caverna, salão). Liga e desliga em cada som, na mesa, enquanto toca.
    - **Depois: baixar áudio por link** com o yt-dlp, só pra quem já tem ele instalado (não vai no instalador). Também usaria internet; usar com áudio próprio ou de licença livre.
13. ✅ **Sites dentro do HUB.** Botão "Sites" no layout aberto e na mesa de som: favoritos por RPG em `.hub/sites.json` (começa com Tabletop Audio e Roll20), cada um abre num painel, que fica salvo no layout. O ↗ (e o botão da tela do RPG) abre em janela separada. O som do site é capturado junto com o do app.
    - **Painel (`PainelSite.jsx`):** Tabletop Audio e Roll20 proíbem `<iframe>`, então o painel é um WebView2 filho da janela (recurso `unstable` do Tauri), que flutua por cima do HUB. O front informa a posição e esconde o site quando há diálogo, arrasto ou outra aba na frente; escondido, ele continua tocando. Com isso, buscar janela no Rust é com `get_window`, não `get_webview_window`.
    - **Organização:** pastas, renomear e arrastar na janela "Sites". O `sites.json` continua uma lista só: site com `pasta`, e `{ "pasta": "..." }` sozinho pra pasta existir vazia.
    - **Abas:** link que abriria outra aba vira outro painel ao lado. Janelinha com tamanho definido (login) continua janela, porque conversa com o site que abriu. Site em janela separada ainda abre janelas.
    - **Modo escuro:** nas Configurações (`Configuracoes.jsx`). Usa o modo escuro automático do próprio navegador, um site de cada vez, sem mexer no HUB.
    - **Isolamento (`site.rs`):** o Tauri recusa comandos vindos de fora, a janela não tem capability, o protocolo `midia:` só atende as janelas do HUB e o site não navega pra endereço interno (`*.localhost`).
14. ⬜ **Portraits com câmera (sessão à distância).** Cada jogador aparece na tela da live numa moldura com a câmera dele e o nome do personagem, usando o [VDO.Ninja](https://vdo.ninja) (grátis, pelo navegador, sem instalar nada).
    - **Links:** o mestre cadastra um portrait por jogador e cola o link da câmera (`vdo.ninja/?view=...`). Opcional: o HUB cria o par de links, um de convite pro jogador abrir (`?push=...`) e um pra ele mesmo mostrar (`?view=...`).
    - **Modular:** na mesa de som, um painel "Portraits" liga, desliga, move e redimensiona cada moldura por cima do fundo da live. Dá pra salvar arranjos (todos, só um em destaque, combate) e trocar com um clique. Fica salvo por RPG, na `.hub/`.
    - **Moldura:** cor do RPG, nome do personagem e do jogador. Sem câmera, mostra a imagem do personagem (um arquivo do RPG). Depois: PV e condições, quando a etapa 10 existir.
    - **Som:** as câmeras entram mudas (`&noaudio`). A voz continua na chamada do Discord, senão sai duplicada na live.
    - **Como encaixar:** `<iframe>` na tela da live, porque o painel de site (WebView2 filho) flutua por cima de tudo e não deixa pôr moldura nem nome. O VDO.Ninja permite iframe e tem API pra isso. Precisa liberar só `https://vdo.ninja` no `frame-src` do CSP, e só a tela da live abre esses links. O HUB não usa câmera nem microfone do mestre.
    - **Conferir antes:** se o iframe não alcança os comandos do HUB; o peso com 4 a 6 câmeras junto com o vídeo de fundo; se a captura do Discord pega as câmeras; e a privacidade (a conexão é direta entre as pessoas, então uma pode ver o IP da outra; ver a opção `&privacy`).
    - Usa internet, só com portrait ligado. Vale a regra da leveza: câmera escondida é desconectada.
15. ✅ **Salvar e importar por JSON** (`pacote.rs`, `components/Pacote.jsx`). Botões "Exportar" e "Importar" no fim da tela do RPG: o que o mestre montou no HUB vira um arquivo `.json` só, pra backup, pra levar pra outro PC ou pra mandar pra um amigo.
    - **O que entra:** layouts, listas e ajustes da mesa de som, sites favoritos e cor do RPG (tudo que já fica na `.hub/`, menos o cache). Ao exportar, o mestre marca quais partes quer. Quando existirem, entram também os portraits (etapa 14) e o estado das fichas (etapa 10).
    - **O que não entra:** os arquivos do RPG (textos, PDFs, imagens, áudios) e o que os sites salvam, como os SoundPads do Tabletop Audio. O JSON guarda só o caminho dos arquivos, então quem importa precisa ter a mesma pasta.
    - **Formato:** `{ "app": "hub-rpg", "versao": 1, "rpg": "nome", "layouts": [...], "mesa": {...}, "sites": [...], "cor": "..." }`. Versão mais nova que a do app é recusada com aviso.
    - **Importar não apaga nada:** mostra antes o que vai entrar. O que já existe igual é pulado; layout ou lista com o mesmo nome e conteúdo diferente ganha ` (1)`; a cor só muda se o mestre marcar. Também avisa quais arquivos não foram achados na pasta.
    - **Segurança:** o arquivo pode vir de outra pessoa, então o Rust confere tudo antes de gravar: tamanho máximo, formato, caminhos só dentro do RPG e sites só `http(s)`. Importar não abre nenhum site. Links de câmera (etapa 14) ficam de fora, a não ser que o mestre marque.
    - Usa o seletor de arquivos do sistema (`tauri-plugin-dialog`, que já está no app), só pelo Rust.

## Fora do HUB (separado)

- Reorganizar a pasta do RPG real (fora deste repo) na taxonomia da sidebar (sistemas, reinos, personagens, bestiário) e quebrar o livro em arquivos. Depende de decidir se a pasta vira a fonte do canon no lugar do livro.
- Na etapa 10, pôr o cabeçalho de números nas fichas do RPG real.
