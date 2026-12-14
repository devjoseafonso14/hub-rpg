# HUB de RPG

Escudo de mestre local (Tauri 2 + Rust + React/Vite). O que é, regras, stack e etapas: `BRIEFING.md`. Testes: `testes/README.md`.

Conversa com o mestre em português do Brasil, simples e curto.

## Regras

- Rápido e leve: nada de animação ou timer que fica rodando; escondido não trabalha.
- O app só grava arquivos do RPG no "Salvar" explícito e nunca apaga nem renomeia arquivos do RPG.
- Nada específico de um RPG no código. Front fala com o Rust só por `src/api.js`.
- `exemplo/` pode ter testes do mestre não commitados: não mexer e deixar fora dos commits (`git add -A -- . ':!exemplo'`).
- Nunca apagar `%LOCALAPPDATA%\app.hubrpg` (logins dos sites). Só `app.hubrpg.teste` é do app de teste.
- Testes no app de verdade só com `testes/app/`: mudo, sem câmera nem microfone, fora da tela, sem roubar o foco.
- Commit e push só quando o mestre pedir, sempre no `origin`. Nada de chave de API, IP ou dado pessoal no repositório.
- Ao terminar uma mudança, atualizar o `BRIEFING.md` (etapa e linha de andamento).
- Mudança de interface (tela, painel, estilo): o dev usa a skill `frontend-design` no plano e no código, sem quebrar as regras acima (nada de animação rodando, cor do RPG, visual atual do app). Ela não entra no lore nem no Rust.
- Superpowers: o fluxo dos agentes abaixo manda (plano em `planos/`, debate, ok do mestre). Do Superpowers só valem `systematic-debugging` pra achar bug e `verification-before-completion` antes de dizer que está pronto. Nada de brainstorming, writing-plans, TDD obrigatório, worktrees ou subagentes dele no lugar dos nossos.
- Nunca gerar instalador: nada de `Gerar instalador.bat`, `npm run instalador` nem `tauri build` de release. O único build permitido é o de teste (`testes/app/compilar.ps1`, debug e sem instalador).

## Fluxo de mudanças (agentes em `.claude/agents/`)

A conversa principal é o **geral**: chama cada agente, leva as respostas de um pro outro e fala com o mestre. Os agentes não se chamam entre si; o que eles combinam fica no plano, em `planos/<nome>.md` (modelo em `planos/MODELO.md`). O plano é a memória do fluxo.

**Tamanho decide o fluxo:**
- **Pequena** (um estilo, um texto, um bug localizado): direto, sem agentes.
- **Média** (uma parte do app, poucos arquivos, sem Rust novo nem dependência nova; ex.: passagem de música na hora): dev, revisor, QA.
- **Grande** (etapa nova, Rust + front, dependência ou formato de arquivo novo): dev, engenheiro, QA, com debate.

**Passos:**
1. **dev** (modo plano): escreve o plano.
2. Debate, uma rodada (grande: no máximo duas):
   - média: **revisor** (modo debate);
   - grande: **engenheiro** e **qa** (modo debate), juntos.
3. **dev** (modo resposta): aceita ou recusa cada ponto e escreve o "Plano final".
4. **Mestre aprova:** mostrar o plano final em poucas linhas e esperar o ok. Sem ok, nada de código. Com o ok, o geral escreve no plano, logo abaixo do "Plano final": **Aprovado pelo mestre** em <data> ("<palavras dele>").
5. **dev** (modo código): implementa, roda build e testes uma vez, atualiza o briefing.
6. **revisor** ou **engenheiro** (modo revisão do diff) logo depois de cada mudança.
6b. **qa** (modo teste) só depois de TODO o escopo do pedido do mestre estar pronto (todas as mudanças do pedido codadas e revisadas): uma compilação e uma rodada cobrindo tudo, proporcional.
7. Se houver bug: dev corrige; o QA reconfere só o que mudou.
8. Entregar ao mestre: o que mudou, o que foi testado (com prova), o que só ele pode conferir (ouvido, Discord, Word). Commit só se ele pedir.

**Economia (o geral cuida disso):**
- **Esforço por modo** (o geral passa `effort` em cada chamada; o padrão do arquivo do agente vale quando não passa):
  - **médio:** dev no modo plano e no modo código; engenheiro e revisor no modo revisão do diff;
  - **baixo:** dev no modo resposta e nas correções de bug apontado; engenheiro, revisor e qa no modo debate; qa no modo teste;
  - **o geral** roda em baixo (repassar avisos, resumir, commit e push, mudança pequena direta).
- Cada pedido a um agente diz os arquivos e trechos que importam (caminho e linhas), pra ele não explorar o projeto.
- **Um dev por melhoria:** o mesmo agente dev faz o plano, a resposta ao debate, o código e as correções daquela melhoria (continuar com SendMessage), pra não pagar a leitura inicial de novo a cada fase. Revisor, engenheiro e QA podem ser agentes novos a cada vez; a memória deles é o plano.
- Uma conversa nova do Claude Code pra cada mudança média ou grande, em vez de continuar uma conversa longa.
