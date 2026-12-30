use std::fs;
use std::io::{Read, Write};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_fs::FsExt;
use crate::vault_files::{open_recovering, replace_synced, restore, snapshot, write_synced};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri_plugin_updater::UpdaterExt;
use zeroize::Zeroizing;

use crate::crypto::{derive_key, generate_salt};
use crate::db::{create_vault as db_create_vault, open_vault as db_open_vault};
use crate::error::{AppError, Result};
use crate::gdrive::{
    delete_stored_auth, download_file, format_utc_timestamp, list_appdata_backups,
    load_stored_auth, refresh_access_token_for_auth, save_stored_auth, upload_to_appdata,
    validate_file_id, CloudBackupItem, DEFAULT_CLIENT_ID, DEFAULT_CLIENT_SECRET,
};
use crate::oauth::{
    build_auth_url, exchange_code_for_tokens, generate_oauth_state, generate_pkce_pair,
    listen_for_auth_code, StoredGoogleAuth,
};

const VAULT_FILENAME: &str = "vault.db";

#[derive(Default)]
pub struct ClipboardSlot {
    pub generation: u64,
    pub pending: Option<(Instant, Zeroizing<String>)>,
}

impl ClipboardSlot {
    pub fn record(&mut self, clear_at: Instant, text: Zeroizing<String>) -> u64 {
        self.generation = self.generation.wrapping_add(1);
        self.pending = Some((clear_at, text));
        self.generation
    }

    pub fn take_if_due(&mut self, generation: u64, now: Instant) -> Option<Zeroizing<String>> {
        let (clear_at, _) = self.pending.as_ref()?;
        if self.generation != generation || now < *clear_at {
            return None;
        }
        self.pending.take().map(|(_, text)| text)
    }
}

pub struct AppState {
    pub db_conn: Mutex<Option<rusqlite::Connection>>,
    pub auth_canceller: Mutex<Option<Arc<AtomicBool>>>,
    pub copied_text: Mutex<ClipboardSlot>,
    exit_cleanup_started: AtomicBool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            db_conn: Mutex::new(None),
            auth_canceller: Mutex::new(None),
            copied_text: Mutex::new(ClipboardSlot::default()),
            exit_cleanup_started: AtomicBool::new(false),
        }
    }
}

impl AppState {
    pub(crate) fn lock_db(&self) -> Result<std::sync::MutexGuard<'_, Option<rusqlite::Connection>>> {
        self.db_conn.lock().map_err(|_| AppError::DatabaseError("Lỗi đồng bộ Vault".into()))
    }
}

fn resolve_vault_path(app: &AppHandle) -> Result<PathBuf> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|_| AppError::DatabaseError("Không thể lấy thư mục dữ liệu ứng dụng".into()))?;

    fs::create_dir_all(&data_dir)
        .map_err(|e| AppError::DatabaseError(format!("Không thể tạo thư mục dữ liệu: {}", e)))?;

    Ok(data_dir.join(VAULT_FILENAME))
}

#[tauri::command]
pub fn check_vault_exists(app: AppHandle) -> Result<bool> {
    let path = resolve_vault_path(&app)?;
    Ok(path.exists())
}

pub fn create_vault_at(password: &str, path: &Path, state: &AppState) -> Result<()> {
    if password.len() < 8 {
        return Err(AppError::CryptoError(
            "Mật khẩu phải từ 8 ký tự trở lên".into(),
        ));
    }

    let mut guard = state.lock_db()?;
    if path.try_exists().map_err(file_error)? || guard.is_some() {
        return Err(AppError::VaultAlreadyExists);
    }

    let salt = generate_salt();
    let key = derive_key(password, &salt)?;
    db_create_vault(path, key.as_ref())?;

    let conn = match db_open_vault(path, key.as_ref()) {
        Ok(conn) => conn,
        Err(err) => {
            let _ = fs::remove_file(path);
            return Err(err);
        }
    };

    let salt_path = path.with_extension("salt");
    if let Err(err) = replace_synced(&salt_path, salt.as_bytes()) {
        drop(conn);
        let _ = fs::remove_file(path);
        return Err(err);
    }

    *guard = Some(conn);
    Ok(())
}

#[tauri::command]
pub fn create_vault(password: &str, app: AppHandle, state: State<'_, AppState>) -> Result<()> {
    create_vault_at(password, &resolve_vault_path(&app)?, &state)
}

pub fn unlock_vault_at(password: &str, path: &Path, state: &AppState) -> Result<()> {
    let mut guard = state.lock_db()?;
    *guard = Some(open_recovering(path, password)?);
    Ok(())
}

#[tauri::command]
pub fn unlock_vault(password: &str, app: AppHandle, state: State<'_, AppState>) -> Result<()> {
    unlock_vault_at(password, &resolve_vault_path(&app)?, &state)
}

#[tauri::command]
pub fn lock_vault(state: State<'_, AppState>) -> Result<()> {
    *state.lock_db()? = None;
    Ok(())
}

pub fn change_master_password_at(
    old_password: &str,
    new_password: &str,
    path: &Path,
    state: &AppState,
) -> Result<()> {
    if new_password.len() < 8 {
        return Err(AppError::CryptoError(
            "Mật khẩu mới phải từ 8 ký tự trở lên".into(),
        ));
    }

    let salt_path = path.with_extension("salt");

    let mut conn_guard = get_connection(state)?;
    let old_salt = fs::read_to_string(&salt_path)
        .map_err(|_| AppError::DatabaseError("Không thể đọc file Salt cũ".into()))?;

    // 1. Verify old password
    let old_key = derive_key(old_password, &old_salt)?;
    let _ = db_open_vault(path, old_key.as_ref())
        .map_err(|_| AppError::CryptoError("Mật khẩu cũ không chính xác".into()))?;

    // 2. Generate new salt and key
    let new_salt = generate_salt();
    let new_key = derive_key(new_password, &new_salt)?;

    // 3. Write temp salt to avoid corrupting current state
    let temp_salt_path = salt_path.with_extension("salt.tmp");
    replace_synced(&temp_salt_path, new_salt.as_bytes())?;
    let conn = conn_guard.as_ref().unwrap();

    // 4. Rekey SQLCipher
    let hex_new_key = hex::encode(new_key.as_slice());
    if let Err(e) = conn.execute_batch(&format!("PRAGMA rekey = \"x'{}'\";", hex_new_key)) {
        let _ = fs::remove_file(&temp_salt_path);
        return Err(AppError::DatabaseError(format!(
            "Lỗi SQLCipher rekey: {}",
            e
        )));
    }

    // 5. Atomic rename to finalize
    if let Err(e) = fs::rename(&temp_salt_path, &salt_path) {
        // Preserve the synced salt for unlock; do not rekey a second time.
        *conn_guard = None;
        return Err(AppError::VaultLockedAfterError(format!(
            "Mở lại bằng mật khẩu mới để hoàn tất đổi mật khẩu: {e}"
        )));
    }

    Ok(())
}

#[tauri::command]
pub fn change_master_password(
    old_password: &str,
    new_password: &str,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<()> {
    change_master_password_at(old_password, new_password, &resolve_vault_path(&app)?, &state)
}

// ==========================================
// CRUD Commands cho Entries
// ==========================================

fn ensure_vault_unlocked(state: &AppState) -> Result<()> {
    drop(get_connection(state)?);
    Ok(())
}

pub(crate) fn get_connection(
    state: &AppState,
) -> Result<std::sync::MutexGuard<'_, Option<rusqlite::Connection>>> {
    let conn = state.lock_db()?;
    if conn.is_none() {
        return Err(AppError::DatabaseError("Vault đang bị khóa".into()));
    }
    Ok(conn)
}

#[tauri::command]
pub fn add_entry(
    entry: crate::models::PasswordEntry,
    state: State<'_, AppState>,
) -> Result<crate::models::PasswordEntry> {
    let conn_guard = get_connection(&state)?;
    crate::db::add_entry(conn_guard.as_ref().unwrap(), entry)
}

#[tauri::command]
pub fn update_entry(
    entry: crate::models::PasswordEntry,
    state: State<'_, AppState>,
) -> Result<crate::models::PasswordEntry> {
    let conn_guard = get_connection(&state)?;
    crate::db::update_entry(conn_guard.as_ref().unwrap(), entry)
}

#[tauri::command]
pub fn delete_entry(id: &str, state: State<'_, AppState>) -> Result<()> {
    let conn_guard = get_connection(&state)?;
    crate::db::delete_entry(conn_guard.as_ref().unwrap(), id)
}

#[tauri::command]
pub fn delete_all_entries(state: State<'_, AppState>) -> Result<()> {
    let conn_guard = get_connection(&state)?;
    let conn = conn_guard.as_ref().unwrap();
    conn.execute("DELETE FROM entries", [])
        .map_err(|e| AppError::DatabaseError(format!("Lỗi xóa toàn bộ mật khẩu: {}", e)))?;
    Ok(())
}

#[tauri::command]
pub fn get_all_entries(state: State<'_, AppState>) -> Result<Vec<crate::models::PasswordEntry>> {
    let conn_guard = get_connection(&state)?;
    crate::db::get_all_entries(conn_guard.as_ref().unwrap())
}

#[tauri::command]
pub async fn read_file_content(app: AppHandle, state: State<'_, AppState>) -> Result<Option<String>> {
    ensure_vault_unlocked(&state)?;
    let Some(selected) = app.dialog().file()
        .add_filter("Tệp văn bản", &["txt", "md", "csv", "pem", "json"])
        .blocking_pick_file() else { return Ok(None) };
    let _guard = get_connection(&state)?;
    if let Some(path) = selected.as_path() {
        let resolved = path.canonicalize().map_err(file_error)?;
        let private = resolve_vault_path(&app)?.parent().unwrap().canonicalize().map_err(file_error)?;
        if resolved.starts_with(private) || !resolved.is_file() {
            return Err(AppError::DatabaseError("Không thể nhập tệp này".into()));
        }
    }
    let mut options = tauri_plugin_fs::OpenOptions::new();
    options.read(true);
    let file = app.fs().open(selected, options).map_err(file_error)?;
    let mut bytes = Vec::new();
    file.take(10241).read_to_end(&mut bytes).map_err(file_error)?;
    if bytes.len() > 10240 {
        return Err(AppError::DatabaseError("Tệp quá lớn (vượt quá 10KB)".into()));
    }
    String::from_utf8(bytes).map(Some)
        .map_err(|_| AppError::DatabaseError("Tệp không phải văn bản UTF-8".into()))
}

fn file_error(err: std::io::Error) -> AppError {
    AppError::DatabaseError(format!("Lỗi truy cập tệp: {err}"))
}

#[tauri::command]
pub async fn export_backup(app: AppHandle, state: State<'_, AppState>) -> Result<Option<String>> {
    ensure_vault_unlocked(&state)?;
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default();
    let Some(target) = app.dialog().file().add_filter("Vault Backup", &["vaultbak"])
        .set_file_name(format!("backup_{}.vaultbak", format_utc_timestamp(now.as_secs())))
        .blocking_save_file() else { return Ok(None) };
    let json = snapshot(&state, &resolve_vault_path(&app)?)?;
    if let Some(path) = target.as_path() {
        if !path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("vaultbak")) {
            return Err(AppError::DatabaseError("Hãy chọn tệp .vaultbak".into()));
        }
        // Replace the selected directory entry, never truncate a linked file.
        let temp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
        write_synced(&temp, json.as_bytes())?;
        if let Err(e) = fs::rename(&temp, path) {
            let _ = fs::remove_file(temp);
            return Err(file_error(e));
        }
    } else {
        // Android document providers return content URIs instead of filesystem paths.
        let mut options = tauri_plugin_fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        let mut file = app.fs().open(target.clone(), options).map_err(file_error)?;
        file.write_all(json.as_bytes()).map_err(file_error)?;
        file.flush().map_err(file_error)?;
    }
    Ok(Some(target.to_string()))
}

fn confirm_replace(app: &AppHandle) -> Result<()> {
    if !app.dialog().message("Thay toàn bộ dữ liệu Vault hiện tại bằng bản sao lưu đã chọn?")
        .title("Xác nhận khôi phục")
        .buttons(MessageDialogButtons::OkCancelCustom("Thay thế".into(), "Hủy".into()))
        .blocking_show() {
        return Err(AppError::DatabaseError("Đã hủy khôi phục".into()));
    }
    Ok(())
}

#[tauri::command]
pub async fn import_backup(
    backup_json: String,
    password: String,
    initial: bool,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<()> {
    if !initial {
        ensure_vault_unlocked(&state)?;
        confirm_replace(&app)?;
    }
    restore(&state, &resolve_vault_path(&app)?, &backup_json, &password, initial)
}

// ==========================================
// Clipboard
// ==========================================

/// Copy vào clipboard rồi tự xóa sau `clear_after_ms`.
/// Tại sao ở Rust: WebView từ chối Clipboard API khi cửa sổ mất focus, đúng lúc người dùng dán sang app khác.
// shortcut: mật khẩu vẫn vào lịch sử Win+V, đổi sang write_secret khi nâng Tauri lên 2.12 (plugin 2.5).
#[tauri::command]
pub async fn copy_to_clipboard(
    text: String,
    clear_after_ms: u64,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<()> {
    let text = Zeroizing::new(text);
    let clear_after = Duration::from_millis(clear_after_ms);
    let clear_at = Instant::now()
        .checked_add(clear_after)
        .ok_or_else(|| AppError::ClipboardError("Thời gian xóa không hợp lệ".into()))?;
    // Giữ lock suốt lúc ghi clipboard + cập nhật generation để hai lần copy sát nhau không đảo thứ tự.
    let mut slot = state
        .copied_text
        .lock()
        .map_err(|_| AppError::ClipboardError("Lỗi đồng bộ trạng thái".into()))?;
    app.clipboard()
        .write_text(text.as_str())
        .map_err(|e| AppError::ClipboardError(e.to_string()))?;
    let generation = slot.record(clear_at, text);
    drop(slot);

    std::thread::spawn(move || {
        std::thread::sleep(clear_after);
        if let Ok(mut slot) = app.state::<AppState>().copied_text.lock() {
            if let Some(copied) = slot.take_if_due(generation, Instant::now()) {
                clear_if_unchanged(&app, &copied);
            }
        }
    });
    Ok(())
}

/// Chỉ xóa khi clipboard vẫn là nội dung app đã copy, tránh xóa nhầm thứ người dùng copy sau đó.
fn clear_if_unchanged(app: &AppHandle, copied: &str) {
    let cleared = app
        .clipboard()
        .read_text()
        .map(Zeroizing::new)
        .and_then(|current| {
            if current.as_str() == copied {
                app.clipboard().clear()
            } else {
                Ok(())
            }
        });
    if let Err(err) = cleared {
        let _ = app.emit("clipboard-clear-failed", err.to_string());
    }
}

/// Đóng app là timer mất theo, nên phải xóa clipboard trước. Trả về `true` nếu cần hoãn thoát.
/// Tại sao có timeout 2s + cờ atomic: đọc clipboard có thể treo trên Linux; cờ chặn ExitRequested lặp vô hạn.
pub fn clear_clipboard_before_exit(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let has_pending = match state.copied_text.try_lock() {
        Ok(slot) => slot.pending.is_some(),
        Err(_) => true,
    };
    if !has_pending || state.exit_cleanup_started.swap(true, Ordering::SeqCst) {
        return false;
    }
    let (tx, rx) = mpsc::channel();
    let app_for_clear = app.clone();
    std::thread::spawn(move || {
        if let Ok(mut slot) = app_for_clear.state::<AppState>().copied_text.lock() {
            if let Some((_, copied)) = slot.pending.take() {
                slot.generation = slot.generation.wrapping_add(1);
                clear_if_unchanged(&app_for_clear, &copied);
            }
        }
        let _ = tx.send(());
    });
    let app_for_exit = app.clone();
    std::thread::spawn(move || {
        let _ = rx.recv_timeout(Duration::from_secs(2));
        app_for_exit.exit(0);
    });
    true
}

// ==========================================
// Auto-Updater (Desktop only)
// ==========================================

#[derive(serde::Serialize)]
pub struct UpdateInfo {
    pub current_version: String,
    pub version: String,
    pub body: Option<String>,
}

#[tauri::command]
pub async fn check_for_update(app: AppHandle) -> Result<Option<UpdateInfo>> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let update = app
            .updater()
            .map_err(|e| AppError::UpdateError(e.to_string()))?
            .check()
            .await
            .map_err(|e| AppError::UpdateError(e.to_string()))?;
        return Ok(update.map(|u| UpdateInfo {
            current_version: u.current_version,
            version: u.version,
            body: u.body,
        }));
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = app;
        Ok(None)
    }
}

#[tauri::command]
pub async fn install_update(app: AppHandle, state: State<'_, AppState>) -> Result<bool> {
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let Some(update) = app
            .updater()
            .map_err(|e| AppError::UpdateError(e.to_string()))?
            .check()
            .await
            .map_err(|e| AppError::UpdateError(e.to_string()))?
        else {
            return Ok(false);
        };
        // Tải và xác thực chữ ký xong mới khóa Vault để lỗi mạng không làm mất phiên đang mở.
        let bytes = update
            .download(|_, _| {}, || {})
            .await
            .map_err(|e| AppError::UpdateError(e.to_string()))?;
        *state.lock_db()? = None;
        update
            .install(bytes)
            .map_err(|e| AppError::UpdateError(e.to_string()))?;
        app.restart();
    }
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let _ = (app, state);
        Ok(false)
    }
}

// ==========================================
// Google Drive Cloud Backup & Restore
// ==========================================

#[derive(serde::Serialize, serde::Deserialize)]
pub struct GDriveStatusResponse {
    pub is_connected: bool,
    pub connected_at: Option<i64>,
    pub client_id: Option<String>,
}

/// Khởi chạy luồng xác thực Google Drive OAuth 2.0 PKCE và mở trình duyệt hệ thống.
#[tauri::command]
pub async fn gdrive_start_auth(
    client_id: Option<String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<()> {
    ensure_vault_unlocked(&state)?;

    let cid = client_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_CLIENT_ID.to_string());

    if cid.is_empty() {
        return Err(AppError::OAuthError(
            "Chưa cấu hình Google Client ID. Vui lòng kiểm tra file .env hoặc cấu hình build.".into(),
        ));
    }

    let (verifier, challenge) = generate_pkce_pair();
    let expected_state = generate_oauth_state();

    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| AppError::OAuthError(format!("Không thể mở cổng loopback: {}", e)))?;
    let port = listener
        .local_addr()
        .map_err(|e| AppError::OAuthError(format!("Không lấy được port cục bộ: {}", e)))?
        .port();

    let redirect_uri = format!("http://127.0.0.1:{}/oauth/callback", port);
    let auth_url = build_auth_url(&cid, &redirect_uri, &challenge, &expected_state);

    let cancel_flag = Arc::new(AtomicBool::new(false));
    if let Some(prev_flag) = state
        .auth_canceller
        .lock()
        .map_err(|_| AppError::OAuthError("Lỗi đồng bộ trạng thái OAuth".into()))?
        .replace(cancel_flag.clone())
    {
        prev_flag.store(true, Ordering::Relaxed);
    }

    app.opener()
        .open_url(&auth_url, None::<&str>)
        .map_err(|e| AppError::OAuthError(format!("Không thể mở trình duyệt: {}", e)))?;

    let flag_clone = cancel_flag.clone();
    let state_clone = expected_state.clone();
    let code_res = tauri::async_runtime::spawn_blocking(move || {
        listen_for_auth_code(listener, 180, flag_clone, &state_clone)
    })
    .await
    .map_err(|e| AppError::OAuthError(format!("Lỗi luồng OAuth listener: {}", e)))?;

    {
        let mut canceller_guard = state
            .auth_canceller
            .lock()
            .map_err(|_| AppError::OAuthError("Lỗi đồng bộ trạng thái OAuth".into()))?;
        if canceller_guard
            .as_ref()
            .is_some_and(|current| Arc::ptr_eq(current, &cancel_flag))
        {
            *canceller_guard = None;
        }
    }

    let code = code_res?;

    let secret = if DEFAULT_CLIENT_SECRET.is_empty() {
        None
    } else {
        Some(DEFAULT_CLIENT_SECRET)
    };

    let tokens = exchange_code_for_tokens(
        &cid,
        secret,
        &code,
        &verifier,
        &redirect_uri,
    ).await?;

    let refresh_token = tokens.refresh_token.clone().ok_or_else(|| {
        AppError::OAuthError("Google không trả về Refresh Token. Vui lòng thử lại.".into())
    })?;

    let now_secs = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;

    let stored = StoredGoogleAuth {
        refresh_token,
        client_id: cid,
        client_secret: None,
        connected_at: now_secs,
    };

    let data_dir = app_data_dir(&app)?;
    let guard = get_connection(&state)?;
    save_stored_auth(guard.as_ref().unwrap(), &data_dir, &stored)?;

    Ok(())
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf> {
    app.path()
        .app_data_dir()
        .map_err(|_| AppError::DatabaseError("Không thể lấy thư mục dữ liệu ứng dụng".into()))
}

async fn get_fresh_token(app: &AppHandle, state: &AppState) -> Result<Zeroizing<String>> {
    let data_dir = app_data_dir(app)?;
    let auth = {
        let guard = get_connection(state)?;
        load_stored_auth(guard.as_ref().unwrap(), &data_dir)?
            .ok_or_else(|| AppError::OAuthError("Chưa kết nối tài khoản Google Drive".into()))?
    };

    match refresh_access_token_for_auth(&auth).await {
        Ok(token) => Ok(token),
        Err(err) if err.to_string().contains("invalid_grant") => {
            if let Ok(guard) = state.lock_db() {
                if let Some(conn) = guard.as_ref() {
                    let _ = delete_stored_auth(conn, &data_dir);
                }
            }
            Err(AppError::OAuthError(
                "Phiên đăng nhập Google đã hết hạn hoặc bị thu hồi. Vui lòng kết nối lại.".into(),
            ))
        }
        Err(err) => Err(err),
    }
}

/// Hủy luồng chờ ủy quyền OAuth nếu người dùng bấm Hủy.
#[tauri::command]
pub fn gdrive_cancel_auth(state: State<'_, AppState>) -> Result<()> {
    let mut guard = state
        .auth_canceller
        .lock()
        .map_err(|_| AppError::OAuthError("Lỗi đồng bộ trạng thái OAuth".into()))?;
    if let Some(flag) = guard.take() {
        flag.store(true, Ordering::Relaxed);
    }
    Ok(())
}

/// Lấy trạng thái kết nối Google Drive hiện tại của ứng dụng.
#[tauri::command]
pub fn gdrive_get_status(app: AppHandle, state: State<'_, AppState>) -> Result<GDriveStatusResponse> {
    let data_dir = app_data_dir(&app)?;
    let guard = get_connection(&state)?;

    match load_stored_auth(guard.as_ref().unwrap(), &data_dir)? {
        Some(auth) => Ok(GDriveStatusResponse {
            is_connected: true,
            connected_at: Some(auth.connected_at),
            client_id: Some(auth.client_id.clone()),
        }),
        None => Ok(GDriveStatusResponse {
            is_connected: false,
            connected_at: None,
            client_id: None,
        }),
    }
}

/// Ngắt kết nối và xóa refresh token khỏi thiết bị.
#[tauri::command]
pub fn gdrive_disconnect(app: AppHandle, state: State<'_, AppState>) -> Result<()> {
    let data_dir = app_data_dir(&app)?;
    let guard = get_connection(&state)?;

    delete_stored_auth(guard.as_ref().unwrap(), &data_dir)?;
    Ok(())
}

/// Tạo bản sao lưu đã mã hóa và tải lên không gian appDataFolder của người dùng trên Google Drive.
/// Tại sao: Chỉ tải dữ liệu đã mã hóa (Zero-Knowledge Invariant) và yêu cầu vault mở khóa
/// để xác nhận người dùng sở hữu quyền hợp pháp trước khi tạo backup.
#[tauri::command]
pub async fn gdrive_upload_backup(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<String> {
    let backup_json = snapshot(&state, &resolve_vault_path(&app)?)?;
    let access_token = get_fresh_token(&app, &state).await?;

    let now_secs = SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let filename = format!("vault_backup_{}.vaultbak", format_utc_timestamp(now_secs));

    let file_id = upload_to_appdata(&access_token, &filename, backup_json.as_bytes()).await?;

    Ok(file_id)
}

/// Lấy danh sách các bản sao lưu trong không gian appDataFolder.
#[tauri::command]
pub async fn gdrive_list_backups(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<CloudBackupItem>> {
    let access_token = get_fresh_token(&app, &state).await?;

    list_appdata_backups(&access_token).await
}

/// Tải bản sao lưu từ Google Drive và thực hiện thay thế nguyên tử với cơ sở dữ liệu hiện tại.
/// Tại sao: Kiểm tra tính toàn vẹn và JSON trước khi ghi đè để bảo vệ cơ sở dữ liệu
/// khỏi rủi ro đứt đoạn kết nối mạng.
#[tauri::command]
pub async fn gdrive_restore_backup(
    file_id: String,
    password: String,
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<()> {
    ensure_vault_unlocked(&state)?;
    validate_file_id(&file_id)?;
    confirm_replace(&app)?;

    let access_token = get_fresh_token(&app, &state).await?;

    let content = download_file(&access_token, &file_id).await?;

    restore(&state, &resolve_vault_path(&app)?, &content, &password, false)
}
