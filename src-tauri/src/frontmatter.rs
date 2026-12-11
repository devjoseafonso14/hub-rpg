//! Cabeçalho (frontmatter YAML) dos `.md`.

use gray_matter::Matter;
use gray_matter::engine::YAML;
use serde_json::{Map, Value};

pub struct Documento {
    pub cabecalho: Map<String, Value>,
    pub conteudo: String,
}

/// Separa cabeçalho e conteúdo. Cabeçalho ausente ou com YAML quebrado vira cabeçalho vazio:
/// um arquivo mal escrito nunca derruba a sidebar.
pub fn ler(texto: &str) -> Documento {
    let texto = texto.strip_prefix('\u{feff}').unwrap_or(texto); // BOM do Bloco de Notas
    let texto = texto.replace("\r\n", "\n");
    match Matter::<YAML>::new().parse::<Value>(&texto) {
        Ok(p) => Documento {
            cabecalho: match p.data {
                Some(Value::Object(m)) => m,
                _ => Map::new(),
            },
            conteudo: p.content,
        },
        Err(_) => Documento {
            cabecalho: Map::new(),
            conteudo: texto,
        },
    }
}

/// Ordem em que as chaves de primeiro nível aparecem no cabeçalho. O YAML lido perde a ordem
/// (vira mapa), e a faixa "Controlar" mostra os números na ordem em que o mestre escreveu.
/// Leitura simples, linha a linha: só conta linha sem recuo, que não é comentário nem item de
/// lista e tem `chave:`. Aspas em volta da chave saem. Sem cabeçalho = lista vazia.
pub fn ordem_das_chaves(texto: &str) -> Vec<String> {
    let texto = texto.strip_prefix('\u{feff}').unwrap_or(texto).replace("\r\n", "\n");
    let Some(resto) = texto.strip_prefix("---\n") else {
        return Vec::new();
    };
    let mut out: Vec<String> = Vec::new();
    for linha in resto.lines() {
        if linha.trim_end() == "---" || linha.trim_end() == "..." {
            return out;
        }
        let Some(primeiro) = linha.chars().next() else { continue };
        if primeiro.is_whitespace() || matches!(primeiro, '#' | '-' | '[' | '{' | '|' | '>') {
            continue;
        }
        let chave = match primeiro {
            '"' | '\'' => linha[1..].split(primeiro).next().map(str::to_string),
            _ => linha.split_once(':').map(|(k, _)| k.trim().to_string()),
        };
        if let Some(chave) = chave.filter(|k| !k.is_empty()) {
            if !out.contains(&chave) {
                out.push(chave);
            }
        }
    }
    Vec::new() // cabeçalho sem fim: não é cabeçalho
}

/// Chave e valor de uma linha `chave: valor` (chave entre aspas vale). `None` = não é uma linha de
/// chave (item de lista, YAML em linha, âncora...).
fn chave_e_valor(conteudo: &str) -> Option<(String, &str)> {
    let primeiro = conteudo.chars().next()?;
    let (chave, resto) = match primeiro {
        '"' | '\'' => {
            let mut chave = String::new();
            let mut fim = None;
            let mut it = conteudo.char_indices().skip(1).peekable();
            while let Some((i, c)) = it.next() {
                if primeiro == '"' && c == '\\' {
                    if let Some((_, prox)) = it.next() {
                        chave.push(prox);
                    }
                } else if c == primeiro {
                    if primeiro == '\'' && it.peek().is_some_and(|(_, p)| *p == '\'') {
                        it.next();
                        chave.push('\'');
                    } else {
                        fim = Some(i + 1);
                        break;
                    }
                } else {
                    chave.push(c);
                }
            }
            let resto = conteudo[fim?..].trim_start_matches(' ');
            (chave, resto.strip_prefix(':')?)
        }
        '-' | '[' | '{' | '|' | '>' | '?' | '&' | '*' | '!' | '%' | '@' | '`' | '#' => return None,
        _ => {
            let pos = conteudo
                .char_indices()
                .find(|&(i, c)| c == ':' && conteudo[i + 1..].chars().next().is_none_or(|p| p == ' ' || p == '\t'))?
                .0;
            (conteudo[..pos].trim_end().to_string(), &conteudo[pos + 1..])
        }
    };
    if !resto.is_empty() && !resto.starts_with([' ', '\t']) {
        return None;
    }
    if chave.trim().is_empty() {
        return None;
    }
    Some((chave, resto.trim()))
}

/// Caminhos de todas as chaves do cabeçalho na ordem em que estão escritas, com os grupos (`a.b`)
/// seguindo o recuo. Leitura simples, linha a linha (a mesma de `src/ficha/cabecalhoTexto.js`):
/// o que vem mais fundo que um valor que não é grupo (texto em várias linhas, bloco `|`/`>`, item
/// de lista) é continuação e não conta. Recuo com tab, YAML em linha `{ }` e o resto que ela não
/// entende só ficam de fora (o front cai na ordem alfabética). Sem cabeçalho = lista vazia.
pub fn caminhos_das_chaves(texto: &str) -> Vec<String> {
    let texto = texto.strip_prefix('\u{feff}').unwrap_or(texto).replace("\r\n", "\n");
    let Some(resto) = texto.strip_prefix("---\n") else {
        return Vec::new();
    };
    let mut out: Vec<String> = Vec::new();
    let mut pilha: Vec<(usize, String, bool)> = Vec::new(); // (recuo, chave, é grupo)
    for linha in resto.lines() {
        if linha.trim_end() == "---" || linha.trim_end() == "..." {
            return out;
        }
        let conteudo = linha.trim_start_matches(' ');
        if conteudo.trim().is_empty() || conteudo.starts_with('#') {
            continue;
        }
        let recuo = linha.len() - conteudo.len();
        while pilha.last().is_some_and(|p| p.0 >= recuo) {
            pilha.pop();
        }
        if pilha.last().is_some_and(|p| !p.2) || conteudo.starts_with('\t') {
            continue; // continuação de um valor, ou recuo com tab
        }
        let Some((chave, valor)) = chave_e_valor(conteudo) else {
            pilha.push((recuo, String::new(), false)); // item de lista etc.: o que vier mais fundo é dele
            continue;
        };
        let grupo = valor.is_empty() || valor.starts_with('#');
        let caminho = pilha.iter().map(|p| p.1.as_str()).chain([chave.as_str()]).collect::<Vec<_>>().join(".");
        if !out.contains(&caminho) {
            out.push(caminho);
        }
        pilha.push((recuo, chave, grupo));
    }
    Vec::new() // cabeçalho sem fim: não é cabeçalho
}

/// Os campos do cabeçalho que mudam a sidebar.
#[derive(Debug, Default, PartialEq)]
pub struct Exibicao {
    pub titulo: Option<String>,
    pub ordem: Option<f64>,
    pub oculto: bool,
    pub icone: Option<String>,
}

impl Exibicao {
    pub fn de(cabecalho: &Map<String, Value>) -> Self {
        let texto = |k: &str| {
            cabecalho
                .get(k)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(String::from)
        };
        Exibicao {
            titulo: texto("titulo"),
            ordem: cabecalho.get("ordem").and_then(Value::as_f64),
            oculto: cabecalho
                .get("oculto")
                .and_then(Value::as_bool)
                .unwrap_or(false),
            icone: texto("icone"),
        }
    }

    /// Lê só o que a sidebar precisa de um arquivo `.md`. Erro de leitura = sem cabeçalho.
    pub fn do_arquivo(caminho: &std::path::Path) -> Self {
        std::fs::read_to_string(caminho)
            .map(|t| Self::de(&ler(&t).cabecalho))
            .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn caminhos_seguem_o_recuo() {
        let t = include_str!("../../src/ficha/fixtures/cabecalho.md");
        let esperado: Vec<String> = include_str!("../../src/ficha/fixtures/cabecalho.caminhos.txt").lines().map(String::from).collect();
        assert_eq!(caminhos_das_chaves(t), esperado);
        assert_eq!(caminhos_das_chaves(&t.replace('\n', "\r\n")), esperado);
        assert_eq!(caminhos_das_chaves(&format!("\u{feff}{t}")), esperado);
        assert!(caminhos_das_chaves("# sem cabeçalho\npv: 3\n").is_empty());
        assert!(caminhos_das_chaves("---\npv: 3\nsem fim\n").is_empty());
    }

    #[test]
    fn le_o_cabecalho_das_fixtures_do_front_igual_ao_json() {
        // a mesma fixture que o front usa: o YAML lê o que o teste do front espera
        let lido = Value::Object(ler(include_str!("../../src/ficha/fixtures/cabecalho.md")).cabecalho);
        let esperado: Value = serde_json::from_str(include_str!("../../src/ficha/fixtures/cabecalho.json")).unwrap();
        assert_eq!(lido, esperado);
        // prova cruzada do modo edição: o texto que o front gera é lido como o front quis
        let gerado = Value::Object(ler(include_str!("../../src/ficha/fixtures/cabecalho-gerado.md")).cabecalho);
        let quis: Value = serde_json::from_str(include_str!("../../src/ficha/fixtures/cabecalho-gerado.json")).unwrap();
        assert_eq!(gerado, quis);
    }

    #[test]
    fn ordem_das_chaves_como_escrito() {
        let t = "\u{feff}---\r\npv: 30\r\npm: \"12\"\r\n# comentário\r\nlista:\r\n  - a\r\n  sub: 1\r\n\"defesa total\": 15\r\n'b': 2\r\npv: 9\r\niniciativa: 3\r\n---\r\n# Corpo\r\nfora: 1\r\n";
        assert_eq!(ordem_das_chaves(t), ["pv", "pm", "lista", "defesa total", "b", "iniciativa"]);
        assert!(ordem_das_chaves("# sem cabeçalho\npv: 3\n").is_empty());
        assert!(ordem_das_chaves("---\npv: 3\nsem fim\n").is_empty());
        assert!(ordem_das_chaves("---\n---\n").is_empty());
    }

    #[test]
    fn separa_cabecalho_e_conteudo() {
        let d = ler("---\ntitulo: Alquimia (Mestre)\nordem: 1\n---\n# Corpo\n\ntexto\n");
        let e = Exibicao::de(&d.cabecalho);
        assert_eq!(e.titulo.as_deref(), Some("Alquimia (Mestre)"));
        assert_eq!(e.ordem, Some(1.0));
        assert!(!e.oculto);
        assert!(d.conteudo.contains("# Corpo"));
        assert!(!d.conteudo.contains("titulo:"));
    }

    #[test]
    fn sem_cabecalho() {
        let d = ler("# Só corpo\n\n---\n\nlinha horizontal acima\n");
        assert!(d.cabecalho.is_empty());
        assert!(d.conteudo.contains("# Só corpo"));
        assert!(d.conteudo.contains("linha horizontal acima"));
    }

    #[test]
    fn aceita_crlf_e_bom() {
        let d = ler("\u{feff}---\r\noculto: true\r\n---\r\ncorpo\r\n");
        assert!(Exibicao::de(&d.cabecalho).oculto);
        assert!(d.conteudo.contains("corpo"));
    }

    #[test]
    fn yaml_quebrado_nao_derruba() {
        let d = ler("---\ntitulo: [sem fechar\n---\ncorpo\n");
        assert_eq!(Exibicao::de(&d.cabecalho), Exibicao::default());
    }

    #[test]
    fn tipos_errados_sao_ignorados() {
        let d = ler("---\ntitulo: 42\nordem: primeiro\noculto: sim\n---\n");
        assert_eq!(Exibicao::de(&d.cabecalho), Exibicao::default());
    }
}
