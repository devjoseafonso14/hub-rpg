# Embelezar 3: molde em painel estreito, botões-ícone, árvore e régua

**Situação:** pronta (revisada e testada no app de teste em 13/dez/2026; falta o mestre conferir no PC real)

## Pedido
O mestre escolheu 4 melhorias de aparência (só aparência, nada de comportamento, arquivo salvo ou Rust):
1. Editor do molde num painel estreito do layout: a lista da direita come a folha.
2. Botões só com ícone (globo, pena, mesa no layout; engrenagem e "?" no topo) pequenos, apagados e desalinhados dos botões com texto.
3. Árvore de arquivos da lateral: toda pasta em negrito, hierarquia achatada.
4. Régua: tamanhos de letra, espaços, cantos e cores soltos no CSS passam pros valores padrão do app.

Já feito antes (não repetir): `planos/embelezar.md` (camadas, fio, cantoneiras, barrinha no arquivo ativo) e `planos/embelezar-2.md` (botões com borda, cabeçalho da ficha e do molde, cartões, busca).

## Para o mestre
- **Molde num painel estreito:** quando o painel do molde fica fino, a lista de campos sai do lado e vai pra uma faixa embaixo da folha, presa no pé do painel, com rolagem própria. A folha passa a usar a largura toda. Em painel largo nada muda.
- **Botões só com ícone:** os ícones do topo (globo, espada, mesa, engrenagem, "?") ficam na mesma cor dos botões com texto, centrados na mesma linha e na mesma altura que "Salvar como…", "Salvar" e "Trocar pasta". Entre os ícones e os botões de salvar entra um respiro pequeno, pra separar "ferramentas" de "salvar".
- **Árvore da lateral:** as pastas deixam de ser negrito (continuam com o ícone de pasta dourado e a setinha). Cada nível de pasta aberta ganha uma linha fina vertical, parada, mostrando o que está dentro do quê. O arquivo aberto continua sendo o único destacado.
- **Régua:** por dentro, o CSS passa a usar os tamanhos padrão. Na tela não deve mudar nada visível (no máximo 1px num canto ou outro).

## Como vai funcionar

Direção de design (skill `frontend-design`): o app já tem identidade (Palatino nos títulos, fio dourado, cantoneiras, fundo tingido pela cor do RPG). Aqui a escolha é **disciplina, não enfeite**: nenhuma cor, fonte ou efeito novo; o "momento ousado" continua sendo o fio dourado e a barrinha do ativo. As 4 mudanças tiram ruído (negrito em tudo, ícone torto, lista espremida) pra que o destaque do RPG apareça só onde já aparece. Nada anima nem fica rodando. Cores só de tokens (`--texto`, `--borda`, `--destaque`).

Arquivos: `src/styles.css`, `src/som/som.css`, `src/ajuda/ajuda.css` e um atributo no `src/components/Sidebar.jsx`. Nenhum comando do Rust, nada salvo, nenhuma dependência.

### 1. Editor do molde em painel estreito (`styles.css` ~1408-1440)
- `.molde-editor-corpo { container: molde-corpo / inline-size; }` (o corpo é bloco de largura cheia dentro do painel, então não encolhe por causa do contêiner).
- `@container molde-corpo (max-width: 560px)` (folha útil ~330px + 220px da lista + espaço):
  - `.molde-editor-corpo { flex-direction: column; align-items: stretch; }` e `.molde-painel { flex: none; }`.
  - **Opção B (recomendada):** `.molde-painel { position: sticky; bottom: 0; max-height: 40vh; overflow: auto; padding: var(--e2); background: var(--superficie-alta); border-top: 1px solid var(--borda-forte); box-shadow: var(--sombra-1); }` e `.molde-painel-lista { max-height: 160px; }`. A faixa fica sempre à vista no pé do painel enquanto a folha rola; o mestre clica numa caixa e vê o campo sem rolar até o fim.
  - **Opção A (mais simples):** só o empilhamento, sem sticky: a lista fica logo abaixo da folha, e é preciso rolar.
- A ordem no DOM não muda (folha, depois o `aside`), então o Tab segue igual; nada de `order`.
- O `70cqh` do texto da caixa (`.molde-caixa`, `container-type: size`, ~1511) continua medindo a própria caixa, que é o contêiner mais perto.

### 2. Botões só-ícone nas barras (`styles.css` ~99, ~627-690, ~826)
Achados no código:
- `.icone` tem `translate: 0 0.1em` pra alinhar com texto; dentro do `.botao-icone` (grid centrado, sem texto) isso desce o ícone ~1,6px. Correção: `.botao-icone .icone { translate: none; }` (vale no app todo, só centraliza).
- `.botao-icone` usa `--apagado`; ao lado de "Salvar como…" em `--texto` parece desligado. Correção só nas barras de topo: `.barra-acoes .botao-icone, .cabecalho-acoes .botao-icone { color: var(--texto); }` (hover e "ligado" em `--destaque` continuam). Nos painéis os ícones seguem quietos.
- Altura: `.botao-pequeno` dá ~29px e o `.botao-icone` 32px. `.barra-acoes > .botao { min-height: 32px; }`.
- Na tela inicial, `.cabecalho > .cabecalho-acoes` é flex sem `align-items`: o "Trocar pasta" (~42px) estica e a engrenagem e o "?" (32px fixos) ficam colados no topo. Correção: `align-items: center` e `gap: var(--e2)` (era 8px, mesmo valor).
- Respiro entre ferramentas e salvar: `.barra-acoes > .botao-icone + .botao { margin-left: var(--e2); }`.
- Tamanho: fica `--icone` (16px) em todo lugar, como já é. O desenho parece menor porque o traço é fino; ver "Riscos e dúvidas".
- Sem texto novo: todos já têm `title` e `aria-label` (conferido no embelezar-2).

### 3. Árvore da lateral (`styles.css` ~892-1000, `Sidebar.jsx` ~189 e ~235)
- `.arvore-pasta { font-weight: 600 }` sai (fica o peso normal). Pasta continua reconhecível pelo ícone dourado, pela seta e pelo sublinhado pontilhado quando tem página.
- Ativo: continua com fundo tingido, cor `--destaque` e barrinha de 2px (já existe). Não ganha negrito, pra o nome não mudar de largura ao trocar de arquivo.
- Guia de recuo: no `<ul role="group" className="gaveta-conteudo">` entra `style={{ "--nivel": nivel }}` (só atributo; o recuo das linhas continua o mesmo `8 + nivel * 14`). CSS:
  `.arvore .gaveta-conteudo { background: linear-gradient(var(--borda), var(--borda)) no-repeat calc(17px + var(--nivel) * 14px) 0 / 1px 100%; }`
  17px = 8 de recuo + metade da seta (18px). Cada lista aberta desenha só a sua linha; as de fora continuam visíveis porque a lista de dentro fica dentro da de fora. Parado: nenhuma transição nova. O hover e o ativo pintam por cima da linha, o que deixa a linha "entrar" na linha escolhida.
- `.arvore-linha { border-radius: var(--raio) }` (era 6px, igual).
- Forced-colors: `.arvore .gaveta-conteudo` entra na lista `background-image: none` do bloco que já existe (~3497); a guia é enfeite.

### 4. Régua (troca só onde o valor é igual ou ≤1px)
- **Cantos:** `6px → var(--raio)`, `4px → var(--raio-pequeno)` em `styles.css` e `som.css`; `5px` (`som.css:331`) `→ var(--raio-pequeno)` (1px a menos, não dá pra ver). Novo token `--raio-grande: 8px` no `:root` e os `8px` passam pra ele (cartões, modal, mesa). `0 8px 8px 0` (~2354) vira `0 var(--raio-grande) var(--raio-grande) 0`.
- **Espaços:** em `padding`, `margin` e `gap`, só os valores exatos `4/8/12/16/24px` viram `--e1..--e5` (~80 linhas em `styles.css`, ~18 em `som.css`, ~10 em `ajuda.css`). `1/2/3/5/6/10/14/28px` ficam (não há token igual; trocar mudaria o visual).
- **Letras:** `0.8rem` (~2012) e os `13px` do fantasma de arrastar (~3205, ~3220; 13px ≈ 12,8px) `→ var(--letra-pequena)`.
- **Cores do `som.css`:** nenhuma troca. Os fallbacks `var(--borda, #444)` só valem se o token faltar; o `#d9a75a` e os `#000/#111/#fff` ficam pelos motivos abaixo.

### O que fica de fora da régua, e por quê
- `#000` da live (`som.css:5, 20`) e dos portraits (`:600`, `:677`): é fundo de transmissão (o OBS recorta/mostra preto puro). Não é cor do app.
- `#111` do quadro e do nome do portrait (`:612, :640, :866`), `#fff` da caixa e da vaga na miniatura (`:700, :908`), xadrez `#555/#333` (`:919`): fazem parte da imagem que vai pra live ou imitam ela na miniatura da mesa. Têm de ser iguais nas duas telas, com qualquer cor de RPG.
- Fallback `#d9a75a` do `--cor-portrait`: trocar por `var(--destaque)` faria o portrait sem cor escolhida passar a usar a cor do RPG (hoje é sempre dourado). Isso é mudança de visual na live; se o mestre quiser, é outra conversa.
- Cantos `10px` dos portraits (`som.css:599, 836, 850`): forma do portrait na live, não régua de interface.
- `999px`, `50%` (pílula e círculo), `0.6em`, `2px`, `3px`: formas ou detalhes minúsculos sem token igual.
- Letras de título e de vitrine (`2.25rem`, `3.5rem`, `2rem`, `3rem`, `1.15rem`, `1.2rem` e `1.1rem` dos glifos `×`/setas): tamanho único de propósito.
- Letras relativas (`1em`, `0.9em`, `0.85em`, `0.8em`): acompanham o texto em volta (documento, ficha); trocar por rem quebraria o zoom do documento.
- Letras de miniatura (`0.68rem` do minimapa, `0.7rem` do rótulo no molde, `9px` do fantasma): menores que `--letra-pequena` de propósito.
- `1rem` em `.botao-grande` e `.cartao-nome`: é controle, não texto de leitura; `--letra-texto` teria o mesmo valor mas o sentido errado.
- `font-size: 16px` do `:root` e `70cqh`: base e medida da caixa.

## Fora desta mudança
- Aumentar o desenho dos ícones (18px no topo) ou engrossar o traço: muda o "um tamanho de ícone no app todo".
- Mudar o recuo da árvore (14px por nível) ou a ordem de pastas e arquivos.
- Arrumar o resto dos `px` soltos que não têm token igual.
- Qualquer mudança no editor do molde além da posição da lista.

## Riscos e dúvidas
- **Molde, opção A ou B.** Recomendo **B** (faixa presa no pé): com a folha em ~400px de largura ela fica com ~550px de altura e, na A, o mestre teria de rolar até o fim a cada caixa escolhida. Risco da B: a faixa cobre até 40% da altura do painel; a rolagem da folha continua funcionando por trás. Se o mestre preferir ver a folha inteira, vai de A.
- O `container: inline-size` no `.molde-editor-corpo` exige que ele tenha largura vinda de fora (é o caso: bloco dentro do painel). Se em algum lugar ele estiver dentro de algo que encolhe ao conteúdo, a largura iria a 0; o QA confere o molde no painel e em tela cheia.
- Ícones parecerem pequenos mesmo depois do ajuste: se o mestre ainda achar pequeno nas fotos, a próxima rodada é escolher 18px só no topo (decisão dele, porque quebra a regra de um tamanho).
- Troca em massa de `px` por token: risco de pegar um valor parecido mas não igual (ex.: `14px`). A regra é só igualdade exata; o revisor confere no diff.
- Guia da árvore: se a gaveta tiver `overflow: hidden` com fundo próprio em algum tema, a linha pode sumir na animação de abrir; é só durante os 150ms do clique.

## Como testar
Critérios de pronto:
- Molde num painel do layout com ~400px: folha com a largura toda do painel; lista na faixa de baixo (B) ou logo abaixo (A); em painel largo (≥ ~600px) igual a hoje. Tab: folha → caixas → painel, na mesma ordem de antes.
- Barra do layout e topo da tela inicial: ícones e botões com texto no mesmo centro vertical e na mesma altura (32px); ícones em `--texto`; respiro antes de "Salvar como…".
- Árvore: nenhuma pasta em negrito; guia vertical fina em cada nível aberto; só o arquivo ativo destacado.
- Régua: fotos antes e depois iguais (diferença máxima de 1px em cantos); nenhum `6px`/`4px`/`8px` solto em `border-radius` fora da lista "de fora".
- Nada animando em repouso (nenhuma `transition`/`animation` nova).

QA:
- `npm test` e `npm run build`.
- App de teste (`testes/app/`: mudo, fora da tela, sem foco): fotos antes e depois de a4 (tela do RPG/início), a5 (layout), a7 (combate), a8 (mesa de som), com a mesma pasta de exemplo; comparar pixel a pixel nas áreas que não deviam mudar.
- Molde aberto num painel estreito do dock (arrastar o divisor até ~400px) e em painel largo; escolher uma caixa e ver o campo na faixa.
- Duas cores de destaque extremas (a mais clara e a mais escura das 9): guia da árvore visível, ícones do topo legíveis, faixa do molde com borda visível.
- Forced-colors (alto contraste do Windows): guia some sem quebrar; ícones e botões com borda do sistema; faixa do molde com borda.
- Tela da live e portraits: foto antes e depois iguais (as cores fixas não mudaram).

---

## Debate

### Revisor (rodada 1)
**Bloqueantes: nenhum.** Condições de execução:
- A regra `@container` e as regras novas do `.molde-painel` têm de vir DEPOIS de `styles.css:1420-1443` (mesma especificidade, vence a ordem). Atenção: `.molde-painel .molde-grupo/.molde-temas` (3675, 3698) são mais específicas mas só tratam do interior; não conflitam.
- Confirmar no DOM (`EditorMolde.jsx:281/360`) que o `aside` é filho direto do `.molde-editor-corpo` e que nenhum ancestral até o painel do dock tem `overflow: hidden/clip` (senão o `sticky` da opção B não gruda). Se tiver, cair na A.
- Em `.arvore .gaveta-conteudo` use seletor que não pegue outros usos de `gaveta-conteudo` (só há 1 em JSX, `Sidebar.jsx:235`; mas a classe é genérica em `styles.css:3161`, por isso o prefixo `.arvore` é obrigatório).

**Conferido, sem problema:**
- Live: nenhuma regra nova toca `som.css` de live/portrait; a régua só troca valores iguais. `.molde-barra-lugar` é `position:absolute` dentro da folha (`:1717`), não `fixed`, então a contenção de layout do `container-type` no corpo não muda seu posicionamento; `z-index: 3` da barra continua acima do painel sticky (sem z-index).
- `container-type: inline-size` aplica contenção de layout/estilo/inline-size: cria bloco de contenção e contexto de empilhamento no corpo. Nada dentro dele usa `fixed` pelo que vi. `.molde-caixa` com `container-type: size` (`:1511`) é aninhado e mais próximo, `70cqh` segue ok. WebView2 (Chromium) suporta `@container` e `cqh`.
- Ordem de foco: DOM igual, só visual muda (empilhar com sticky não altera Tab). Ok.
- Guia da árvore: fundo no próprio `ul` (que tem `overflow:hidden`, `:3161`); pinta atrás das linhas, sem animação nova. Ok.

**Sugestões:**
1. Opção B: o `max-height: 40vh` no `aside` mais `max-height:160px` na lista é redundante; deixe só um limite. Em janela baixa (~600px) 40vh come a folha; prefira `min(40vh, 280px)`.
2. Faixa B precisa de `z-index: 2` para não ficar atrás de caixas da folha com `z-index` próprio ao rolar; confira no teste.
3. Limiar 560px: medido pelo corpo, que perde margens do painel; teste em 520/560/600px para não ter salto de layout num redimensionar lento (sem histerese).
4. Forced-colors: a faixa B usa `box-shadow`/fundo; garanta `border-top` real (já previsto) e `forced-color-adjust` não necessário.
5. Régua: antes de aplicar em massa, rode um grep que liste só `^\s*(padding|margin|gap|border-radius)` e troque por regex com valor exato; não mexer em `calc()`, `translate`, `top/left/inset` nem em `box-shadow`. Fantasma de arrastar (`3173+`) é imagem capturada: `13px→var(--letra-pequena)` e `6px→var(--raio)` ali ok, mas `--e*` precisa estar definido no `:root` (fantasma é filho de body, ok).
6. `--raio-grande: 8px`: verifique que não existe token com mesmo nome/valor já no `:root` (evitar duplicata).
7. `.botao-icone .icone { translate: none }` vale no app todo: confira o "?" e a engrenagem nos painéis do dock e na mesa de som (foto a8) para não deslocarem 1.6px.

**Casos de borda de maior risco:**
- Molde com muitas caixas: lista rolando dentro da faixa sticky e a folha rolando atrás; roda do mouse na faixa não pode rolar a folha de forma estranha (use `overscroll-behavior: contain` na lista).
- Painel do dock arrastado ao limiar, com caixa escolhida: a barra flutuante `.molde-barra-lugar` perto do pé da folha pode ficar escondida atrás da faixa sticky.
- Árvore com nome de pasta longo e `--nivel` alto (5+): linha a `17+nivel*14px` fica fora do `ul` visível se o painel for estreito; sem quebra, só some.

**Dados do mestre:** nada grava, nada muda em `.hub/`. Critérios de pronto são conferíveis (fotos antes/depois, grep de `border-radius`).
### Dev (resposta 1)
Condições:
- `@container` e regras novas do `.molde-painel` depois de `styles.css:1420-1443`: **aceito.**
- Conferir `aside` filho direto do corpo e nenhum ancestral com `overflow: hidden/clip` até o painel do dock: **aceito.** Confiro no código antes de escrever o sticky; se tiver, fico com a A e aviso.
- Prefixo `.arvore` na guia: **aceito** (já estava `.arvore .gaveta-conteudo`).

Sugestões:
1. Um limite só, `max-height: min(40vh, 280px)` na faixa, e a lista sem limite próprio dentro dela: **aceito.**
2. `z-index: 2` na faixa: **aceito.** No teste conferir que a barra da caixa escolhida (`.molde-barra-lugar`) não fica escondida; como a faixa é sticky, rolar um pouco já mostra a barra, então não mexo nela.
3. Testar o limiar em 520/560/600px: **aceito** (vai pro QA). Sem histerese: é CSS puro, um salto só na passagem.
4. Forced-colors com `border-top` real: **aceito** (já previsto).
5. Régua só em `padding`, `margin`, `gap` e `border-radius` com valor exato, sem `calc()`, `translate`, `top/left/inset` nem `box-shadow`: **aceito.**
6. `--raio-grande`: **conferido**, não existe no `:root` nem no `som.css`. Fica.
7. Conferir "?" e engrenagem no dock e na mesa depois do `translate: none`: **aceito** (vai pro QA, foto a8). Centralizar no botão é o certo em todo lugar.
- `overscroll-behavior: contain` na faixa (o elemento que rola): **aceito.**
- Guia com `--nivel` alto em painel estreito: aceito como está, a linha só some.

Seções mudadas: as do item 1 (Opção B) e do item 4 (régua) valem com os ajustes acima.

## Plano final
Só aparência, nada grava e nada muda de lugar no Tab:
- **Molde em painel estreito** (abaixo de ~560px): a lista de campos vira uma faixa presa no pé do painel, com até 280px de altura e rolagem própria, e a folha usa a largura toda. Em painel largo, igual a hoje. Se o painel não deixar a faixa grudar, a lista só desce pra baixo da folha.
- **Ícones do topo** (globo, espada, mesa, engrenagem, "?"): mesma cor e altura dos botões com texto, centrados, com um respiro antes de "Salvar como…". Tamanho do ícone igual ao de hoje.
- **Árvore da lateral:** pastas sem negrito e uma linha fina parada em cada nível aberto. Só o arquivo aberto fica destacado.
- **Régua:** cantos, espaços e duas letras pequenas passam pros tamanhos padrão, sem mudança visível. A live e os portraits não mudam.
- O QA confere com fotos antes e depois, painel de 520/560/600px, duas cores extremas e alto contraste.

**Aprovado pelo mestre** em 13/dez/2026 ("Aprovo"). Só depois disso o dev começou o código.

## Dev (código)
- Faixa presa (opção B) ficou. Conferido o caminho: `.painel-rolagem` (rola) > `.md` > `.ficha-faixa` (sticky no topo, sem overflow) > `.molde-editor` > `.molde-editor-corpo` > `aside.molde-painel`. Nenhum `overflow: hidden/clip` no meio, então a faixa gruda no pé do `.painel-rolagem`.
- A sombra da faixa é a `--sombra-1` virada pra cima (`0 -6px 18px`), porque a faixa fica por cima da folha.
- Botões: além do respiro antes de "Salvar como…", entrou o mesmo respiro entre "Salvar" e a engrenagem (`.botao + .botao-icone`), pra ficar simétrico (fora do plano final; o revisor viu no diff e ficou). A cor `--texto` vale só quando o botão não está ligado (ligado continua `--destaque`).
- Régua: 145 trocas (script com valor exato, sem `calc()`), `--raio-grande: 8px` no `:root`, `0.8rem` e os dois `13px` → `--letra-pequena`. O `border-radius: 5px` do `ajuda.css:109` ficou como estava (não estava na lista do plano).
- `npm run build` ok; `npm test`: JS 217/217, Rust 157 ok e as 3 falhas conhecidas por causa de `exemplo/` (esses 3 testes leem a pasta de exemplo, que na máquina do mestre tem mudanças dele ainda não commitadas; não têm a ver com esta mudança).

## Revisão do código (revisor)

### Revisão do diff
- **BLOQUEANTE** `src/styles.css:1474-1482`: `.molde-editor-corpo` é o próprio container (`container: molde-corpo / inline-size`) e, dentro do `@container molde-corpo`, a regra `.molde-editor-corpo { flex-direction: column; align-items: stretch }` nunca casa: a consulta só vale pros descendentes. Resultado: a linha continua em row, e só o `.molde-painel` vira sticky/`flex: none` ao lado da folha. Conserto: pôr o `container` num pai (`.molde-editor`, EditorMolde.jsx:269 e PainelFicha.jsx:458, ou um wrapper) e deixar `.molde-editor-corpo` dentro da consulta; ou virar a coluna sem consulta própria (ex.: `flex-wrap: wrap` com `.molde > flex: 1 1 100%`).
- OK: as trocas da régua conferem com os tokens (e1=4, e2=8, e3=12, e4=16, e5=24, raio=6, pequeno=4, grande=8, letra-pequena=0.8rem); só padding/margin/gap/radius e os 3 font-size, sem calc nem box-shadow. Nada da live/portraits mudou de valor nos trechos vistos.
- OK: @container fica depois do bloco 1436-1472 (ordem de cascata certa), prefixo `.molde-*`, faixa com sticky, z-index 2, `min(40vh,280px)`, `overscroll-behavior: contain`, lista com max-height none. Sem animação.
- OK: guia da árvore `.arvore .gaveta-conteudo` (styles.css:1009), `--nivel` vem do Sidebar.jsx:235, conta 17px + nivel*14 bate com o recuo (8 + nivel*14 + 9). Some em forced-colors (styles.css:3592, `background-image: none`).
- OK: `translate: none` só em `.botao-icone .icone` (styles.css:694). Outros usos de `.icone` (arvore, busca, menu, vazio, som) não passam por `.botao-icone`; BotaoIcone.jsx e BotaoCor.jsx só têm ícone, sem texto.
- Sugestão: `.barra-acoes > .botao-icone + .botao` e `+ .botao-icone` somam margin com o gap da barra; conferir na foto que "Salvar como..." não ficou longe demais.
- Sugestão: sombra `rgb(0 0 0 / 0.35)` fixa em cor clara do RPG fica pesada; usar a variável de sombra existente se houver uma que aceite direção.
- Limpeza: `.molde-editor-corpo` aparece duas vezes (1436 e 1474); juntar quando mover o container.

## Dev (correção 1)
- Bloqueante do revisor aceito: o contêiner passou pro pai, `.molde-editor:has(> .molde-editor-corpo) { container: molde-editor / inline-size }`, e a consulta virou `@container molde-editor (max-width: 560px)`. O `:has` deixa de fora o `.molde-editor` da ficha no molde (`PainelFicha.jsx:458`), que não tem corpo. O `.molde-editor-corpo` voltou a ter uma regra só. Dentro do editor do molde não há nada com `position: fixed` (menus e janelas não entram ali).
- Respiro do "Salvar como…": a margem (8px) soma com o espaço da barra (4px) e dá 12px (`--e3`). Fica assim de propósito.
- Sombra da faixa: fica a `--sombra-1` virada pra cima, escrita direto, com comentário.
- `npm run build` ok.

## Resultado do QA
Testado depois da correção 1, na versão já corrigida.
- Build ok; `npm test`: só as 3 falhas Rust conhecidas de `exemplo/` (157 ok).
- Ícones do topo (início e workspace): altura 32, igual a "Salvar"; centro do ícone a 0px do centro do botão (x e y); cor `--texto` quando não ligado. Respiro de "Salvar como…" ok na foto.
- Árvore: peso 400 em tudo; guia de 1px em 17px (nível 0) e 31px (nível 1), só nas listas abertas; ativo destacado.
- Molde (ficha criada só na cópia temporária): largura 520/559/560 = coluna, faixa sticky de 280px colada no pé; 561/600 = linha, estática, 220px ao lado. Na rolagem 0 a faixa cobre ~22px do pé da folha (aceitável).
- Forced-colors: guia some; ícones e faixa com borda do sistema. Cor clara ok. Cor escura fora da paleta (#2a0d4a) apaga os textos de destaque do app todo (não é regressão).
- Não testado pelo QA: mesa de som e combate (a mesa abre sem RPG no teste), comparação pixel a pixel da régua, live (só abriu, sem erro).

## Conferência final (geral)
- Mesa de som e combate abertos no app de teste depois da mudança: iguais às fotos de antes.
- Continua sem conferir: a comparação pixel a pixel da régua (a conferência foi pelo diff, valor por valor, na revisão) e a barra da caixa escolhida perto do pé da folha. Fica pro mestre olhar no PC real.
