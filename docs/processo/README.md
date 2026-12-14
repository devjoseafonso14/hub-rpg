# Como o HUB foi feito: desenvolvimento com IA agêntica

O HUB de RPG foi construído com o [Claude Code](https://claude.com/claude-code) trabalhando como uma pequena equipe de agentes. Eu (o "mestre", dono do projeto) digo o que quero e aprovo; os agentes planejam, debatem, escrevem o código, revisam e testam. Esta pasta mostra as regras e os agentes de verdade usados no projeto.

## A equipe

| Agente | Papel |
|---|---|
| **geral** (conversa principal) | Fala comigo, chama cada agente, leva a resposta de um pro outro. Não codifica mudança grande sozinho. |
| [**dev**](agentes/dev.md) | Escreve o plano antes de codar, responde ao debate e, depois do meu ok, implementa. |
| [**engenheiro**](agentes/engenheiro.md) | Avalia arquitetura, desempenho, segurança e bibliotecas; revisa o código pronto. |
| [**qa**](agentes/qa.md) | Aponta casos de borda e critérios de pronto; testa no app de verdade e escreve testes automáticos. |
| [**revisor**](agentes/revisor.md) | Nas mudanças médias, faz numa passada só o papel do engenheiro e do QA. |

Os agentes não se chamam entre si. O que eles combinam fica escrito no plano (`planos/<nome>.md`), que é a memória do fluxo.

## O fluxo

O tamanho da mudança decide quanto processo ela leva:

- **Pequena** (um estilo, um texto, um bug localizado): direto, sem agentes.
- **Média** (uma parte do app, poucos arquivos): dev → revisor → dev → **meu ok** → código → revisão → QA.
- **Grande** (Rust + front, dependência ou formato de arquivo novo): dev → engenheiro e QA em debate → dev → **meu ok** → código → revisão → QA.

```
ideia → plano (dev) → debate (revisor / engenheiro + qa) → plano final (dev)
      → ok do mestre → código + build + testes (dev) → revisão do diff
      → teste no app de verdade (qa) → entrega com provas
```

Nenhuma linha de código é escrita antes de eu aprovar o plano final. Na entrega, o agente diz o que mudou, o que foi testado (com print ou saída de teste) e o que só eu posso conferir.

## Regras que valem pra todos

As regras completas estão em [regras.md](regras.md). As principais:

- **Leve:** nada de animação ou timer rodando; o que está escondido não trabalha.
- **Os arquivos do usuário são sagrados:** o app só grava no "Salvar" e nunca apaga nem renomeia nada.
- **Genérico:** nada de um RPG específico no código.
- **Teste seguro:** o QA testa numa cópia do app, mudo, sem câmera nem microfone, fora da tela e sem roubar o foco.
- **Economia:** cada agente roda com o esforço do seu papel (planejar e revisar mais; debater e testar menos) e recebe os arquivos e linhas que importam, pra não reler o projeto inteiro.

## Exemplo real

[planos/exemplo-embelezar-3.md](planos/exemplo-embelezar-3.md) é o plano de uma mudança de visual, do jeito que ficou: o plano do dev, o debate com o revisor, o plano final aprovado, a revisão (que achou um erro antes de chegar em mim) e o resultado do QA com as medidas. O modelo em branco está em [planos/MODELO.md](planos/MODELO.md).

No dia a dia, esses arquivos ficam em `.claude/agents/`, `CLAUDE.md` e `planos/`; aqui está uma cópia pra leitura, tirada em 14/dez/2026. Se algo aqui divergir deles, vale o que está lá.
