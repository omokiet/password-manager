use crate::commands::{get_connection, AppState};
use crate::crypto::derive_key;
use crate::db::open_vault;
use crate::error::{AppError, Result};
use crate::gdrive::{decode_backup, BackupPayloadEnvelope};
use rusqlite::Connection;
use std::fs;
use std::io::Write;
use std::path::Path;

fn io_error(e: std::io::Error) -> AppError {
    AppError::DatabaseError(format!("Không thể cập nhật dữ liệu Vault: {e}"))
}

pub(crate) fn write_synced(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut file = fs::File::create_new(path).map_err(io_error)?;
    if let Err(err) = file.write_all(bytes).and_then(|_| file.sync_all()) {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(io_error(err));
    }
    Ok(())
}

pub(crate) fn replace_synced(path: &Path, bytes: &[u8]) -> Result<()> {
    let tmp = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    write_synced(&tmp, bytes)?;
    if let Err(err) = fs::rename(&tmp, path) {
        let _ = fs::remove_file(&tmp);
        return Err(io_error(err));
    }
    Ok(())
}

pub(crate) fn open_recovering(path: &Path, password: &str) -> Result<Connection> {
    let salt = path.with_extension("salt");
    let pending = path.with_extension("salt.tmp");
    let open = |source: &Path| {
        let value = fs::read_to_string(source).map_err(io_error)?;
        let key = derive_key(password, &value)?;
        open_vault(path, &key)
    };
    // Only a successful SQLCipher open can decide which half of a swap survived.
    match open(&salt) {
        Ok(conn) => {
            let _ = fs::remove_file(pending);
            Ok(conn)
        }
        Err(err) if pending.is_file() => {
            let conn = open(&pending).map_err(|pending_err| if salt.is_file() { err } else { pending_err })?;
            fs::rename(pending, salt).map_err(io_error)?;
            Ok(conn)
        }
        Err(err) => Err(err),
    }
}

fn checkpoint(conn: &Connection) -> Result<()> {
    let busy: i64 = conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| r.get(0))
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;
    if busy != 0 {
        return Err(AppError::DatabaseError("Vault đang bận, vui lòng thử lại".into()));
    }
    Ok(())
}

pub(crate) fn snapshot(state: &AppState, path: &Path) -> Result<String> {
    let (db, salt) = {
        let guard = get_connection(state)?;
        checkpoint(guard.as_ref().unwrap())?;
        let db = fs::read(path).map_err(io_error)?;
        let salt = fs::read(path.with_extension("salt")).map_err(io_error)?;
        if db.is_empty() || salt.is_empty() {
            return Err(AppError::DatabaseError("Không đủ dữ liệu để sao lưu Vault".into()));
        }
        (db, salt)
    };
    serde_json::to_string(&BackupPayloadEnvelope {
        db: hex::encode(db),
        salt: hex::encode(salt),
    }).map_err(|e| AppError::DatabaseError(e.to_string()))
}

fn verify_staged(path: &Path, salt: &[u8], password: &str) -> Result<()> {
    let salt = std::str::from_utf8(salt)
        .map_err(|_| AppError::CryptoError("Salt không hợp lệ".into()))?;
    let key = derive_key(password, salt)?;
    let conn = open_vault(path, &key)?;
    let result: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| AppError::DatabaseError(e.to_string()))?;
    if result != "ok" {
        return Err(AppError::DatabaseError("Bản sao lưu bị hỏng".into()));
    }
    conn.prepare("SELECT id,title,username,password,url,notes,category,created_at,updated_at,is_favorite,password_history,custom_fields FROM entries")
        .map_err(|_| AppError::DatabaseError("Không đúng cấu trúc Vault".into()))?;
    checkpoint(&conn)?;
    drop(conn);
    fs::File::options().write(true).open(path).and_then(|f| f.sync_all()).map_err(io_error)
}

pub(crate) fn restore(state: &AppState, path: &Path, json: &str, password: &str, initial: bool) -> Result<()> {
    let mut guard = state.lock_db()?;
    let salt = path.with_extension("salt");
    let pending = path.with_extension("salt.tmp");
    if initial {
        if guard.is_some() || path.try_exists().map_err(io_error)? || salt.try_exists().map_err(io_error)? {
            return Err(AppError::VaultAlreadyExists);
        }
    } else if guard.is_none() {
        return Err(AppError::DatabaseError("Vault đang bị khóa".into()));
    }
    let (db_bytes, salt_bytes) = decode_backup(json)?;
    let staged = path.with_extension(format!("{}.tmp", uuid::Uuid::new_v4()));
    write_synced(&staged, &db_bytes)?;
    let result = (|| {
        verify_staged(&staged, &salt_bytes, password)?;
        if let Some(conn) = guard.as_ref() {
            checkpoint(conn)?;
        }
        // Never overwrite recovery files from an earlier failed swap.
        let saved = path.with_extension(format!("{}.db.bak", uuid::Uuid::new_v4()));
        if !initial {
            fs::copy(path, &saved).map_err(io_error)?;
            fs::File::options().write(true).open(&saved).and_then(|f| f.sync_all()).map_err(io_error)?;
        }
        if let Err(e) = replace_synced(&pending, &salt_bytes) {
            let _ = fs::remove_file(&saved);
            return Err(e);
        }
        // The old salt remains intact until commit. A crash between renames
        // leaves salt.tmp for open_recovering, just like an interrupted rekey.
        *guard = None;
        if let Err(err) = fs::rename(&staged, path) {
            let _ = fs::remove_file(&pending);
            return Err(AppError::VaultLockedAfterError(format!("Không thể thay Vault: {err}")));
        }
        if let Err(err) = fs::rename(&pending, &salt) {
            if !initial && fs::rename(&saved, path).is_ok() {
                let _ = fs::remove_file(&pending);
                return Err(AppError::VaultLockedAfterError("Đã khôi phục lại Vault cũ".into()));
            }
            return Err(AppError::VaultLockedAfterError(format!("Hãy mở lại bằng mật khẩu bản sao lưu để hoàn tất: {err}")));
        }
        let _ = fs::remove_file(saved);
        Ok(())
    })();
    let _ = fs::remove_file(staged);
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::AppState;
    use crate::crypto::generate_salt;
    use crate::db::create_vault;
    use std::path::PathBuf;

    fn fixture() -> (PathBuf, AppState) {
        let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&dir).unwrap();
        let path = dir.join("vault.db");
        let salt = generate_salt();
        fs::write(path.with_extension("salt"), &salt).unwrap();
        let key = derive_key("backup-pass", &salt).unwrap();
        create_vault(&path, &key).unwrap();
        let state = AppState::default();
        *state.db_conn.lock().unwrap() = Some(open_vault(&path, &key).unwrap());
        (path, state)
    }

    #[test]
    fn locked_vault_cannot_be_exported_or_replaced() {
        let (path, state) = fixture();
        let json = snapshot(&state, &path).unwrap();
        *state.db_conn.lock().unwrap() = None;
        assert!(snapshot(&state, &path).is_err());
        assert!(restore(&state, &path, &json, "backup-pass", false).is_err());
        assert!(restore(&state, &path, &json, "backup-pass", true).is_err());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn first_restore_can_retry_after_interruption_before_db_rename() {
        let (path, state) = fixture();
        let json = snapshot(&state, &path).unwrap();
        drop(state);
        let new_path = path.with_file_name("fresh.db");
        let state = AppState::default();
        fs::write(new_path.with_extension("salt.tmp"), "orphan").unwrap();
        restore(&state, &new_path, &json, "backup-pass", true).unwrap();
        assert!(state.db_conn.lock().unwrap().is_none());
        drop(open_recovering(&new_path, "backup-pass").unwrap());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn interrupted_salt_swap_only_promotes_a_matching_salt() {
        let (path, state) = fixture();
        drop(state);
        let salt = path.with_extension("salt");
        let pending = path.with_extension("salt.tmp");
        let original = fs::read(&salt).unwrap();
        fs::rename(&salt, &pending).unwrap();
        fs::write(&salt, generate_salt()).unwrap();
        assert!(open_recovering(&path, "wrong-pass").is_err());
        assert_eq!(fs::read(&pending).unwrap(), original);
        drop(open_recovering(&path, "backup-pass").unwrap());
        assert_eq!(fs::read(&salt).unwrap(), original);
        assert!(!pending.exists());
        fs::write(&pending, generate_salt()).unwrap();
        drop(open_recovering(&path, "backup-pass").unwrap());
        assert_eq!(fs::read(&salt).unwrap(), original);
        assert!(!pending.exists());
        fs::rename(&salt, &pending).unwrap();
        let err = open_recovering(&path, "wrong-pass").unwrap_err();
        assert!(err.to_string().contains("Sai mật khẩu"), "{err}");
        drop(open_recovering(&path, "backup-pass").unwrap());
        assert_eq!(fs::read(&salt).unwrap(), original);
        assert!(!pending.exists());
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }

    #[test]
    fn wal_snapshot_round_trips_and_bad_restore_preserves_live_connection() {
        let (path, state) = fixture();
        {
            let conn = state.db_conn.lock().unwrap();
            conn.as_ref().unwrap().execute_batch(
                "PRAGMA journal_mode=WAL; INSERT INTO entries
                 (id,title,username,password,url,notes,category,created_at,updated_at)
                 VALUES ('one','saved','','','','','',1,1);"
            ).unwrap();
        }
        let json = snapshot(&state, &path).unwrap();
        assert!(restore(&state, &path, &json, "wrong-pass", false).is_err());
        assert!(restore(&state, &path, r#"{"db":"","salt":""}"#, "backup-pass", false).is_err());
        state.db_conn.lock().unwrap().as_ref().unwrap()
            .execute("DELETE FROM entries", []).unwrap();
        restore(&state, &path, &json, "backup-pass", false).unwrap();
        assert!(state.db_conn.lock().unwrap().is_none());
        let conn = open_recovering(&path, "backup-pass").unwrap();
        assert_eq!(crate::db::get_all_entries(&conn).unwrap()[0].title, "saved");
        drop(conn);
        fs::remove_dir_all(path.parent().unwrap()).unwrap();
    }
}
