//! Baixar áudio por link com o yt-dlp que o mestre já tem instalado (não vem com o HUB).
//!
//! Cuidados (é o único programa de fora que o HUB roda):
//! - o `yt-dlp.exe` é achado no `PATH` (caminho absoluto, só `.exe`, fora da pasta dos RPGs e do
//!   app) e guardado; nunca `Command::new("yt-dlp")`, que procuraria primeiro na pasta atual;
//! - sem shell; argumentos fixos, `--ignore-config` primeiro e a URL depois de `--`;
//! - baixa numa pasta temporária própria (`%TEMP%/hubrpg-baixar-*`), apagada ao fim;
//! - um download por vez, cancelável, com limite de tempo e de tamanho;
//! - o arquivo entra no RPG com `create_new` (nunca substitui). Se a cópia falhar no meio, o HUB
//!   apaga só esse arquivo que ele mesmo acabou de criar (exceção aprovada pelo mestre).

use crate::error::{HubError, HubResult};
use crate::{config, nomes, paths};
use std::ffi::{OsStr, OsString};
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};
use tauri::Manager;

/// Extensões de áudio que a mesa toca (iguais à lista `AUDIO` de `src/som/Mesa.jsx`).
pub const EXTENSOES: &[&str] = &["mp3", "ogg", "oga", "opus", "wav", "m4a", "aac", "flac", "webm"];
/// Só áudio, num formato que a mesa toca sem converter (sem ffmpeg).
const FORMATO: &str = "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio[ext=mp3]/bestaudio[ext=ogg]/bestaudio[ext=opus]/bestaudio[ext=wav]/bestaudio[ext=flac]/bestaudio[ext=aac]";
const LIMITE_TEMPO: Duration = Duration::from_secs(10 * 60);
const LIMITE_BYTES: u64 = 350 * 1024 * 1024;
const TICK: Duration = Duration::from_millis(250);
const PREFIXO: &str = "hubrpg-baixar-";
const MAX_URL: usize = 2000;
const MAX_CAMINHO: usize = 240;
const MAX_MENSAGEM: usize = 300;
const GUARDA_STDERR: usize = 2048;

/// Estado do recurso: onde está o yt-dlp e o download que está rodando (no máximo um).
#[derive(Default)]
pub struct Baixador {
    exe: Mutex<Option<PathBuf>>,
    atual: Mutex<Option<Ativo>>,
    /// Cancelar chegou antes de o download começar (o pedido ainda estava a caminho).
    cancelado_antes: Mutex<Option<Instant>>,
}

struct Ativo {
    cancelado: Arc<AtomicBool>,
}

fn erro(msg: impl Into<String>) -> HubError {
    HubError::Baixar(msg.into())
}

// ---------- achar o yt-dlp ----------

/// Procura `yt-dlp.exe` nas pastas de `path` (o valor da variável `PATH`), sem rodar nada.
/// Só pasta absoluta, só arquivo comum, e nada dentro das pastas `proibidas`.
pub fn achar_ytdlp(path: &OsStr, proibidas: &[PathBuf]) -> Option<PathBuf> {
    let proibidas: Vec<PathBuf> = proibidas.iter().filter_map(|p| p.canonicalize().ok()).collect();
    std::env::split_paths(path).find_map(|dir| {
        if dir.as_os_str().is_empty() || !dir.is_absolute() {
            return None;
        }
        let exe = dir.join("yt-dlp.exe");
        // segue atalho (o winget instala assim), mas tem que dar num arquivo comum
        if !std::fs::metadata(&exe).is_ok_and(|m| m.is_file()) {
            return None;
        }
        let real_dir = dir.canonicalize().ok()?;
        let real_exe = exe.canonicalize().ok()?;
        let dentro = |p: &Path| proibidas.iter().any(|b| p.starts_with(b));
        (!dentro(&real_dir) && !dentro(&real_exe)).then_some(exe)
    })
}

// ---------- validações ----------

/// Link aceito: `http://` ou `https://`, até 2000 caracteres, sem espaço nem controle.
pub fn validar_url(url: &str) -> HubResult<()> {
    let ruim = || erro("link inválido: use um endereço que começa com http:// ou https://");
    let minusculo = url.to_ascii_lowercase();
    let resto = minusculo
        .strip_prefix("https://")
        .or_else(|| minusculo.strip_prefix("http://"))
        .ok_or_else(ruim)?;
    if resto.is_empty()
        || url.chars().count() > MAX_URL
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(ruim());
    }
    Ok(())
}

/// Nome do arquivo (sem extensão) como o mestre digitou. Recusa o que o Windows não aceita;
/// tira uma extensão de áudio digitada (a extensão vem sempre do download).
pub fn validar_nome(nome: &str) -> HubResult<String> {
    let ruim = || HubError::CaminhoInvalido(nome.to_string());
    let base = match nome.rsplit_once('.') {
        Some((b, e)) if EXTENSOES.iter().any(|x| x.eq_ignore_ascii_case(e)) => b,
        _ => nome,
    };
    if base.is_empty()
        || base.starts_with('.')
        || base.ends_with(['.', ' '])
        || base.starts_with(' ')
        || base.chars().any(|c| nomes::PROIBIDOS.contains(&c) || c.is_control())
        || base.chars().count() > 100
    {
        return Err(ruim());
    }
    let raiz = base.split('.').next().unwrap_or("").trim_end().to_lowercase();
    if nomes::RESERVADOS.contains(&raiz.as_str()) {
        return Err(ruim());
    }
    Ok(base.to_string())
}

/// Pasta de destino dentro do RPG (`""` = a pasta do RPG), já conferida no disco.
pub fn pasta_destino(raiz: &Path, rpg: &str, pasta: &str) -> HubResult<PathBuf> {
    let pasta_rpg = paths::pasta_rpg(raiz, rpg)?;
    if pasta.is_empty() {
        return Ok(pasta_rpg);
    }
    let dir = paths::resolver(&pasta_rpg, pasta)?;
    if !dir.is_dir() {
        return Err(HubError::NaoEncontrado(pasta.to_string()));
    }
    // um atalho não pode levar pra dentro de `.hub` (nem de outra pasta oculta)
    let oculto = dir
        .strip_prefix(&pasta_rpg)
        .map(|r| r.components().any(|c| c.as_os_str().to_string_lossy().starts_with('.')))
        .unwrap_or(true);
    if oculto {
        return Err(HubError::CaminhoInvalido(pasta.to_string()));
    }
    Ok(dir)
}

fn caminho_longo(dir: &Path, arquivo: &str) -> bool {
    let texto = dir.join(arquivo).display().to_string();
    let texto = texto.strip_prefix(r"\\?\").unwrap_or(&texto);
    texto.chars().count() > MAX_CAMINHO
}

// ---------- o processo ----------

/// Argumentos do yt-dlp. `--ignore-config` primeiro; a URL é o último, logo depois de `--`.
pub fn montar_args(tmp: &Path, url: &str) -> Vec<OsString> {
    let mut a: Vec<OsString> = [
        "--ignore-config",
        "--no-plugin-dirs",
        "--no-cache-dir",
        "--no-mtime",
        "--no-write-info-json",
        "--no-write-thumbnail",
        "--no-write-subs",
        "--no-write-description",
        "--restrict-filenames",
        "--no-playlist",
        "--playlist-items",
        "1",
        "--match-filters",
        "!is_live",
        "-q",
        "--no-warnings",
        "--no-progress",
        "--max-filesize",
        "300M",
        "-f",
        FORMATO,
    ]
    .iter()
    .map(OsString::from)
    .collect();
    for tipo in ["home:", "temp:"] {
        let mut p = OsString::from(tipo);
        p.push(tmp.as_os_str());
        a.push("--paths".into());
        a.push(p);
    }
    a.extend(["-o".into(), "audio.%(ext)s".into(), "--".into(), url.into()]);
    a
}

/// Mata o processo e os filhos dele (o yt-dlp "onefile" sobe um filho).
fn matar(pid: u32) {
    let sistema = std::env::var_os("SystemRoot")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
    let mut cmd = Command::new(sistema.join("System32").join("taskkill.exe"));
    cmd.args(["/T", "/F", "/PID", &pid.to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    sem_janela(&mut cmd, false);
    let _ = cmd.status();
}

#[cfg(windows)]
fn sem_janela(cmd: &mut Command, baixa_prioridade: bool) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
    cmd.creation_flags(CREATE_NO_WINDOW | if baixa_prioridade { BELOW_NORMAL_PRIORITY_CLASS } else { 0 });
}
#[cfg(not(windows))]
fn sem_janela(_: &mut Command, _: bool) {}

fn tamanho(dir: &Path) -> u64 {
    std::fs::read_dir(dir)
        .map(|it| {
            it.flatten()
                .filter_map(|e| e.metadata().ok())
                .map(|m| if m.is_dir() { 0 } else { m.len() })
                .sum()
        })
        .unwrap_or(0)
}

#[derive(Debug, PartialEq)]
pub enum Fim {
    Terminou(Option<i32>),
    Cancelado,
    Tempo,
    Grande,
}

/// Espera o processo, olhando a cada 250 ms: cancelado, tempo e tamanho da pasta temporária.
/// Matou: espera ele sair de vez antes de voltar.
pub fn esperar(filho: &mut Child, cancelado: &AtomicBool, tmp: &Path, tempo: Duration, bytes: u64) -> Fim {
    let inicio = Instant::now();
    loop {
        match filho.try_wait() {
            Ok(Some(status)) => return terminou(status),
            Ok(None) => {}
            Err(_) => {
                matar(filho.id());
                let _ = filho.kill();
                return Fim::Terminou(None);
            }
        }
        let fim = if cancelado.load(Ordering::SeqCst) {
            Some(Fim::Cancelado)
        } else if inicio.elapsed() > tempo {
            Some(Fim::Tempo)
        } else if tamanho(tmp) > bytes {
            Some(Fim::Grande)
        } else {
            None
        };
        if let Some(fim) = fim {
            matar(filho.id());
            let _ = filho.kill();
            let _ = filho.wait();
            return fim;
        }
        std::thread::sleep(TICK);
    }
}

fn terminou(status: ExitStatus) -> Fim {
    Fim::Terminou(status.code())
}

/// Lê o stderr numa thread, guardando só o fim (não deixa o processo travar com o buffer cheio).
/// O fim chega por um canal: quem espera não fica preso se um neto herdar o pipe.
fn ler_stderr(mut r: impl Read + Send + 'static) -> std::sync::mpsc::Receiver<Vec<u8>> {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut guarda = Vec::new();
        let mut buf = [0u8; 4096];
        while let Ok(n) = r.read(&mut buf) {
            if n == 0 {
                break;
            }
            guarda.extend_from_slice(&buf[..n]);
            if guarda.len() > GUARDA_STDERR {
                guarda.drain(..guarda.len() - GUARDA_STDERR);
            }
        }
        let _ = tx.send(guarda);
    });
    rx
}

/// Mensagem pro mestre: a última linha não vazia do stderr, até 300 caracteres.
pub fn mensagem(stderr: &[u8]) -> String {
    let texto = String::from_utf8_lossy(stderr);
    if texto.contains("Requested format is not available") {
        return "esse link não tem áudio num formato que a mesa toca".into();
    }
    let linha = texto
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .next_back()
        .unwrap_or("");
    if linha.is_empty() {
        return "o yt-dlp não conseguiu baixar esse link".into();
    }
    let linha: String = linha.chars().filter(|c| !c.is_control()).collect();
    match linha.char_indices().nth(MAX_MENSAGEM) {
        Some((i, _)) => format!("{}…", &linha[..i]),
        None => linha,
    }
}

// ---------- pasta temporária ----------

/// Pode apagar? Só uma pasta `hubrpg-baixar-*` direto dentro de `tmp_raiz`.
pub fn pode_limpar(tmp_raiz: &Path, pasta: &Path) -> bool {
    pasta.parent() == Some(tmp_raiz)
        && pasta
            .file_name()
            .and_then(|n| n.to_str())
            .is_some_and(|n| n.starts_with(PREFIXO) && n.len() > PREFIXO.len())
}

/// Pasta temporária do download: apagada quando sai de cena (inclusive em pânico).
pub struct PastaTemp(PathBuf);

impl PastaTemp {
    pub fn criar(tmp_raiz: &Path) -> HubResult<Self> {
        use std::hash::{BuildHasher, Hasher};
        for _ in 0..8 {
            let mut h = std::collections::hash_map::RandomState::new().build_hasher();
            h.write_u128(SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_nanos());
            h.write_u32(std::process::id());
            let p = tmp_raiz.join(format!("{PREFIXO}{:016x}", h.finish()));
            match std::fs::create_dir(&p) {
                Ok(()) => return Ok(PastaTemp(p)),
                Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
                Err(_) => break,
            }
        }
        Err(HubError::Escrita("pasta temporária".into()))
    }
    pub fn caminho(&self) -> &Path {
        &self.0
    }
}

impl Drop for PastaTemp {
    fn drop(&mut self) {
        if let Some(raiz) = self.0.parent()
            && pode_limpar(raiz, &self.0)
        {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
}

/// Apaga pastas `hubrpg-baixar-*` com mais de 1 dia (sobra de um app que caiu).
pub fn limpar_velhas(tmp_raiz: &Path) {
    let Ok(it) = std::fs::read_dir(tmp_raiz) else { return };
    let dia = Duration::from_secs(24 * 60 * 60);
    for e in it.flatten() {
        let p = e.path();
        let Ok(m) = std::fs::symlink_metadata(&p) else { continue };
        let velha = m.modified().ok().and_then(|t| t.elapsed().ok()).is_some_and(|d| d > dia);
        if m.is_dir() && velha && pode_limpar(tmp_raiz, &p) {
            let _ = std::fs::remove_dir_all(&p);
        }
    }
}

// ---------- resultado ----------

/// O que o yt-dlp deixou na pasta: tem que ser um arquivo só, `audio.<ext>` da lista.
pub fn conferir_resultado(tmp: &Path) -> HubResult<(PathBuf, String)> {
    let nada = || erro("o yt-dlp não entregou um áudio que a mesa toca (pode ter passado de 300 MB)");
    let itens: Vec<_> = std::fs::read_dir(tmp).map_err(|_| nada())?.flatten().collect();
    let [item] = itens.as_slice() else { return Err(nada()) };
    let nome = item.file_name().to_string_lossy().into_owned();
    let ext = match nome.strip_prefix("audio.") {
        Some(e) if EXTENSOES.contains(&e.to_ascii_lowercase().as_str()) => e.to_ascii_lowercase(),
        _ => return Err(nada()),
    };
    let comum = std::fs::symlink_metadata(item.path()).is_ok_and(|m| m.is_file());
    if !comum {
        return Err(nada());
    }
    Ok((item.path(), ext))
}

/// Copia pro RPG sem nunca substituir. Se falhar no meio, apaga só o arquivo que acabou de criar.
pub fn copiar_sem_sobrescrever(origem: &Path, destino: &Path, rel: &str) -> HubResult<()> {
    let mut de = std::fs::File::open(origem).map_err(|_| HubError::Leitura(rel.to_string()))?;
    let mut para = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(destino)
        .map_err(|e| match e.kind() {
            ErrorKind::AlreadyExists => HubError::JaExiste(rel.to_string()),
            _ => HubError::Escrita(rel.to_string()),
        })?;
    let copiou = std::io::copy(&mut de, &mut para).and_then(|_| para.sync_all());
    if copiou.is_err() {
        drop(para);
        let _ = std::fs::remove_file(destino);
        return Err(HubError::Escrita(rel.to_string()));
    }
    Ok(())
}

// ---------- o download ----------

/// Reserva a vez (um download por vez). Libera ao sair de cena, em qualquer caminho.
struct Vez<'a>(&'a Baixador);

impl<'a> Vez<'a> {
    fn pegar(b: &'a Baixador, cancelado: Arc<AtomicBool>) -> HubResult<Self> {
        let mut atual = b.atual.lock().unwrap_or_else(|e| e.into_inner());
        if atual.is_some() {
            return Err(erro("já tem um download em andamento"));
        }
        // o mestre cancelou enquanto o pedido ainda vinha: não começa
        let antes = b.cancelado_antes.lock().unwrap_or_else(|e| e.into_inner()).take();
        if antes.is_some_and(|t| t.elapsed() < Duration::from_secs(5)) {
            return Err(erro("download cancelado"));
        }
        *atual = Some(Ativo { cancelado });
        Ok(Vez(b))
    }
}

impl Drop for Vez<'_> {
    fn drop(&mut self) {
        *self.0.atual.lock().unwrap_or_else(|e| e.into_inner()) = None;
    }
}

impl Baixador {
    /// Cancela o download que estiver rodando (sem download: não faz nada).
    pub fn cancelar(&self) {
        // só marca: quem espera o processo mata ele (e os filhos) no próximo tick, sem segurar o Mutex
        let atual = self.atual.lock().unwrap_or_else(|e| e.into_inner());
        match atual.as_ref() {
            Some(a) => a.cancelado.store(true, Ordering::SeqCst),
            None => *self.cancelado_antes.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now()),
        }
    }

    /// Ao fechar o app: cancela e espera (até `limite`) o download soltar a vez, que só solta
    /// depois de matar o processo e apagar a pasta temporária.
    pub fn cancelar_e_esperar(&self, limite: Duration) {
        let rodando = || self.atual.lock().unwrap_or_else(|e| e.into_inner()).is_some();
        if !rodando() {
            return;
        }
        self.cancelar();
        let inicio = Instant::now();
        while rodando() && inicio.elapsed() < limite {
            std::thread::sleep(Duration::from_millis(50));
        }
    }

    /// Baixa `url` e guarda como `<pasta>/<nome>.<ext>` no RPG. Devolve o caminho relativo.
    pub fn baixar(&self, exe: &Path, raiz: &Path, rpg: &str, url: &str, pasta: &str, nome: &str) -> HubResult<String> {
        validar_url(url)?;
        let dir = pasta_destino(raiz, rpg, pasta)?;
        let base = validar_nome(nome)?;
        if caminho_longo(&dir, &format!("{base}.webm")) {
            return Err(erro("nome ou pasta comprida demais"));
        }

        let cancelado = Arc::new(AtomicBool::new(false));
        let _vez = Vez::pegar(self, cancelado.clone())?; // solta a vez depois de apagar a pasta temporária (ordem de drop)
        let tmp = PastaTemp::criar(&std::env::temp_dir())?;

        let mut cmd = Command::new(exe);
        cmd.args(montar_args(tmp.caminho(), url))
            .current_dir(tmp.caminho())
            .env_remove("PYTHONPATH")
            .env_remove("PYTHONHOME")
            .env_remove("PYTHONSTARTUP")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        sem_janela(&mut cmd, true);
        let mut filho = cmd.spawn().map_err(|_| erro("não deu pra rodar o yt-dlp"))?;
        let stderr = filho.stderr.take().map(ler_stderr);
        let fim = esperar(&mut filho, &cancelado, tmp.caminho(), LIMITE_TEMPO, LIMITE_BYTES);
        drop(filho);
        let stderr = stderr.and_then(|rx| rx.recv_timeout(Duration::from_secs(2)).ok()).unwrap_or_default();

        match fim {
            Fim::Cancelado => return Err(erro("download cancelado")),
            Fim::Tempo => return Err(erro("o download passou de 10 minutos e foi parado")),
            Fim::Grande => return Err(erro("o arquivo passou de 300 MB e o download foi parado")),
            Fim::Terminou(Some(0)) => {}
            Fim::Terminou(_) => return Err(erro(mensagem(&stderr))),
        }
        let (origem, ext) = conferir_resultado(tmp.caminho())?;
        let arquivo = format!("{base}.{ext}");
        let rel = if pasta.is_empty() { arquivo.clone() } else { format!("{pasta}/{arquivo}") };
        if caminho_longo(&dir, &arquivo) {
            return Err(erro("nome ou pasta comprida demais"));
        }
        if cancelado.load(Ordering::SeqCst) {
            return Err(erro("download cancelado"));
        }
        copiar_sem_sobrescrever(&origem, &dir.join(&arquivo), &rel)?;
        Ok(rel)
    }
}

// ---------- comandos e eventos ----------

/// Tem yt-dlp no computador? Lê só o `PATH` (não roda nada). Chamado ao abrir a mesa.
/// `async`: não roda na thread da janela (ler o `%TEMP%` e o `PATH` pode demorar).
#[tauri::command(async)]
pub fn tem_ytdlp(app: tauri::AppHandle) -> bool {
    limpar_velhas(&std::env::temp_dir());
    let mut proibidas: Vec<PathBuf> = config::root(&app).into_iter().collect();
    if let Some(pasta_app) = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf)) {
        proibidas.push(pasta_app);
    }
    let achado = std::env::var_os("PATH").and_then(|p| achar_ytdlp(&p, &proibidas));
    let tem = achado.is_some();
    *app.state::<Baixador>().exe.lock().unwrap_or_else(|e| e.into_inner()) = achado;
    tem
}

#[tauri::command]
pub async fn baixar_audio(app: tauri::AppHandle, rpg: String, url: String, pasta: String, nome: String) -> HubResult<String> {
    let raiz = super::raiz(&app)?;
    let exe = app
        .state::<Baixador>()
        .exe
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .ok_or_else(|| erro("yt-dlp não encontrado"))?;
    tauri::async_runtime::spawn_blocking(move || app.state::<Baixador>().baixar(&exe, &raiz, &rpg, &url, &pasta, &nome))
        .await
        .map_err(|_| erro("o download parou no meio"))?
}

#[tauri::command(async)]
pub fn cancelar_download(app: tauri::AppHandle) {
    app.state::<Baixador>().cancelar();
}

/// Fechar a mesa cancela o download.
pub fn ao_fechar(janela: &tauri::Window, evento: &tauri::WindowEvent) {
    if janela.label() == "mesa" && matches!(evento, tauri::WindowEvent::Destroyed) {
        janela.state::<Baixador>().cancelar();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn url_aceita_e_recusa() {
        assert!(validar_url("https://exemplo.test/v?id=1&t=2").is_ok());
        assert!(validar_url("http://exemplo.test/a").is_ok());
        let gigante = format!("https://x.test/{}", "a".repeat(2000));
        for ruim in [
            "",
            "ftp://x.test/a",
            "file:///C:/Windows/win.ini",
            "--exec=calc",
            "-o x",
            "https://",
            "https://x.test/a b",
            "https://x.test/a\nb",
            "exemplo.test",
            gigante.as_str(),
        ] {
            assert!(validar_url(ruim).is_err(), "{ruim:?}");
        }
    }

    #[test]
    fn acha_so_o_exe_absoluto_e_permitido() {
        let d = tempfile::tempdir().unwrap();
        let bom = d.path().join("bom");
        let so_bat = d.path().join("bat");
        let pasta_com_nome = d.path().join("pasta");
        let rpgs = d.path().join("rpgs");
        let no_rpg = rpgs.join("R");
        for p in [&bom, &so_bat, &pasta_com_nome, &no_rpg] {
            fs::create_dir_all(p).unwrap();
        }
        fs::write(bom.join("yt-dlp.exe"), "x").unwrap();
        fs::write(so_bat.join("yt-dlp.bat"), "x").unwrap();
        fs::write(so_bat.join("yt-dlp.cmd"), "x").unwrap();
        fs::create_dir(pasta_com_nome.join("yt-dlp.exe")).unwrap();
        fs::write(no_rpg.join("yt-dlp.exe"), "x").unwrap();
        let proibidas = [rpgs.clone()];

        let path = |dirs: &[&Path]| std::env::join_paths(dirs).unwrap();
        assert_eq!(achar_ytdlp(&path(&[&bom]), &proibidas), Some(bom.join("yt-dlp.exe")));
        // .bat/.cmd, pasta com o nome, dentro dos RPGs: ignorados; acha o bom depois deles
        let todos = path(&[&so_bat, &pasta_com_nome, &no_rpg, &bom]);
        assert_eq!(achar_ytdlp(&todos, &proibidas), Some(bom.join("yt-dlp.exe")));
        assert_eq!(achar_ytdlp(&path(&[&so_bat, &pasta_com_nome, &no_rpg]), &proibidas), None);
        // entrada vazia, relativa e "."
        let rel = OsString::from(format!(";.;bom;{}", Path::new("rpgs").join("R").display()));
        assert_eq!(achar_ytdlp(&rel, &[]), None);
        assert_eq!(achar_ytdlp(OsStr::new(""), &[]), None);
    }

    #[test]
    fn argumentos_seguros() {
        let tmp = Path::new(r"C:\tmp\hubrpg-baixar-1");
        let a = montar_args(tmp, "https://x.test/a");
        let s: Vec<String> = a.iter().map(|x| x.to_string_lossy().into_owned()).collect();
        assert_eq!(s.first().unwrap(), "--ignore-config");
        assert_eq!(s.last().unwrap(), "https://x.test/a");
        assert_eq!(s[s.len() - 2], "--");
        assert_eq!(s.iter().filter(|x| *x == "--").count(), 1);
        for proibido in ["--exec", "--cookies-from-browser", "--update", "-U", "-x"] {
            assert!(!s.iter().any(|x| x.starts_with(proibido)), "{proibido}");
        }
        let o = s.iter().position(|x| x == "-o").unwrap();
        assert!(!Path::new(&s[o + 1]).is_absolute());
        assert!(s.contains(&"--no-playlist".into()));
        assert!(s.contains(&format!("home:{}", tmp.display())));
        // uma URL que parece opção continua sendo só a URL (e nem passa da validação)
        let b = montar_args(tmp, "--exec=calc");
        assert_eq!(b.last().unwrap(), "--exec=calc");
        assert_eq!(b[b.len() - 2], "--");
    }

    #[test]
    fn nomes_proibidos_e_aceitos() {
        for ruim in [
            "", " ", ".", "..", "...", "CON", "con", "nul.txt", "COM1", "a:b", "a/b", r"a\b", "x.", "x ", " x", "*",
            "a?b", "a|b", "a\"b", "a<b", ".oculto", "x..mp3", "\u{7}",
        ] {
            assert!(validar_nome(ruim).is_err(), "{ruim:?}");
        }
        assert_eq!(validar_nome("faixa.mp3").unwrap(), "faixa");
        assert_eq!(validar_nome("faixa.WEBM").unwrap(), "faixa");
        assert_eq!(validar_nome("faixa.txt").unwrap(), "faixa.txt");
        assert_eq!(validar_nome("Taverna do Anão").unwrap(), "Taverna do Anão");
    }

    #[test]
    fn caminho_comprido_recusado() {
        let dir = Path::new(r"C:\x");
        assert!(!caminho_longo(dir, "curto.mp3"));
        assert!(caminho_longo(dir, &format!("{}.mp3", "a".repeat(240))));
    }

    #[test]
    fn pasta_de_destino() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path().join("R");
        fs::create_dir_all(r.join("sons")).unwrap();
        fs::create_dir_all(r.join(".hub").join("som")).unwrap();
        assert!(pasta_destino(d.path(), "R", "").is_ok());
        assert!(pasta_destino(d.path(), "R", "sons").is_ok());
        for ruim in ["..", "../R", "sons/..", ".hub", ".hub/som", "C:/Windows", "/sons", r"sons\..\.."] {
            assert!(pasta_destino(d.path(), "R", ruim).is_err(), "{ruim:?}");
        }
        assert!(matches!(pasta_destino(d.path(), "R", "nao-tem"), Err(HubError::NaoEncontrado(_))));
    }

    #[test]
    fn nunca_sobrescreve() {
        let d = tempfile::tempdir().unwrap();
        let origem = d.path().join("audio.mp3");
        let destino = d.path().join("faixa.mp3");
        fs::write(&origem, "novo").unwrap();
        fs::write(&destino, "antigo").unwrap();
        assert!(matches!(
            copiar_sem_sobrescrever(&origem, &destino, "faixa.mp3"),
            Err(HubError::JaExiste(_))
        ));
        assert_eq!(fs::read_to_string(&destino).unwrap(), "antigo");
        let outro = d.path().join("outra.mp3");
        copiar_sem_sobrescrever(&origem, &outro, "outra.mp3").unwrap();
        assert_eq!(fs::read_to_string(&outro).unwrap(), "novo");
    }

    #[test]
    fn resultado_do_download() {
        let caso = |arquivos: &[&str]| {
            let d = tempfile::tempdir().unwrap();
            for a in arquivos {
                fs::write(d.path().join(a), "x").unwrap();
            }
            conferir_resultado(d.path()).map(|(_, ext)| ext)
        };
        assert_eq!(caso(&["audio.webm"]).unwrap(), "webm");
        assert_eq!(caso(&["audio.M4A"]).unwrap(), "m4a");
        assert!(caso(&["audio.mkv"]).is_err());
        assert!(caso(&[]).is_err());
        assert!(caso(&["audio.mp3", "audio.m4a"]).is_err());
        assert!(caso(&["audio.mp3.part"]).is_err());
        assert!(caso(&["outro.mp3"]).is_err());
    }

    #[test]
    fn so_limpa_a_pasta_dele() {
        let d = tempfile::tempdir().unwrap();
        let raiz = d.path();
        assert!(pode_limpar(raiz, &raiz.join("hubrpg-baixar-abc")));
        assert!(!pode_limpar(raiz, &raiz.join("hubrpg-baixar-")));
        assert!(!pode_limpar(raiz, &raiz.join("outra")));
        assert!(!pode_limpar(raiz, &raiz.join("x").join("hubrpg-baixar-abc")));
        assert!(!pode_limpar(&raiz.join("y"), &raiz.join("hubrpg-baixar-abc")));

        let p = {
            let t = PastaTemp::criar(raiz).unwrap();
            fs::write(t.caminho().join("audio.mp3"), "x").unwrap();
            t.caminho().to_path_buf()
        };
        assert!(!p.exists(), "a pasta temporária some ao sair de cena");

        // limpeza de velhas: as novas ficam
        let nova = raiz.join("hubrpg-baixar-nova");
        let alheia = raiz.join("alheia");
        fs::create_dir(&nova).unwrap();
        fs::create_dir(&alheia).unwrap();
        limpar_velhas(raiz);
        assert!(nova.exists() && alheia.exists());
    }

    #[test]
    fn mensagem_do_ytdlp() {
        let longa = format!("ERROR: {}\r\n\r\n", "é".repeat(500));
        let m = mensagem(longa.as_bytes());
        assert!(m.starts_with("ERROR: é"));
        assert_eq!(m.chars().count(), MAX_MENSAGEM + 1);
        assert_eq!(mensagem(b"linha 1\nERROR: sem internet\r\n"), "ERROR: sem internet");
        assert!(mensagem(b"ERROR: Requested format is not available").contains("formato"));
        assert!(!mensagem(b"").is_empty());
    }

    #[test]
    fn vez_e_liberada_em_todo_caminho() {
        let b = Baixador::default();
        {
            let _v = Vez::pegar(&b, Arc::default()).unwrap();
            assert!(Vez::pegar(&b, Arc::default()).is_err(), "um por vez");
        }
        // erro de validação não ocupa a vez
        let d = tempfile::tempdir().unwrap();
        assert!(b.baixar(Path::new("nao-roda.exe"), d.path(), "R", "ftp://x", "", "a").is_err());
        assert!(Vez::pegar(&b, Arc::default()).is_ok());
    }

    #[test]
    fn cancelar_antes_de_comecar_nao_deixa_comecar() {
        let b = Baixador::default();
        b.cancelar(); // pedido de cancelar chegou antes do download
        assert!(Vez::pegar(&b, Arc::default()).is_err());
        assert!(Vez::pegar(&b, Arc::default()).is_ok(), "vale uma vez só");
    }

    #[test]
    fn reservados_novos() {
        for ruim in ["CONIN$", "conout$", "com¹", "LPT³", "com².txt"] {
            assert!(validar_nome(ruim).is_err(), "{ruim:?}");
        }
    }

    #[cfg(windows)]
    fn demorado() -> Child {
        Command::new("cmd")
            .args(["/C", "ping", "-n", "30", "127.0.0.1"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .unwrap()
    }

    #[cfg(windows)]
    #[test]
    fn para_por_tempo_e_por_cancelamento() {
        let d = tempfile::tempdir().unwrap();
        let mut f = demorado();
        let fim = esperar(&mut f, &AtomicBool::new(false), d.path(), Duration::from_millis(300), u64::MAX);
        assert_eq!(fim, Fim::Tempo);
        assert!(f.try_wait().unwrap().is_some());

        let mut f = demorado();
        let inicio = Instant::now();
        assert_eq!(esperar(&mut f, &AtomicBool::new(true), d.path(), LIMITE_TEMPO, u64::MAX), Fim::Cancelado);
        assert!(inicio.elapsed() < Duration::from_secs(2));

        let mut f = demorado();
        fs::write(d.path().join("audio.mp3"), "12345").unwrap();
        assert_eq!(esperar(&mut f, &AtomicBool::new(false), d.path(), LIMITE_TEMPO, 4), Fim::Grande);
    }
}
