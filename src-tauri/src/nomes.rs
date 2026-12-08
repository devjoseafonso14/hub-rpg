//! Nomes de arquivo criados pelo HUB (layouts, arquivos novos):
//! mantém acento e espaço, tira só o que o Windows não aceita.

use crate::error::{HubError, HubResult};

/// Caracteres que o Windows não aceita em nome de arquivo.
pub const PROIBIDOS: &[char] = &['\\', '/', ':', '*', '?', '"', '<', '>', '|'];

/// Nomes reservados do Windows (sem extensão, sem diferenciar maiúscula).
pub const RESERVADOS: &[&str] = &[
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8",
    "com9", "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9", "conin$",
    "conout$", "com¹", "com²", "com³", "lpt¹", "lpt²", "lpt³",
];

/// Base de nome de arquivo (sem extensão) a partir do que foi digitado. Pode sair vazia.
pub fn limpar(nome: &str) -> String {
    let limpo: String = nome
        .chars()
        .filter(|c| !PROIBIDOS.contains(c) && !c.is_control())
        .collect();
    // ponto no começo esconderia o arquivo; ponto/espaço no fim o Windows descarta
    let limpo = limpo
        .trim()
        .trim_start_matches('.')
        .trim_end_matches(['.', ' '])
        .trim();
    let mut base: String = limpo.chars().take(100).collect();
    base = base.trim_end_matches(['.', ' ']).to_string();
    if !base.is_empty() && RESERVADOS.contains(&base.to_lowercase().as_str()) {
        base.push('_');
    }
    base
}

/// Como `limpar`, mas nunca vazio: usa `padrao` se não sobrar nada.
pub fn nome_de_arquivo(nome: &str, padrao: &str) -> String {
    match limpar(nome) {
        b if b.is_empty() => padrao.to_string(),
        b => b,
    }
}

/// Confere um nome de arquivo vindo do front: um nome só (sem pasta), não oculto,
/// com a extensão `ext` (sem diferenciar maiúscula).
pub fn validar_simples(arquivo: &str, ext: &str) -> HubResult<()> {
    let invalido = || HubError::CaminhoInvalido(arquivo.to_string());
    if arquivo.starts_with('.')
        || arquivo
            .chars()
            .any(|c| PROIBIDOS.contains(&c) || c.is_control())
    {
        return Err(invalido());
    }
    match arquivo.rsplit_once('.') {
        Some((base, e)) if !base.is_empty() && e.eq_ignore_ascii_case(ext) => Ok(()),
        _ => Err(invalido()),
    }
}

/// O nome, ou ele com ` (1)`, ` (2)`... se já existir.
pub fn livre(nome: &str, existe: impl Fn(&str) -> bool) -> String {
    (1u32..)
        .map(|n| format!("{nome} ({n})"))
        .find(|n| !existe(n))
        .filter(|_| existe(nome))
        .unwrap_or_else(|| nome.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mantem_acento_e_tira_proibidos() {
        assert_eq!(limpar("Sessão em Pedravale"), "Sessão em Pedravale");
        assert_eq!(limpar("  Combate: rodada 1?  "), "Combate rodada 1");
        assert_eq!(limpar("a/b\\c*d\"e<f>g|h"), "abcdefgh");
        assert_eq!(limpar("...oculto"), "oculto");
        assert_eq!(limpar("termina com ponto. . "), "termina com ponto");
        assert_eq!(limpar("???"), "");
        assert_eq!(limpar("CON"), "CON_");
        assert_eq!(limpar("nul"), "nul_");
        assert_eq!(limpar(&"x".repeat(300)).chars().count(), 100);
        assert_eq!(nome_de_arquivo("???", "Layout"), "Layout");
        assert_eq!(nome_de_arquivo("", "Layout"), "Layout");
    }

    #[test]
    fn valida_nome_simples() {
        assert!(validar_simples("Combate.json", "json").is_ok());
        assert!(validar_simples("Sessão 2.JSON", "json").is_ok());
        for ruim in ["../x.json", "a/b.json", "a\\b.json", "x.txt", ".x.json", "json", ".json", "C:x.json"] {
            assert!(validar_simples(ruim, "json").is_err(), "deveria recusar {ruim:?}");
        }
    }
}
