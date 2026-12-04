//! Protocolo `midia:` — entrega áudio e vídeo do RPG aos pedaços, direto pro player.
//!
//! Uma música de 10 minutos ou um vídeo de fundo não passa inteiro pela memória: o player pede
//! um trecho (`Range`) e recebe no máximo `PEDACO` bytes por vez.
//! Endereço: `midia://localhost/<"RPG/caminho" codificado>` (no Windows, `http://midia.localhost/...`),
//! com as mesmas regras de caminho dos comandos e só pra extensões de áudio e vídeo.

use crate::commands::file::arquivo;
use crate::config;
use crate::error::{HubError, HubResult};
use percent_encoding::percent_decode_str;
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;
use tauri::http::{Request, Response, StatusCode, header};

const PEDACO: u64 = 1024 * 1024;

fn mime(caminho: &Path) -> Option<&'static str> {
    let ext = caminho.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "mp3" => "audio/mpeg",
        "ogg" | "oga" | "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "aac" => "audio/aac",
        "flac" => "audio/flac",
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        _ => return None,
    })
}

/// `bytes=10-` / `bytes=10-99` / `bytes=-50` → (início, fim), os dois inclusos.
/// Sem cabeçalho = do começo. `None` = pedido inválido pra esse tamanho.
fn trecho(range: Option<&str>, total: u64) -> Option<(u64, u64)> {
    let ultimo = total.checked_sub(1)?;
    let (inicio, fim) = match range {
        None => (0, ultimo),
        Some(r) => {
            let (a, b) = r.strip_prefix("bytes=")?.split(',').next()?.trim().split_once('-')?;
            if a.is_empty() {
                (total.saturating_sub(b.parse().ok()?), ultimo)
            } else {
                let fim = if b.is_empty() { ultimo } else { b.parse().ok()? };
                (a.parse().ok()?, fim.min(ultimo))
            }
        }
    };
    (inicio <= fim).then(|| (inicio, fim.min(inicio + PEDACO - 1)))
}

fn ler(raiz: &Path, url: &str, range: Option<&str>) -> HubResult<Response<Vec<u8>>> {
    let invalido = || HubError::CaminhoInvalido(url.to_string());
    let alvo = percent_decode_str(url.trim_start_matches('/'))
        .decode_utf8()
        .map_err(|_| invalido())?;
    let (rpg, caminho) = alvo.split_once('/').ok_or_else(invalido)?;
    let abs = arquivo(raiz, rpg, caminho)?;
    let tipo = mime(&abs).ok_or_else(invalido)?;

    let erro = |_| HubError::Leitura(caminho.to_string());
    let mut f = std::fs::File::open(&abs).map_err(erro)?;
    let total = f.metadata().map_err(erro)?.len();
    // o som passa pelo Web Audio (volume, transição), que exige CORS liberado
    let base = Response::builder()
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_TYPE, tipo);
    let falha = |_| HubError::Leitura(caminho.to_string());
    let Some((inicio, fim)) = trecho(range, total) else {
        return base
            .status(StatusCode::RANGE_NOT_SATISFIABLE)
            .header(header::CONTENT_RANGE, format!("bytes */{total}"))
            .body(vec![])
            .map_err(falha);
    };
    let mut bytes = Vec::with_capacity((fim - inicio + 1) as usize);
    f.seek(SeekFrom::Start(inicio)).map_err(erro)?;
    f.take(fim - inicio + 1).read_to_end(&mut bytes).map_err(erro)?;
    base.status(StatusCode::PARTIAL_CONTENT)
        .header(header::CONTENT_RANGE, format!("bytes {inicio}-{fim}/{total}"))
        .body(bytes)
        .map_err(falha)
}

pub fn negado() -> Response<Vec<u8>> {
    let mut r = Response::new(vec![]);
    *r.status_mut() = StatusCode::NOT_FOUND;
    r
}

pub fn responder(app: &tauri::AppHandle, pedido: &Request<Vec<u8>>) -> Response<Vec<u8>> {
    let range = pedido.headers().get(header::RANGE).and_then(|r| r.to_str().ok());
    config::root(app)
        .ok_or(HubError::SemPasta)
        .and_then(|raiz| ler(&raiz, pedido.uri().path(), range))
        .unwrap_or_else(|_| negado())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn calcula_o_trecho() {
        assert_eq!(trecho(None, 100), Some((0, 99)));
        assert_eq!(trecho(Some("bytes=10-"), 100), Some((10, 99)));
        assert_eq!(trecho(Some("bytes=10-19"), 100), Some((10, 19)));
        assert_eq!(trecho(Some("bytes=10-999"), 100), Some((10, 99)));
        assert_eq!(trecho(Some("bytes=-5"), 100), Some((95, 99)));
        assert_eq!(trecho(Some("bytes=0-"), 10 * PEDACO), Some((0, PEDACO - 1)));
        for ruim in ["bytes=100-", "bytes=20-10", "x", "bytes=a-b", "bytes=18446744073709551615-"] {
            assert_eq!(trecho(Some(ruim), 100), None, "{ruim}");
        }
        assert_eq!(trecho(None, 0), None);
    }

    #[test]
    fn entrega_so_midia_de_dentro_do_rpg() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("Heróis/sons")).unwrap();
        std::fs::write(d.path().join("Heróis/sons/a b.mp3"), b"0123456789").unwrap();
        std::fs::write(d.path().join("Heróis/segredo.md"), b"x").unwrap();
        let r = ler(d.path(), "/Her%C3%B3is%2Fsons%2Fa%20b.mp3", Some("bytes=2-4")).unwrap();
        assert_eq!(r.status(), 206);
        assert_eq!(r.body(), b"234");
        assert_eq!(r.headers()["content-range"], "bytes 2-4/10");
        for ruim in ["/Her%C3%B3is%2Fsegredo.md", "/Her%C3%B3is%2F..%2Fx.mp3", "/..%2Fx.mp3", "/x"] {
            assert!(ler(d.path(), ruim, None).is_err(), "{ruim}");
        }
    }
}
