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
