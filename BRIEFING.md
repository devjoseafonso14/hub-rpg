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

**Andamento (10/dez/2026, versão 0.6.0):** ✅ pronta, ⬜ falta fazer. Etapa 16 pronta (testada no app de teste; falta o mestre conferir no PC real): partes 1 (base visual), 2 (mesa: menu "⋯", ações no hover, avisos de vazio), 3 (tela inicial com cards), 4 (introdução nova, janela abre escondida), 5 (Ctrl+K acha ações) e 6 (guia e dicas em dia) codadas, revisadas e testadas. Etapa 10 (11/dez/2026): partes A (papel do RPG), B (ficha controlável) e C (combate) codadas; falta o teste do QA. Sobras: itens 1, 2 e 6 (PV e condições na moldura dos portraits) prontos; 3 (Ctrl+K na mesa), 4 (tamanhos de letra) e 5 (capa pelo card) codados em 12/dez/2026, falta a revisão e o QA; 7 (card e estado das fichas no Exportar/Importar) codado em 12/dez/2026, falta a revisão e o QA. Ficha modular (sobra 8): as 4 fases (A, A2, B, C) prontas, revisadas e testadas no app de teste (11/dez/2026); falta o mestre conferir o visual do molde. Ficha modular 2: fases D e E prontas; fase G (pacote de ficha mestre → jogador) codada (11/dez/2026), falta a revisão e o teste. Fase F (efeitos de habilidade) codada (11/dez/2026); F2 (padrões no pacote) codada (12/dez/2026), falta a revisão e o teste das duas. Texto nas caixas: T1 (letra em pontos, posição, giro, cor, texto que encolhe até caber) pronta e revisada; T2 (estúdio do molde: barra na caixa, visual, temas, desfazer) codada e revisada, com 4 correções; T3 (ficha viva no molde) codada (12/dez/2026), falta a revisão e o teste do QA de T1 a T3. Embelezar (12/dez/2026, plano `planos/embelezar.md`): casca (camadas, Palatino nos títulos, barra de metal com fio, aba ativa com fio em cima, barrinha no arquivo aberto, foco com halo, `forced-colors`) e enfeites (cantoneiras e divisor com losango, escudo nas telas vazias) codados; falta a revisão e as fotos do QA nas 9 cores. Rótulos no editor do molde (12/dez/2026, plano `planos/molde-rotulos.md`) codados; falta a revisão e o QA. Molde com o PDF inteiro (12/dez/2026, plano `planos/molde-pdf-inteiro.md`) codado; falta a revisão e o QA. Portraits 2 (12/dez/2026, plano `planos/portraits-2.md`): fase 1 (formato versão 2, conserto da ficha no Exportar/Importar, encaixe, borda e nome) codada e revisada; fase 2 (token) codada e revisada; fase 3 (arte da tela, espaços, 8 câmeras) codada, falta a revisão e o QA das 3 fases. Embelezar 2 (12/dez/2026, plano `planos/embelezar-2.md`, só estilo): modos da ficha como seletor, ações com borda, Resetar em cor de cuidado, cabeçalhos alinhados, botões do molde iguais (desfazer/refazer visíveis, temas em grade, rodapé do "+ folha"), painéis do molde em cartão de 2 colunas, faixas Exportar/Importar em cartão; contraste medido nas 9 cores (mínimo 4.66:1); falta a revisão e o QA. Embelezar 3 (13/dez/2026, plano `planos/embelezar-3.md`, só estilo): molde em painel estreito com a lista numa faixa presa no pé, ícones do topo alinhados e na cor dos botões, árvore sem negrito e com guia por nível, régua de espaços e cantos em tokens; codado, revisado (1 correção) e testado no app de teste; falta o mestre conferir no PC real. Preparar pra abrir o repositório (14/dez/2026): LICENSE (MIT), resumo e 2 capturas (`docs/capturas/`) no topo do README, `Thumbs.db` e `desktop.ini` no `.gitignore`; o repositório continua privado. `docs/processo/` mostra o fluxo com IA agêntica (agentes, regras e um plano de exemplo).

- **Prontas:** etapas 0 a 9, 11 (introdução), 12 (mesa de som e tela da live), 13 (sites), 14 (portraits com câmera) e 15 (exportar e importar), mais edição de `.md` e `.docx`, busca (com busca numa pasta) e o visual com guia e dicas.
- **Na 0.6.0 (feito e testado no app de teste em 07/dez/2026):** passagem entre músicas na hora, efeitos na hora, baixar áudio por link, ajustes da troca entre fundos, pastas na fila de imagens, link na live, abertura da live, busca numa pasta e portraits com câmera.
- **Faltam:** nenhuma etapa da lista. Etapa 10 (ficha controlável) pronta e testada pelo QA no app de teste em 11/dez/2026.
- **Falta o mestre conferir:** de ouvido, a passagem entre músicas e os efeitos; os portraits com o VDO.Ninja de verdade e numa chamada do Discord (o teste não usa câmera real).
- **Conferido pelo QA (07/dez/2026):** a emenda do loop dos vídeos da live passou; só em vídeo menor que ~1,5 s vira um corte quase seco.
- **Conferido pelo mestre (07/dez/2026):** a tela da live numa chamada do Discord fica boa, e o `.docx` editado no HUB abre no Word (edição simples).
- **Instalador:** `HUB de RPG_0.6.0_x64-setup.exe`, na pasta principal (gerado por `Gerar instalador.bat`), com tudo que está pronto acima.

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
    - ✅ **Busca numa pasta (07/dez/2026):** lupa ao passar o mouse numa pasta da sidebar; o campo ganha a etiqueta "em: Pasta ×" e a busca (nomes e texto) fica só nela e nas subpastas (`dentroDe`/`procurar` em `src/busca/procura.js`, com testes). × ou `Esc` com o campo vazio voltam pro RPG inteiro. Nada é salvo; filtro digitado (`pasta:`) ficou pra depois.
✅ **Visual (feito em 04/dez/2026):** ícones desenhados no próprio app (`components/Icone.jsx`; o `icone:` do cabeçalho aceita um nome de lá ou um emoji), tela inicial com "Continuar" e capas, minimapa dos painéis em cada layout, arquivo em foco destacado na sidebar, cara de ficha no markdown, mesa de som com o "tocando agora" no rodapé e cor por RPG (`cor` no `rpg.json`, nomes em `src/cores.js`). Ajuda em `src/ajuda/`: guia no botão "?" ou F1 (abre como painel no layout e na mesa, e não conta como mudança no layout) e dicas na primeira vez em cada tela. Regra pra continuar leve: nada de animação que fica rodando (a barra de progresso animada gastava mais que tocar os sons).

9. ✅ **Instalador:** ícone, nome, versão e `npm run tauri build` gerando o `.exe` pros colegas. README com como instalar. Feito só com NSIS (`installMode: currentUser`, idioma PortugueseBR); ícone do app (escudo) em `src-tauri/app-icon.svg` (gerar tamanhos com `npx tauri icon`).
10. ✅ **Extra: ficha controlável (papel do RPG, fichas e combate).** Plano: `planos/ficha-controlavel.md` (aprovado em 11/dez/2026). O "modo jogador com HUB separado" saiu.
    - ✅ **Papel do RPG (parte A, codada):** "Eu sou: Mestre / Jogador" no "Editar" do card, gravado como `papel: "jogador"` no `.hub/rpg.json` só no Salvar (mestre = sem a chave; RPG antigo continua de mestre). Só `"jogador"` exato vale (`rpgs.rs` e `ehJogador` em `rpgInfo.js`). RPG de jogador mostra a etiqueta "Jogador" no card e esconde a mesa de som (com ela, a live e os portraits) na tela do RPG, no layout e nas ações do Ctrl+K. Só esconde botões, não protege nada.
    - ✅ **Ficha de exemplo (11/dez/2026):** ao salvar o card trocando pra "Jogador", o HUB cria `Ficha de exemplo.md` na pasta do RPG (cabeçalho com `pv`, `pm`, `defesa`, `iniciativa` e um passo a passo). Conta como o Salvar explícito; nunca sobrescreve (se já existir, não faz nada). `src/ficha/exemplo.js`; `create_file` aceita `texto` pronto (`criar_com` em `criar.rs`, com teste).
    - ✅ **Ficha controlável (parte B, codada):** ficha `.md` com números no cabeçalho (nomes livres; número ou texto só com número, sem `ordem`, até 50) ganha o botão "Controlar" (escudo) na barra do texto. Ele abre uma faixa presa no topo com −/+ e campo digitável ("23 / 30"), aviso "a ficha mudou" (Usar o da ficha / Manter), condições, anotações, "Resetar" (com confirmação; grava o estado vazio) e "salvo" / "não salvou". Aberta ou fechada fica nos `params` do painel. O que muda fica em `.hub/estado/<ficha>.md.json` (`{ versao: 1, numeros: { pv: { atual, base } }, condicoes, notas }`, comandos `load_estado`/`save_estado` em `commands/estado.rs`): o caminho passa por `paths::partes`, só `.md`, sem nome reservado do Windows, a ficha tem que existir pra gravar e cada subpasta é conferida antes de criar a próxima (junção pra fora é recusada); formato e limites conferidos no Rust. Estado estragado ou de versão nova deixa a faixa só leitura até "Resetar". Uma store por ficha (`src/ficha/useEstados.js`) faz dois painéis mostrarem o mesmo; grava sozinho 600 ms depois do último clique (timer só depois de mexer) e, no X da janela, grava e fecha. Gravar em `.hub/estado` não recarrega nada (sem laço no watcher).
    - ✅ **Combate (parte C, codada, só RPG de mestre):** espada na barra do layout (e "Abrir o combate" no Ctrl+K) abre o painel `combate` (um por layout; sempre registrado, em RPG de jogador só mostra "indisponível"). Fichas `.md` entram arrastando da lateral ou pelo "+ ficha" (lista da árvore); repetida não entra; até 50. O mestre escolhe qual número é a iniciativa e qual é a vida (sugere `iniciativa` e `pv` se existirem). Iniciativa digitável por linha (começa com o número da ficha), ordem do maior pro menor (empate na ordem de entrada), "Próximo" (pula ficha sumida; voltar ao topo soma rodada), "Novo combate", × tira (a vez passa pra seguinte). Vida com −/+ mexe no mesmo estado da ficha (parte B); condições aparecem. Tudo nos `params` do painel (`{ fichas: [{ caminho, iniciativa }], campoOrdem, campoVida, vez, rodada }`, conferidos ao abrir, `src/ficha/combate.js`): sai com o layout salvo. Ficha renomeada ou apagada vira "arquivo não encontrado".
    - Depois: PV e condições na moldura dos portraits; estado no Exportar/Importar.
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
    - **Fila de imagens:** painel "Imagens da live" (`Imagens.jsx`), com miniaturas e ordem por arrasto. As setas na barra passam pra anterior e pra próxima.
    - **Passagem entre músicas:** o botão "Passar agora" (seta, na linha da música que toca) mistura na hora, de onde ela está, com a próxima música da lista, que entra em "Próxima entra em"; a mistura dura "Mistura" (no máximo 1/4 da música e o que resta dela, `misturaDe` em `tempo.js`). A próxima que já está tocando (uma chuva de fundo) é pulada (`proximaLivre`). A caixinha "Passar sozinha pra próxima" faz a mesma passagem sozinha no "Passa em" (ou no fim); "Testar a passagem automática" toca 5 s antes desse ponto. Quem faz a passagem é a live (mensagem `passarAgora`); "Parar tudo" cala também quem está sumindo numa mistura. Plano: `planos/passagem-na-hora.md`.
    - **Emenda do loop dos vídeos da live:** o fim do vídeo se mistura com o começo em 1,5 s (`EMENDA` em `Fundo.jsx`). Conferida pelo QA em 07/dez/2026: passou; só em vídeo menor que ~1,5 s vira um corte quase seco.
    - **Troca entre fundos:** o botão "Troca" do painel é o ajuste padrão: jeito (misturar, escurecer e clarear, corte seco), tempo (0,5 a 10 s) e "Esperar o vídeo terminar a volta". Cada imagem pode ter um ajuste próprio (botão de ajuste; um pontinho na miniatura), que vale pra entrar nela. Esperando o vídeo, a barra avisa e clicar de novo na imagem troca na hora. Tudo em CSS que termina; esperar a volta usa a própria emenda do vídeo, sem timer. Na `mesa.json`, a fila virou lista de itens `{ arquivo, troca?, pasta? }` com `troca` padrão; a mesa antiga (`transicao` e fila de textos) é lida sem gravar (`completar` em `fila.js`). Exportar e importar levam os ajustes (`pacote.rs` reconstrói cada item). Plano: `planos/troca-de-fundos.md`.
    - **Link na live:** "Adicionar link" no painel "Imagens da live" põe na fila o endereço direto de uma imagem ou vídeo da internet (só `https://`, sem usuário/senha, nunca a rede de casa: `linkDeMidia` em `fila.js` e `ler_url_midia` em `pacote.rs`, mesma lista de testes). Item `{ url, troca?, pasta? }`; a mesa mostra globo e domínio e nunca baixa o link. Só a janela da live libera `https:` em `img-src` e `media-src`: `on_web_resource_request` no builder dela troca o CSP da resposta HTML (`csp_da_live` em `janela.rs`, pelo parser de CSP do Tauri; `tauri.conf.json` igual; não vale no `tauri dev`). Vídeo de link: um player só, repete com corte. Sem `Referer`. Link que não abre: a live fica no que estava e a mesa avisa (só se é o último pedido). Camada com erro não segura a troca com "esperar". Plano: `planos/link-na-live.md`.
    - **Abertura da live:** botão "Abertura" no painel "Imagens da live": imagem ou vídeo (um da fila, link incluso, ou do RPG), música, volume, "usar o som do vídeo" e segundos (imagem sem música). Na barra, "Começar a live" abre a live se precisar e toca a abertura (com a live fechada, ela entra no lugar do fundo antigo); ao começar, a mesa já grava o primeiro fundo da fila (soltas antes das pastas, `primeiroFundo` em `fila.js`). Acaba no fim do vídeo (toca uma vez), no fim da música (imagem com música) ou nos segundos (um `setTimeout` só), e a live passa pro primeiro fundo; música mais longa que o vídeo continua. "Pular abertura", clicar numa imagem da fila e "Parar tudo" também acabam (e param a música). Abertura que não abre segue pro primeiro fundo. Fim num lugar só (`acabarAbertura` em `Live.jsx`, uma vez). Fica na `mesa.json` (`abertura`) e não vai no exportar. Plano: `planos/abertura-da-live.md`.
    - **Pastas na fila de imagens:** no painel "Imagens da live", "Nova pasta" e pastas que abrem e fecham (fechada só na memória), com lápis pra renomear (nome de outra pasta junta as duas; nome vazio ou o X desfaz, e as imagens ficam fora das pastas) e arrasto entre pastas e pra fora. "Anterior" e "Próxima" andam dentro da pasta da imagem na tela; imagens novas entram fora das pastas. Só na fila: os arquivos não mudam de lugar. Mesmo formato dos sites (`{ pasta }` sem arquivo = pasta vazia); as contas das pastas ficam em `src/pastas.js`, usado pelos sites e pela fila. Plano: `planos/pastas-na-fila.md`.
    - **Efeitos na hora:** botão "Efeitos" em cada som abre Reverso, Abafado, Chiado e Eco, que ligam e desligam na hora, sem parar o som e sem mexer no volume (dá pra juntar). Com algum ligado, a fileira fica à vista. Reverso só em som de até 30 s (no longo o botão fica apagado). Ficam lembrados no som (`efeitos` opcional em `.hub/som/mesa.json`; sem o campo = nenhum). `efeitos.js` monta a cadeia entre o volume e a saída (sem efeito, nada muda no caminho); troca com crossfade de 30 ms; o eco usa um impulso gerado no código e a cauda termina sozinha; o chiado de fundo só toca com o som tocando. Na passagem, a próxima entra com os efeitos dela. Plano: `planos/efeitos-na-hora.md`.
    - **Baixar áudio por link:** na janela "Adicionar sons", o botão "Baixar por link…" aparece só se houver `yt-dlp.exe` no `PATH` (não vai no instalador). O mestre cola o link, escolhe nome e pasta e clica "Baixar e guardar" (conta como salvar explícito): o áudio vira um arquivo novo na pasta (`create_new`, nunca substitui; nome usado avisa e pede outro) e entra na lista. Só áudio, sem ffmpeg (`m4a`, `webm`, `mp3`...); a mesa passou a aceitar `.webm` como som. `commands/baixar.rs`: acha o exe só em pasta absoluta do `PATH`, fora da raiz dos RPGs e do app; roda sem shell, `--ignore-config` primeiro e a URL depois de `--`, em `%TEMP%/hubrpg-baixar-*`, baixa prioridade, sem janela; um por vez, cancelável, até 10 min e 350 MB (`taskkill /T`). Fechar o modal, a mesa ou o app cancela. Cópia que falha no meio: o HUB apaga só o arquivo que acabou de criar (exceção aprovada). Nada sobre o link é guardado. Precisa de yt-dlp atualizado (2023.11 ou mais novo; `yt-dlp -U`). Teste no app com `abrir.ps1 -YtDlpFalso` (`testes/app/ytdlp-falso.rs`). Plano: `planos/baixar-audio.md`.
13. ✅ **Sites dentro do HUB.** Botão "Sites" no layout aberto e na mesa de som: favoritos por RPG em `.hub/sites.json` (começa com Tabletop Audio e Roll20), cada um abre num painel, que fica salvo no layout. O ↗ (e o botão da tela do RPG) abre em janela separada. O som do site é capturado junto com o do app.
    - **Painel (`PainelSite.jsx`):** Tabletop Audio e Roll20 proíbem `<iframe>`, então o painel é um WebView2 filho da janela (recurso `unstable` do Tauri), que flutua por cima do HUB. O front informa a posição e esconde o site quando há diálogo, arrasto ou outra aba na frente; escondido, ele continua tocando. Com isso, buscar janela no Rust é com `get_window`, não `get_webview_window`.
    - **Organização:** pastas, renomear e arrastar na janela "Sites". O `sites.json` continua uma lista só: site com `pasta`, e `{ "pasta": "..." }` sozinho pra pasta existir vazia.
    - **Abas:** link que abriria outra aba vira outro painel ao lado. Janelinha com tamanho definido (login) continua janela, porque conversa com o site que abriu. Site em janela separada ainda abre janelas.
    - **Modo escuro:** nas Configurações (`Configuracoes.jsx`). Usa o modo escuro automático do próprio navegador, um site de cada vez, sem mexer no HUB.
    - **Isolamento (`site.rs`):** o Tauri recusa comandos vindos de fora, a janela não tem capability, o protocolo `midia:` só atende as janelas do HUB e o site não navega pra endereço interno (`*.localhost`).
14. ✅ **Portraits com câmera (sessão à distância).** Cada jogador aparece na tela da live numa moldura com a câmera dele e o nome do personagem, usando o [VDO.Ninja](https://vdo.ninja) (grátis, pelo navegador, sem instalar nada).
    - **Links:** o mestre cadastra um portrait por jogador e cola o link da câmera (`vdo.ninja/?view=...`). Opcional: o HUB cria o par de links, um de convite pro jogador abrir (`?push=...`) e um pra ele mesmo mostrar (`?view=...`).
    - **Modular:** na mesa de som, um painel "Portraits" liga, desliga, move e redimensiona cada moldura por cima do fundo da live. Dá pra salvar arranjos (todos, só um em destaque, combate) e trocar com um clique. Fica salvo por RPG, na `.hub/`.
    - **Moldura:** cor do RPG, nome do personagem e do jogador. Sem câmera, mostra a imagem do personagem (um arquivo do RPG). Depois: PV e condições, quando a etapa 10 existir.
    - **Som:** as câmeras entram mudas (`&noaudio`). A voz continua na chamada do Discord, senão sai duplicada na live.
    - **Como encaixar:** `<iframe>` na tela da live, porque o painel de site (WebView2 filho) flutua por cima de tudo e não deixa pôr moldura nem nome. O VDO.Ninja permite iframe e tem API pra isso. Precisa liberar só `https://vdo.ninja` no `frame-src` do CSP, e só a tela da live abre esses links. O HUB não usa câmera nem microfone do mestre.
    - **Conferir antes:** se o iframe não alcança os comandos do HUB; o peso com 4 a 6 câmeras junto com o vídeo de fundo; se a captura do Discord pega as câmeras; e a privacidade (a conexão é direta entre as pessoas, então uma pode ver o IP da outra; ver a opção `&privacy`).
    - Usa internet, só com portrait ligado. Vale a regra da leveza: câmera escondida é desconectada.
    - **Como ficou:** botão "Portraits" na mesa abre o painel (`PainelPortraits.jsx`): cadastro (personagem, jogador opcional, link de ver e imagem do RPG), olhinho liga/desliga (até 6 ao mesmo tempo), miniatura 16:9 da live onde arrastar move e o canto muda o tamanho, arranjos com nome ("Salvar como…", trocar, apagar) e "Privacidade" (ligada de fábrica). "Criar links" monta o par sem internet: convite `?push=ID&password=S&webcam&audiodevice=0&relay` (copiar) e o de ver, que fica no portrait. `.hub/portraits.json` = `{ versao, privacidade, portraits: [{ id, personagem, jogador?, link?, imagem? }], arranjos: [{ nome, molduras: { id: { x, y, l, a } } }], atual }` (em % da tela; moldura no arranjo = ligada), gravado logo depois da última mudança, como a `mesa.json`. Contas em `portraits.js` (testes em `portraits.test.js`).
    - **Link:** só `https://vdo.ninja` ou o reserva `https://backup.vdo.ninja` (pra quando o principal cai; o host é mantido) com um `view` (e `password` e `room`, que vai com `solo=1`: câmera de quem está numa sala só abre com ele) de letras, números, `_` e `-`; o resto é jogado fora; convite (`push`) é recusado com aviso. Mesma tabela de casos no front (`linkDeCamera`) e no Rust (`ler_url_camera` em `pacote.rs`): `src/som/casos-link-camera.json`. O iframe é montado com `URLSearchParams`: `noaudio`, `cleanoutput` e `relay` com Privacidade (`&privacy` não: ele mostra um aviso que travaria no iframe).
    - **Live:** `CamadaPortraits` por cima do fundo, sem pegar clique; iframe com `sandbox="allow-scripts allow-same-origin"`, `allow="autoplay"` (sem câmera nem microfone) e sem referer. A mesa manda a lista ligada (`{ t: "portraits" }`, também na `pronta`) e, arrastando, só a moldura que mexe, uma por quadro (`portraitMove`); trocar de RPG ou fechar a mesa tira tudo. Fechar o painel não derruba as câmeras (o estado fica em `usePortraits`, na mesa).
    - **Segurança:** só a live libera `frame-src https://vdo.ninja https://backup.vdo.ninja` (exceção explícita em `csp_da_live`). No Windows o script do Tauri entra também no iframe; quem protege é a ACL do Tauri, que recusa comando de origem remota: nenhuma capability pode ganhar `remote.urls`.
    - **Exportar/importar:** "Portraits da live" entra no pacote; "Links das câmeras" só se o mestre marcar (desmarcado de fábrica, e o importar também pergunta). Importar junta sem apagar: portrait igual é pulado, id repetido ganha outro, link já usado fica de fora, arranjo de nome repetido ganha ` (1)`; privacidade e arranjo atual só valem se o RPG ainda não tinha portraits. Plano: `planos/portraits.md`.
    - **Portraits 2** (pedida em 12/dez/2026, plano `planos/portraits-2.md`, 3 fases aprovadas). **Fase 1 codada (12/dez/2026; falta a revisão, e o QA fica pro fim das 3 fases):** `portraits.json` versão 2 (a 1 é lida igual e só vira 2 quando o painel grava uma mudança): no portrait `token?: { imagem, x, y, l }`, `borda?: "#rrggbb" | "nenhuma"`, `semNome?: true`; no arranjo `arte?: { imagem, fundo?, vagaCor?, tolerancia, vagas? }`; na raiz `encaixe?: false`. Regra: objeto sem imagem boa sai inteiro, campo opcional ruim sai sozinho, número é preso na faixa; imagem de token/arte só PNG, JPG, WEBP, GIF, AVIF ou BMP. JS (`normalizar`) e Rust (`limpar_portraits`) com a mesma tabela `src/som/casos-portraits.json`. Corrigido: o Exportar perdia `ficha`/`numeros` dos portraits e o Importar tirava a ficha dos portraits que já existiam no destino; agora vão e ficam (ficha, token e arte que faltam no destino aparecem em "faltando"). Encaixe na miniatura (`encaixar`/`linhasDeEncaixe`): gruda nas bordas, nos lados e meios das outras molduras (8 px) e numa grade de 2,5% (a grade só vale sem linha de verdade perto), com linha-guia; Alt solta; caixinha "Encaixar" no painel. No Editar: "Borda na live" (cor do RPG, outra cor, sem borda) e "Mostrar o nome embaixo". Um HUB mais antigo ignora as chaves novas e, se gravar, perde token, borda e arte. No Importar, portrait com o mesmo personagem mas token ou borda diferentes entra como novo (sem token nos dois lados continua igual; ficha, números e "mostrar o nome" não contam). Revisão da fase 1 (12/dez/2026): o `caminhoOk` do JS ficou igual ao do Rust (por partes: sem `\`, `:`, `//`, `/` no começo nem pasta oculta), com casos na tabela; a guia do encaixe só aparece se a moldura ficou na linha. **Fase 2 codada (12/dez/2026; falta a revisão):** no Editar, "Token" escolhe uma imagem do RPG (sem SVG) e mostra o quadro do portrait (proporção da moldura no arranjo atual, com a imagem do portrait atrás) onde arrastar move, o canto muda o tamanho (a altura segue a imagem) e setas/+/− ajustam; gruda em 0, 50 e 100% do quadro (`encaixarToken`, Alt solta). Só grava no Salvar do Editar. Na live, `CamadaPortraits` monta as molduras (câmera/imagem e nome, sem borda) e, por cima, um `portrait-topo` por moldura com o token e a borda (sem token e sem borda, não monta). Revisão da fase 2 (12/dez/2026): clicar no token já dá o foco (setas e +/−); sem a altura da imagem, não gruda em cima/embaixo; x e y do token vão até 95 (JS e Rust, na tabela), pra ele nunca sumir do quadro. O token fica em % do quadro do arranjo atual: num arranjo com moldura de outro formato ele cai em outro lugar relativo. O PNG do token é decodificado inteiro na live: use imagem de tamanho razoável. **Fase 3 codada (12/dez/2026; falta a revisão e o QA das 3 fases):** botão "Arte da tela…" (ícone de imagem) no painel abre `EditarArte` (`src/som/ArteDaTela.jsx`): escolher a imagem do RPG (sem SVG, até 20 MB), prévia num canvas (até 2 Mpx) onde "Pegar da imagem" lê a cor do fundo e a dos espaços (pixel transparente avisa), tolerância 0..60, "Achar os espaços" (`acharVagas` em `src/som/vagas.js`: com a cor dos espaços, acha também os que encostam na borda; sem ela, acha os buracos transparentes e descarta o fundo; espaço de até 90% da tela; usa o miolo `regioes` tirado do `acharCaixas`, com o resultado do molde igual), sugestões tracejadas (clique tira, "Usar estes" guarda até 12), "Limpar os espaços", "Tirar a arte". Salvar grava no arranjo atual (`mudarArte`; "Salvar como…" leva a arte). Na live, a camada fica: fundo da live, molduras, arte (`ArteDaLive`), token e borda; arranjo sem arte não monta nada. As cores somem uma vez por imagem/cores/tolerância (`useArteProcessada`: canvas reduzido a 4 Mpx, `apagarCores` em `src/som/chroma.js`, `toBlob`, URL solta ao trocar e ao sair); sem cores, a imagem vai direto. A miniatura mostra a arte reduzida (800 px) e os espaços; soltar a moldura com o meio num espaço faz ela ocupar o espaço (o menor, se houver dois; Alt ou "Encaixar" desligado não); vale também pra espaço já ocupado por outra moldura (as duas ficam uma em cima da outra). O `read_file_bytes` do Rust não tem teto por arquivo: o limite de 20 MB da arte é conferido no front, depois de ler. Limite de molduras ligadas: 8 (JS e Rust); um HUB mais antigo corta pra 6 ao abrir. Testes: `vagas.test.js` (novo, no `npm test`), `portraits.test.js`, Rust `ate_8_molduras_ligadas_por_arranjo`. Obs.: `src/ficha/acharCaixas.test.js` (fora do `npm test`) já tinha 3 falhas antes desta mudança (os números esperados são de antes da folga de 1 px).
15. ✅ **Salvar e importar por JSON** (`pacote.rs`, `components/Pacote.jsx`). Botões "Exportar" e "Importar" no fim da tela do RPG: o que o mestre montou no HUB vira um arquivo `.json` só, pra backup, pra levar pra outro PC ou pra mandar pra um amigo.
    - **O que entra:** layouts, listas e ajustes da mesa de som, sites favoritos e cor do RPG (tudo que já fica na `.hub/`, menos o cache). Ao exportar, o mestre marca quais partes quer. Entram também os portraits (etapa 14, sem os links das câmeras a não ser que o mestre marque) e, quando existir, o estado das fichas (etapa 10).
    - **O que não entra:** os arquivos do RPG (textos, PDFs, imagens, áudios) e o que os sites salvam, como os SoundPads do Tabletop Audio. O JSON guarda só o caminho dos arquivos, então quem importa precisa ter a mesma pasta.
    - **Formato:** `{ "app": "hub-rpg", "versao": 1, "rpg": "nome", "layouts": [...], "mesa": {...}, "sites": [...], "cor": "..." }`. Versão mais nova que a do app é recusada com aviso.
    - **Importar não apaga nada:** mostra antes o que vai entrar. O que já existe igual é pulado; layout ou lista com o mesmo nome e conteúdo diferente ganha ` (1)`; a cor só muda se o mestre marcar. Também avisa quais arquivos não foram achados na pasta. Card e estado das fichas: sobra 7.
    - **Segurança:** o arquivo pode vir de outra pessoa, então o Rust confere tudo antes de gravar: tamanho máximo, formato, caminhos só dentro do RPG e sites só `http(s)`. Importar não abre nenhum site. Links de câmera (etapa 14) ficam de fora, a não ser que o mestre marque.
    - Usa o seletor de arquivos do sistema (`tauri-plugin-dialog`, que já está no app), só pelo Rust.

16. ✅ **Interface limpa (pedido em 10/dez/2026).** Menos coisa competindo pela atenção, sem mudar a organização (pastas, listas, painéis e ordem continuam iguais).
    - **Menos botões à vista:** em cada som, só tocar, nome e volume; loop, efeitos, "Passar agora" e ajustes aparecem no hover ou num menu "⋯". Ajustes de tempo ("Passa em", "Mistura", "Próxima entra em") fechados num "Ajustes" que abre quando pedido.
    - **Ícones no lugar de botões com texto** nas barras dos painéis (＋, ‹, ›), tudo numa linha, com o nome no hover (ex.: "＋" mostra "Adicionar imagens"). Um tamanho de ícone no app todo. *(Parte 1, codada: `BotaoIcone` (`src/components/BotaoIcone.jsx`), régua `--e1..--e5`, `--letra`/`--letra-pequena`, `--icone`; botões sem caixa; fundo e barras tingidos pela cor do RPG. Plano: `planos/interface-limpa-base.md`.)*
    - **Menos caixas, mais respiro:** separar por espaço e tamanho de letra, não por borda e fundo; régua fixa de espaçamento e no máximo dois tamanhos de letra por painel.
    - **Cor do RPG, meio-termo:** o destaque forte fica no que importa agora (tocando, na live, botão principal), mas a cor do RPG continua presente no app (fundo, cabeçalhos ou detalhes, de leve), pra cada RPG ter a cara dele.
    - **Ações escondidas até serem úteis:** "+" e lupa só no hover (como já é na pasta da sidebar), também nos sites, na fila de imagens e nos portraits. Avisos de vazio com uma linha e um botão. *(Parte 2, codada junto com "Menos botões à vista": `Menu.jsx` (⋯ com popover nativo), `Vazio.jsx`, classes `linha-hover`/`acao-hover`; "⋯" também no topo de cada lista. Plano: `planos/interface-limpa-mesa.md`.)*
    - **Ctrl+K pra ações:** a busca acha também ações ("abrir mesa", "parar tudo", "nova pasta"). *(Parte 5, codada: `src/busca/acoes.js` (`procurarAcoes`, `alvoDoEnter`, testes em `acoes.test.js`); grupo "Ações" no topo da busca da lateral (máx. 5; ">" mostra só ações), 11 ações que já têm botão na Workspace, nada que apague; Enter no campo nunca faz ação sem ">" (abre o 1º arquivo; só ações = leva o foco até a 1ª); ↑/↓ e Esc nos resultados; "Parar todo o som" por `pararTudoNaLive` (`som/canal.js`); Sites e Configurações aceitam `aberto`/`aoMudar` de fora. "Nova pasta" = pasta de sites. Ctrl+K na mesa fica pra depois. Plano: `planos/interface-limpa-acoes.md`.)*
    - **Tela inicial com cards:** cada RPG é um quadrado com a capa. No clique, o card cresce (animação leve, só no clique) e mostra nome, descrição, sistema, mestre e jogadores, com o botão "Entrar no RPG" embaixo. Dois cliques ou Enter entram direto; Esc fecha. "Editar" no card muda esses campos, gravados no `rpg.json` só ao salvar. **Campo não preenchido não aparece no card, nem vazio.** Jogadores = lista que o mestre escreve (jogador e personagem), só pra mostrar quem joga antes de entrar; pode reaproveitar os nomes já cadastrados pelo mestre nos portraits. O HUB é pessoal, do mestre: nada de jogadores acessando ou interagindo. *(Parte 3, codada: quadrados `.grade-rpgs`/`.cartao-rpg` e `CardAberto` em `src/pages/Home.jsx`; campos `sistema`, `mestre`, `jogadores` lidos com tolerância e limites em `src-tauri/src/commands/rpgs.rs`; gravação por `montarInfo` (`src/rpgInfo.js`), que preserva o resto do `rpg.json`. Capa pelo card e esses campos no pacote ficam pra depois. Plano: `planos/interface-limpa-inicio.md`.)*
    - **Introdução nova:** mais fluida e menos seca (o escudo se desenha, as letras entram com suavidade, passagem suave pra tela inicial), só com transform e opacidade, ~2 a 2,5 s, pulável e respeitando "reduzir movimento". Só começa quando o app está pronto: a janela abre escondida e aparece já desenhada, pra a introdução nunca aparecer pela metade. *(Parte 4, codada: janela main com `visible:false` e `backgroundColor`; comando `janela_pronta` + reserva de 4 s em `src-tauri/src/commands/janela.rs` (não mostra janela configurada com `focus:false`, como a do app de teste); `Intro.jsx` reescrito (contorno do escudo se desenha, letras sobem, voo até o cabeçalho da tela inicial com `src/introVoo.js`), sem timer rodando. Plano: `planos/interface-limpa-intro.md`.)*
    - **Refazer o guia e as dicas** (`src/ajuda/`) no fim, com os botões e telas novos. *(Parte 6, codada: textos do guia (`Guia.jsx`) com os ícones, o hover, o ⋯, a tela inicial, o Ctrl+K com ações, os portraits e a abertura da live; dicas `sites`/`busca` mais curtas e dica nova `som` na mesa (`data-dica` no 1º som de cada lista, `Lista.jsx`/`Som.jsx`); `Dicas.jsx` olha de novo uma vez, 1 s depois, se faltar alvo. Roteiro `testes/roteiros/dicas.mjs`. Plano: `planos/interface-limpa-guia.md`.)*
    - ✅ **Sobras (11/dez/2026):** nome do RPG (mesa) e do layout mostram o nome inteiro no hover quando cortados; com o card aberto, Tab e Shift+Tab dão a volta só dentro do card (`Home.jsx`).

## Fila de sobras (o mestre escolhe a próxima)

Ordem = da mais barata pra mais cara. Tamanho pelo fluxo do `CLAUDE.md`.

1. ✅ **Filtro `pasta:` na busca** (11/dez/2026): `pasta:reinos dragão` (ou `pasta:"Reino do Norte"`) busca só naquela pasta, achada pelo nome sem acento (a mais rasa, se houver duas). A lupa da sidebar tem preferência. `separarPasta`/`acharPasta` em `src/busca/procura.js`, com testes; `Busca.jsx`.
2. ✅ **Limpar estado de fichas apagadas** (11/dez/2026): ação do Ctrl+K "Limpar o estado de fichas apagadas" lista as fichas que não existem mais e pergunta antes. Só apaga o `.json` em `.hub/estado/` (nunca arquivo do RPG), e só se a ficha não existir; não segue atalhos. `orfaos`/`apagar_orfaos` em `estado.rs` (com teste), comandos `list_estado_orfao`/`delete_estado_orfao`.
3. ✅ **Ctrl+K na mesa de som** (codado em 12/dez/2026; falta a revisão e o QA): na mesa, Ctrl+K abre a caixinha "Ações da mesa" (`src/som/BuscaMesa.jsx`). Ela acha "Tocar: som" ou "Parar: som" pelo nome, abrir a live, começar ou pular a abertura, parar tudo, imagens, portraits, abrir lista e nova lista; nada apaga. As ações são montadas só com a caixinha aberta. Enter faz a 1ª (aqui não há arquivos); vazio mostra as fixas. O atalho não abre com outro diálogo aberto nem dentro de um campo de texto. `procurarAcoes` ganhou o `max` (8 na mesa). Plano: `planos/fila-3-4-5.md`.
4. ✅ **Tamanhos de letra** (codado em 12/dez/2026; falta a revisão e o QA): a escala ganhou `--letra-texto` (1rem) e `--letra-titulo` (1.35rem). No documento (`.markdown`) ficam dois tamanhos: h1 a h3 num só, com a hierarquia pelo fio, pela cor e pelo espaço; h4 a h6, tabela, code e os avisos de imagem no tamanho do texto. Títulos de modal, de card e de tela vazia e os tamanhos soltos passaram pra escala. O embelezamento não mudou. Ficaram de fora: o título da tela inicial, a introdução, a barra, as letras-desenho, o minimapa, o molde, o .docx e o `.md-visual-cabecalho`.
5. ✅ **Trocar a capa pelo card** (codado em 12/dez/2026; falta a revisão e o QA): no Editar do card, a linha "Capa" tem miniatura, "Escolher…" (lista das imagens do RPG por `EscolherArquivos`, árvore pedida só no clique) e "Tirar". Grava só no Salvar. A regra é igual no JS (`capaValida` em `montarInfo`, que recusa e não grava) e no Rust (`capa_valida` em `rpgs.rs`, que descarta na leitura): o caminho é relativo, sem `..`, sem barra no começo e sem `:`. Esc e Tab com a lista aberta ficam com ela.
6. ✅ **PV e condições na moldura dos portraits** (11/dez/2026): no Editar do portrait, "Ficha" liga um `.md` do RPG e o mestre marca até 3 números (o primeiro já vem marcado). A moldura na live mostra "pv 23/30" (atual/valor da ficha) e até 3 condições + "+N". A janela principal avisa cada mudança de estado no canal `hub-estado` (`src/ficha/canalEstado.js`); a mesa recalcula sem reler o disco e reenvia os portraits (a câmera não recarrega). `ficha`/`numeros` ficam no `portraits.json` (só no Salvar do modal); o exportar ainda não leva (item 7). `resumoDaFicha`/`fichasLigadas` em `portraits.js`, com testes. Plano: `planos/moldura-pv.md`. Correção (12/dez/2026): no Editar do portrait, o estado `numerosDaFicha` escondia a função de mesmo nome; a leitura falhava calada e a lista de números não aparecia. Import renomeado para `numerosDoCabecalho`.
7. ✅ **Exportar o que é novo** (codado em 12/dez/2026; plano em `planos/exportar-novo.md`; falta a revisão e o QA): caixinhas "Card do RPG" (descrição, sistema, mestre, jogadores e capa; o papel não vai, é de quem usa o HUB) e "Estado das fichas" no Exportar/Importar. Chaves novas opcionais `card` e `estados` no pacote, que continua `versao: 1`. Ao importar, o card só completa o vazio (jogadores somam sem repetir, até 30; a capa só entra se a imagem existir) e o estado só entra em ficha que existe e ainda não tem estado; nada é trocado. Estado com problema é pulado e contado. A exportação para em 500 estados ou ~8 MB e avisa quantos ficaram de fora. Um "Trocar" futuro tem que guardar uma cópia (`.bak`) antes.
8. ✅ **Ficha modular** (grande, pedida em 11/dez/2026; plano em `planos/ficha-modular.md`, ordem aprovada pelo mestre: A, A2, B, C). Nada específico de um RPG. Exemplo do mestre: ficha do Jailson (Fortaleza de Aço), fora do repo.
   - ✅ **A, formato modular** (codada em 11/dez/2026; revisada e testada pelo QA): o cabeçalho vira árvore (`src/ficha/campos.js`: grupo, lista, número com unidade, atual/máximo, conta `3+agilidade`, dados `1d4+força`, texto; o tipo vem do jeito do valor), estado em jogo versão 2 por caminho com `atual`/`base`/`bonus` (a versão 1 é lida; Rust valida as duas e só grava a 2), cartões com −/+ e bônus na hora, rolar dados com `crypto.getRandomValues` sem viés (`src/ficha/dados.js`; `rolar:` no grupo rola pelo nome; últimas 10 rolagens só na memória), "Gravar na ficha" (`gravarNaFicha.js`: troca só os números no cabeçalho, com confirmação, conflito e versão anterior; sem Rust novo), `caminhos` no `read_file` (ordem dos grupos, `frontmatter::caminhos_das_chaves`), portraits e combate com campos de grupo.
   - ✅ **A2, modo edição** (codada em 11/dez/2026; revisada e testada pelo QA): Usar/Editar na faixa (`EditorFicha.jsx`), rascunho só na memória (`editarCabecalho.js`) e Salvar que reescreve só as linhas mexidas (o resto byte a byte; linha que o HUB não entende = nada grava), com resumo, versão anterior e conflito pelo `writeFile`. Renomear corrige as contas e leva o estado em jogo (`moverCampos`); tirar campo usado em conta pede "Salvar mesmo assim". "+ item" copia a forma de um grupo desta ficha ou de outra ficha do RPG (sem arquivo novo no `.hub`), "montar dado" e "rolar:" pela tela, Ctrl+K "Montar ficha neste arquivo". Prova cruzada: `fixtures/cabecalho-gerado.md` gerado no JS e lido pelo Rust.
   - ✅ **B, molde em imagem** (codada em 11/dez/2026; revisada e testada pelo QA): `.hub/moldes/<arquivo>.json` (`commands/moldes.rs`: listar, carregar, salvar com validação igual à do front em `src/ficha/moldes.js`, fixture `fixtures/moldes.json` lida pelos dois; imagem png/jpg/jpeg/webp do RPG fora da `.hub`; sem apagar). Faixa com Usar | Editar | Molde: `FichaNoMolde.jsx` (caixas em %, −/+ no hover só com CSS, dado rola no clique, "Cartões" alterna), `EditorMolde.jsx` (arrastar, mover, canto, setas, Delete, "+ folha"; ouvintes só no arrasto), `ModoMolde.jsx` (escolher molde vai pro Editar; molde novo só vira arquivo no "Salvar o molde"). `molde:` é chave do HUB. Ctrl+K "Montar molde nesta ficha". A fase C só troca o fundo (`FundoDaFolha`).
   - ✅ **C, PDF como molde** (codada em 11/dez/2026; revisada e testada pelo QA): a folha aceita `.pdf` + `pagina` (`moldes.rs` e `moldes.js`, fixture com pdf). `PaginaPdf.jsx` mede com `fileInfo` antes de ler (50 MB), abre com o pdf.js que já existia (`import()` de `viewers/pdfjs.js`), desenha a página uma vez num canvas de até 1400 px e solta o documento; no cleanup cancela, solta e zera o canvas. Editor escolhe a página (1..N). Falha (grande, senha, quebrado, página que não existe) = aviso + cartões.
9. ⬜ **Ficha modular 2** (grande, pedida em 11/dez/2026): tipos saldo/valor, rolar por caixa e card de crítico, fonte, molde automático e leitura do PDF, efeitos de habilidade, pacote mestre → jogador. Plano em `planos/ficha-modular-2.md`, ordem aprovada: D, E, F, G. Fase F codada (11/dez/2026): padrões por RPG em `.hub/efeitos.json` (`{versao: 1, padroes: [texto]}`, com `{campo}` e `{n}` ou `{dado}`; conferidos no `dados.rs`), `efeitos.js` acha os efeitos nos textos e listas do cabeçalho (busca escapada e com teto) e o `calcular` soma como camada própria (`efeito`, `deEfeitos`; a ficha e o Gravar não mudam); desligados ficam no estado em jogo (`desligados: [id]`, até 100, sem mudar a versão 2: um HUB mais antigo recusa o estado com essa chave). Combate e portraits ainda não somam os efeitos. F2 codada (12/dez/2026): o `.hubficha` leva `efeitos: [padrão]` (opcional, versão 1 mantida); `efeitos.json` estragado recusa o exportar; a prévia mostra novos, iguais e os que não cabem (100 padrões ou 32 KB), com a caixinha "levar os padrões"; o importar relê o destino e só acrescenta no fim (`import_ficha` ganha `efeitos`). Fase G codada (11/dez/2026): `.hubficha` (JSON com a ficha, o molde e os fundos em base64; dependência `base64` declarada, a mesma do Tauri), `commands/pacote_ficha.rs` com `export_ficha`, `preview_ficha`, `import_ficha` e `cancel_ficha`; prévia confere tudo (80 MB medidos antes de ler, 50 MB por fundo, caminhos com nomes reservados e atalhos recusados) e importar cria só arquivos novos, reusa os iguais e acerta o molde e a linha `molde:`. Só a parte da ficha: o item 7 continua na fila. Fase E pronta: "Achar caixas" (`acharCaixas.js`, pixels do canvas, até 2 Mpx, só no clique; 42 ms na ficha real), "Dividir" (linhas × colunas), texto do PDF (`getTextContent`) sugere o campo pela ficha ou pelos pares `rotulo → campo` aprendidos dos moldes salvos (caixa ganha `rotulo`, até 60). Ajuste (12/dez): o rótulo de dentro do quadro vence o de cima e texto de conta ("10+res") não é rótulo; na ficha do Jailson os 22 quadros pegam o nome certo. Fase D pronta: `valores: [campo, ...]` marca os números fixos (marcados no Editar), `pv: 9/16` é o saldo, caixa do molde com `rolar` (`{qtd, lados, soma, bonus}`) e `fonte` (`{tamanho: "auto" | 10..100 % da caixa, peso: 400 | 700}`, também no molde), validados igual no front e no Rust; card da rolagem com crítico (todos no máximo) e falha (todos no 1). Texto nas caixas, T1 (codada em 12/dez/2026): a `fonte` ganha `pt` (4..96, não junto com `tamanho`), `alinhar`, `vertical`, `giro` (0/90/270) e `cor` (`#rrggbb`), chave a chave da caixa sobre o molde, validados igual no JS e no Rust (fixture). O tamanho é o máximo: `letraQueCabe` (conta pura, quebra por palavra, largura 0,6, folga 15%) acha a letra que cabe e o texto quebra em linhas, sem "…"; automático até 70% da caixa e 14 pt; pontos pela largura da folha A4 (595 pt), via a proporção da folha (`RazaoDaFolha`). Lista: um por linha ou com vírgula, o que der a letra maior. Editor: a caixa mostra a letra, "Copiar/Colar letra" e "Todas usam a do molde" (com confirmação). T2 (estúdio do molde, codada em 12/dez/2026): chave `visual` opcional no molde e na caixa (`fundo`/`corBorda` `#rrggbb`, `opaco` 0..100, `borda` 0..3, `cantos` 0..3, `sombra` sim/não, `espaco` 0..2; chave desconhecida é erro), validada igual no JS e no Rust (fixture); `estiloDoVisual` faz o CSS com `rgba` calculado no JS; o espaço por dentro entra na conta da letra. Editor: barra colada na caixa escolhida (`role="toolbar"`, presa na folha pelas %, não pega o foco, Esc volta à caixa), visual no painel (caixa e molde todo), 4 temas (Limpo, Etiqueta, Escuro, Destaque; aplicar tira o estilo próprio das caixas, com confirmação) e desfazer/refazer (`historico.js`, 100 passos por referência, arrastar cor ou transparência vira um passo; Ctrl+Z/Ctrl+Y fora de campos de texto). Copiar/Colar letra leva também o visual. T3 (ficha viva no molde, codada em 12/dez/2026): no Editar, "Ver no molde" troca o formulário pela `MoldeEditarFicha.jsx`. Ela liga a caixa ao nó do rascunho por `noPorCaminho` (só procura) e muda por `mudarValor`/`mudarItens`. Texto: campo na própria caixa com a letra do molde (`TextoDaCaixa` com `children(estilo)`). Número: ▲▼, setas e roda, com ouvinte não passivo só com foco. Lista: etiquetas com ×, +, arrastar no soltar, Alt+setas e aviso `aria-live`. Conta e dado só aparecem. Desfazer/refazer pelo mesmo `usarHistorico` (agora em ref; mudança por fora, como formulário, Cancelar ou Salvar, zera o histórico). Nada grava antes do Salvar do Editar. No Usar, a roda mexe no número clicado (estado em jogo). Rótulos no editor do molde (codado em 12/dez/2026, plano `planos/molde-rotulos.md`): cada opção de letra e visual (barra e painel) tem um nome curto em cima, a explicação no passar do mouse (`title`) e o `aria-label` (componente `Rotulado`); "Caixa…" virou "Fundo e borda…"; as setas da barra acham os campos dentro dos rótulos. No editor, a caixa e a sugestão mostram o nome do campo pequeno, itálico, numa linha com "…" (`nomeNaCaixa`, `estiloDoNome` em `moldes.js`), com a cor, o peso e o giro da letra. Fora: valor longo no "Ver no molde" ainda pode partir palavra. Molde com o PDF inteiro (codado em 12/dez/2026, plano `planos/molde-pdf-inteiro.md`): o formato não muda (uma folha por página, mesmo `arquivo`, `pagina` 1..N); o limite de folhas subiu de 8 para 20 (`LIM.folhas`, `MAX_FOLHAS`, fixture com 20 boas e 21 ruim), e um HUB mais antigo recusa molde com mais de 8. Criar com PDF tem "Todas" (`moldeNovo(nome, arquivo, 0, total)`); no editor, "+ as outras páginas" (`comTodasAsPaginas`, um passo do desfazer; desligado com PDFs misturados, completo ou no limite). `pdfAberto.js` (puro, testado): um documento do pdf.js por arquivo e versão, com contagem de quem usa (o último fecha), fila de um desenho por vez e `pertoDaTela` com folga. `PaginaPdf.jsx` lê os bytes uma vez (não usa mais `useBytes`), dá a proporção da página antes de desenhar e só desenha a até uma tela do painel que rola (`IntersectionObserver`), soltando o canvas a duas telas. Tirar folha limpa rótulos e sugestões. O `.hubficha` não mudou (o PDF vai uma vez; teste Rust novo).

## Fora do HUB (separado)

- Reorganizar a pasta do RPG real (fora deste repo) na taxonomia da sidebar (sistemas, reinos, personagens, bestiário) e quebrar o livro em arquivos. Depende de decidir se a pasta vira a fonte do canon no lugar do livro.
- Na etapa 10, pôr o cabeçalho de números nas fichas do RPG real.
