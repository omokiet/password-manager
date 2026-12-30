use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Lỗi mã hóa/giải mã: {0}")]
    CryptoError(String),

    #[error("Lỗi cơ sở dữ liệu: {0}")]
    DatabaseError(String),

    #[error("Lỗi xác thực OAuth: {0}")]
    OAuthError(String),

    #[error("Lỗi mạng/API: {0}")]
    NetworkError(String),

    #[error("Lỗi clipboard: {0}")]
    ClipboardError(String),

    #[error("Lỗi cập nhật: {0}")]
    UpdateError(String),

    #[error("Vault đã khóa. {0}")]
    VaultLockedAfterError(String),

    #[error("Vault đã tồn tại")]
    VaultAlreadyExists,
}

// Serialize cho AppError để truyền qua Tauri IPC (trả về message an toàn cho frontend)
impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        // Trả về chuỗi mô tả lỗi, frontend chỉ nhận được string message, không rò rỉ stack trace
        serializer.serialize_str(self.to_string().as_ref())
    }
}

pub type Result<T> = std::result::Result<T, AppError>;
