// Ficha de exemplo que o HUB cria quando um RPG vira "Jogador" (no Salvar do card).
// Fica na pasta do RPG; nunca sobrescreve uma que já exista com o mesmo nome.
import { createFile } from "../api";

export const NOME_FICHA_EXEMPLO = "Ficha de exemplo";

export const TEXTO_FICHA_EXEMPLO = `---
pv: 20
pm: 10
defesa: 12
iniciativa: 2
---

# Ficha de exemplo

Esta ficha foi criada pelo HUB pra mostrar como funciona. Pode renomear, mudar ou apagar.

## Como controlar em jogo

1. Os números ficam no **cabeçalho**, entre as duas linhas \`---\` lá em cima.
2. Troque pelos do seu personagem e use os nomes que o seu sistema tiver (\`sanidade: 50\`, \`mana: 8\`...).
3. Só valor que é número vira controle (\`2d6+3\` ou texto ficam de fora).
4. Clique no escudo no topo da ficha: aparecem − e +, condições e anotações.

O que muda em jogo fica guardado à parte; este arquivo não é alterado. "Resetar" volta aos números daqui.

## Personagem

- **Nome:**
- **Classe / origem:**
- **Atributos:**
- **Habilidades:**
- **Equipamento:**
`;

/** Cria a ficha de exemplo. Se já existir, não faz nada (devolve null). */
export async function criarFichaExemplo(rpg) {
  try {
    return await createFile(rpg, "", NOME_FICHA_EXEMPLO, null, TEXTO_FICHA_EXEMPLO);
  } catch (e) {
    if (String(e?.message ?? e).startsWith("já existe")) return null;
    throw e;
  }
}
