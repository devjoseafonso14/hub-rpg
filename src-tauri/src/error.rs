//! Erros que os comandos devolvem pro front. Viram texto (em português) ao cruzar pro JS.

use serde::{Serialize, Serializer};
use std::fmt;

#[derive(Debug, PartialEq, Eq)]
pub enum HubError {
    /// Nenhuma pasta de RPGs escolhida (e não é modo dev com `exemplo/`).
    SemPasta,
    /// Caminho mal formado ou proibido: `..`, absoluto, `C:`, `\`, oculto (`.hub`)...
    CaminhoInvalido(String),
    /// Caminho válido, mas não existe (ou é do tipo errado: pasta no lugar de arquivo).
    NaoEncontrado(String),
    /// Caminho que, depois de seguir atalhos/symlinks, sai da pasta permitida.
    ForaDaRaiz(String),
    /// Arquivo existe mas não deu pra ler (permissão, não é texto...).
    Leitura(String),
    /// Não deu pra gravar (config, layout...).
    Escrita(String),
    /// O HUB não sobrescreve arquivo do RPG: já existe um com esse nome.
    JaExiste(String),
    /// O arquivo mudou no disco (fora do HUB) desde que o editor abriu: não grava por cima.
    Conflito(String),
    /// Baixar por link (yt-dlp) não deu certo: a mensagem já vem pronta pro mestre.
    Baixar(String),
}

impl fmt::Display for HubError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            HubError::SemPasta => write!(f, "nenhuma pasta de RPGs escolhida"),
            HubError::CaminhoInvalido(c) => write!(f, "caminho inválido: {c}"),
            HubError::NaoEncontrado(c) => write!(f, "não encontrado: {c}"),
            HubError::ForaDaRaiz(c) => write!(f, "caminho fora da pasta permitida: {c}"),
            HubError::Leitura(c) => write!(f, "não foi possível ler: {c}"),
            HubError::Escrita(c) => write!(f, "não foi possível gravar: {c}"),
            HubError::JaExiste(c) => write!(f, "já existe: {c}"),
            HubError::Conflito(c) => write!(f, "conflito: {c} mudou fora do HUB"),
            HubError::Baixar(c) => write!(f, "{c}"),
        }
    }
}

impl std::error::Error for HubError {}

impl Serialize for HubError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}

pub type HubResult<T> = Result<T, HubError>;
