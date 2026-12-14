# HUB de RPG

Escudo de mestre que roda no PC. Lê pastas de documentos de RPG e mostra o conteúdo em painéis que você monta, redimensiona e salva. App de desktop feito com Tauri (Rust + React). Não tem servidor: tudo fica nas suas pastas, e a internet só é usada se você abrir um site pelo botão "Sites".

Feito pro mestre de mesa, e serve pra qualquer sistema: o app não tem nada de um RPG específico. Junta num lugar só os textos, PDFs, Word e imagens do seu RPG, as fichas (com molde em cima do PDF ou da imagem da ficha), o combate, a mesa de som e os portraits pra live. Stack: Tauri 2 + Rust + React/Vite.

> **Só pra Windows (10 e 11).** O app usa peças do Windows (o motor WebView2 e o modo escuro dos sites nos painéis) e hoje não compila no Linux nem no macOS.
>
> O instalador não tem assinatura digital, então o Windows pode mostrar "O Windows protegeu o computador". Pra instalar mesmo assim, clique em **Mais informações** › **Executar assim mesmo**.

![Sessão com o combate, a magia e um monstro abertos lado a lado](docs/capturas/sessao.png)

![Editor de molde da ficha](docs/capturas/molde.png)

O plano completo está no [BRIEFING.md](BRIEFING.md). Como o projeto foi feito, com IA agêntica (agentes de dev, revisão e QA): [docs/processo](docs/processo/README.md). Licença: [MIT](LICENSE).

## Usar (app instalado)

1. Rode o instalador `HUB de RPG_<versão>_x64-setup.exe` (ver "Gerar o instalador"). Não pede administrador: instala só pro seu usuário e cria atalho no menu Iniciar.
2. Na tela inicial, escolha a pasta onde ficam seus RPGs. Cada subpasta dela é um RPG.

A pasta escolhida fica salva em `%APPDATA%\app.hubrpg\config.json`. Pra desinstalar: Configurações do Windows › Aplicativos.

### Organizar um RPG

- **Sidebar = pastas.** Cada pasta vira um grupo, cada arquivo um item. Regras completas (ordem, prefixo `01-`, cabeçalho `titulo`/`ordem`/`oculto`, página da pasta) no [BRIEFING.md](BRIEFING.md), em "Como o HUB lê uma pasta".
- **`.hub/`** dentro do RPG é do HUB: `rpg.json` (nome, descrição, capa, cor), `layouts/` (layouts salvos) e `modelos/`.
- **Modelos:** todo `.md` em `<RPG>/.hub/modelos/` aparece como modelo no "+ Novo arquivo". No texto, `{{nome}}` vira o nome digitado. Veja `exemplo/RPG Teste/.hub/modelos/Encontro.md`.
- Dá pra editar um `.md` no próprio HUB: botão **Editar** no painel, depois **Salvar arquivo** (ou Ctrl+S no texto). O modo **Visual** tem botões (título, negrito, listas, tabela, link pra outro arquivo do RPG), sem precisar saber markdown; o modo **Markdown** mostra o texto cru. No Visual o HUB reescreve o markdown do arquivo do jeito dele ao salvar (ex.: alinha as tabelas); o conteúdo é o mesmo. Nada vai pro disco antes de salvar. A versão anterior fica guardada em `<rpg>/.hub/versoes/` (as 20 últimas de cada arquivo, com data em UTC no nome), e se o arquivo mudou em outro editor enquanto isso o HUB avisa em vez de gravar por cima.
- **Formatos que abrem:** `.md` (ver e editar), PDF, imagens (`.png`, `.jpg`, `.gif`, `.webp`, `.svg`...) e `.docx` (ver quase igual ao Word e editar o texto, inclusive dentro das tabelas; imagens e o resto do arquivo ficam como estão). Outros formatos aparecem apagados na barra lateral.
- **Busca** (campo no topo da barra lateral, ou Ctrl+K): acha pelo nome do arquivo (tolera erro de digitação) e pelo texto de dentro dos `.md`, `.docx` e PDFs, sem ligar pra acento ou maiúscula. Clicar num trecho abre o arquivo já nele, com o termo destacado e ▲▼ pra andar entre as ocorrências (no PDF, entre as páginas). Na primeira busca o HUB lê o texto dos PDFs (livro grande demora um pouco) e guarda em `<rpg>/.hub/cache/busca-pdf.json`; depois só relê o PDF que mudar. PDF escaneado (só imagem) não tem texto pra achar.
- **Sites** (botão no layout aberto e na mesa de som): abre sites como Tabletop Audio e Roll20 num painel, como se fosse um arquivo; o ↗ abre em janela separada. Adicione os seus, com nome e pastas; a lista é de cada RPG. Link que abriria outra aba vira outra aba do painel. Em Configurações (engrenagem) dá pra deixar todos os sites no modo escuro.
- **Mesa de som** (botão na tela do RPG e no layout aberto): coloque os áudios (`.mp3`, `.ogg`, `.wav`, `.m4a`, `.flac`...) na pasta do RPG, crie listas ("Cidade", "Combate") e clique pra tocar. As listas são painéis: dá pra arrastar, redimensionar e juntar em abas. Cada som tem volume, loop, início e fim, e vários tocam juntos. Nos sons curtos, o modo "natural" (no "⋯") varia cada repetição; nas músicas, dá pra marcar quando uma passa pra próxima. O som sai da **tela da live**, que mostra só a imagem ou o vídeo (`.mp4`, `.webm`) escolhido na fila "Imagens": é essa janela que você transmite no Discord ou OBS. Dois cliques ou F11 deixam ela em tela cheia.
- **Baixar áudio por link** (na janela "Adicionar sons" da mesa): só aparece se o `yt-dlp.exe` estiver instalado e no `PATH` do Windows (o HUB não traz nem atualiza o yt-dlp; ele é quem usa a internet). Cole o link, escolha nome e pasta e clique "Baixar e guardar": o áudio vira um arquivo novo na pasta (nunca substitui outro) e entra na lista. Só áudio, sem converter (`.m4a`, `.webm`, `.mp3`...), até 300 MB e 10 minutos. Use com áudio seu ou de licença livre. O HUB roda o `yt-dlp.exe` que achar no `PATH` (fora da pasta dos RPGs e do app).
- **Exportar e importar** (no fim da tela do RPG): layouts, listas de som, sites e cor num arquivo `.json` só, pra backup ou pra levar pra outro PC. Importar não apaga nem substitui nada. Os arquivos do RPG não vão junto.
- Também dá pra editar no seu editor de sempre: o painel atualiza sozinho ao salvar. O HUB nunca apaga nem renomeia arquivos do RPG; criar arquivo novo recusa nome que já existe.

## Desenvolver

### Requisitos (Windows)

- [Node.js](https://nodejs.org/) LTS (testado com a 24)
- [Rust](https://rustup.rs/) (`rustup`, toolchain `stable-x86_64-pc-windows-msvc`)
- Visual Studio Build Tools com "Desenvolvimento para desktop com C++"
- WebView2 (já vem no Windows 10/11 atualizado)

Instalação rápida pelo terminal:

```powershell
winget install --id Rustlang.Rustup -e
winget install --id Microsoft.VisualStudio.BuildTools -e --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
```

### Comandos

Atalho: dê dois cliques em **`Abrir HUB.bat`**, na raiz do repo. Ele confere as dependências e roda `npm run tauri dev`. A janela preta fecha junto com o app.

```powershell
npm install          # uma vez, e sempre que o package.json mudar
npm run tauri dev    # abre o app em modo dev, recarregando ao salvar
npm test             # testes do Rust (cargo test)
npm run tauri build  # gera o instalador
```

Em modo dev, sem pasta escolhida, o app usa `exemplo/`, que tem o RPG de teste.

Com o modo dev rodando, dá pra abrir as telas também num navegador comum em <http://127.0.0.1:1420>. Fora do Tauri o front usa dados falsos (`src/dev/mock.js`), o que ajuda a mexer no visual. Cenários: `?cenario=sem-pasta`, `?cenario=vazio`, `?cenario=sem-layouts`, `?cenario=erro`. Isso nunca entra no app instalado.

### Gerar o instalador

Duplo clique em **`Gerar instalador.bat`**, ou:

```powershell
npm run instalador
```

O instalador fica na **pasta principal do projeto**: `HUB de RPG_<versão>_x64-setup.exe`. É esse arquivo que vai pros colegas. Só fica o da versão atual: a cópia de uma versão antiga é trocada pela nova. O git ignora esse arquivo, e o original continua em `src-tauri/target/release/bundle/nsis/`. A versão fica em `src-tauri/tauri.conf.json` (`version`); suba ela a cada instalador novo pra o Windows tratar como atualização.

A primeira vez demora alguns minutos e baixa as ferramentas do NSIS (só uma vez). Quem instala não precisa de Node nem Rust; só do WebView2, que já vem no Windows 10/11 (se faltar, o instalador baixa).

O ícone sai de `src-tauri/app-icon.svg`: depois de mudar, rode `npx tauri icon src-tauri/app-icon.svg` (e apague as pastas `android/` e `ios/` que ele cria em `src-tauri/icons/`).

### Atualizar

Puxe as mudanças (`git pull`), rode `npm install`, suba a versão e gere o instalador de novo. Instalar por cima mantém a pasta escolhida e os layouts (que ficam nas pastas dos RPGs).

## Estrutura

- `src/`: front (React). `src/api.js` é o único arquivo que fala com o Rust.
- `src-tauri/`: backend (Rust). Lê as pastas e grava só dentro de `.hub/`.
- `exemplo/RPG Teste/`: RPG de exemplo, com um caso de cada regra de leitura da pasta. É a base dos testes.
