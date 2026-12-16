use std::collections::HashMap;
use std::io::{ErrorKind, Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use base64::prelude::{Engine as _, BASE64_URL_SAFE_NO_PAD};
use rand::RngExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::error::{AppError, Result};

pub const GDRIVE_APP_DATA_SCOPE: &str = "https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.appdata";

/// Thông tin token OAuth nhận từ Google.
/// Tại sao: Triển khai Zeroize để xóa token truy cập khỏi RAM khi drop.
#[derive(Debug, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct OAuthTokenResponse {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_in: u64,
    pub token_type: String,
}

/// Dữ liệu lưu trữ thông tin phiên Google Drive trong SQLCipher database.
#[derive(Debug, Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
pub struct StoredGoogleAuth {
    pub refresh_token: String,
    pub client_id: String,
    pub client_secret: Option<String>,
    #[zeroize(skip)]
    pub connected_at: i64,
}

/// Tính toán S256 code_challenge từ code_verifier theo chuẩn RFC 7636 Section 4.2.
/// Tại sao: PKCE bắt buộc mã hóa SHA-256 không padding để chứng minh tính hợp lệ
/// của client mà không cần Client Secret.
pub fn derive_code_challenge(verifier: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let digest = hasher.finalize();
    BASE64_URL_SAFE_NO_PAD.encode(digest)
}

fn generate_random_token(len: usize) -> String {
    const CHARSET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    let mut rng = rand::rng();
    (0..len)
        .map(|_| {
            let idx = rng.random_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}

/// Tạo cặp PKCE (code_verifier, code_challenge) ngẫu nhiên.
/// Tại sao: Chuỗi ngẫu nhiên 64 ký tự nằm trong dải 43..128 ký tự unreserved theo RFC 7636.
pub fn generate_pkce_pair() -> (String, String) {
    let verifier = generate_random_token(64);
    let challenge = derive_code_challenge(&verifier);
    (verifier, challenge)
}

/// Tạo chuỗi `state` ngẫu nhiên chống tấn công CSRF cho luồng OAuth 2.0.
/// Tại sao: Xác minh callback nhận về đúng từ phiên ủy quyền do ứng dụng khởi tạo.
pub fn generate_oauth_state() -> String {
    generate_random_token(32)
}

/// Xây dựng URL mở trình duyệt để người dùng đăng nhập Google.
pub fn build_auth_url(client_id: &str, redirect_uri: &str, challenge: &str, state: &str) -> String {
    format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&state={}&access_type=offline&prompt=consent",
        client_id,
        redirect_uri,
        GDRIVE_APP_DATA_SCOPE,
        challenge,
        state
    )
}

/// Giải mã percent-encoding (`%XX`) theo UTF-8 cho tham số query OAuth callback.
/// Tại sao: Authorization code từ Google thường chứa `%2F`; không giải mã trước khi gửi form
/// sẽ khiến reqwest encode lặp thành `%252F` gây lỗi `invalid_grant`.
pub fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut i = 0;

    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(high), Some(low)) = (
                (bytes[i + 1] as char).to_digit(16),
                (bytes[i + 2] as char).to_digit(16),
            ) {
                decoded.push(((high << 4) | low) as u8);
                i += 3;
                continue;
            }
        }
        decoded.push(bytes[i]);
        i += 1;
    }

    String::from_utf8_lossy(&decoded).into_owned()
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b.iter()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn extract_request_path(request_line: &str) -> &str {
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default();
    let target = parts.next().unwrap_or_default();
    if method != "GET" {
        return "";
    }
    target.split('?').next().unwrap_or_default()
}

/// Phân tích dòng HTTP request từ trình duyệt callback, kiểm tra CSRF `state` và giải mã `code`.
pub fn parse_oauth_callback(request_line: &str, expected_state: &str) -> Result<String> {
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default();
    let target = parts.next().unwrap_or_default();
    if method != "GET" {
        return Err(AppError::OAuthError("Phương thức callback không hợp lệ".into()));
    }

    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    if path != "/oauth/callback" {
        return Err(AppError::OAuthError("Đường dẫn OAuth callback không hợp lệ".into()));
    }

    let mut code: Option<String> = None;
    let mut state: Option<String> = None;
    let mut error: Option<String> = None;

    for pair in query.split('&') {
        if let Some((key, val)) = pair.split_once('=') {
            match key {
                "code" if !val.is_empty() => code = Some(percent_decode(val)),
                "state" if !val.is_empty() => state = Some(percent_decode(val)),
                "error" if !val.is_empty() => error = Some(percent_decode(val)),
                _ => {}
            }
        }
    }

    match state {
        Some(ref received_state)
            if !expected_state.is_empty()
                && constant_time_eq(received_state.as_bytes(), expected_state.as_bytes()) => {}
        _ => {
            return Err(AppError::OAuthError(
                "Xác thực OAuth thất bại: CSRF state không khớp hoặc bị thiếu".into(),
            ));
        }
    }

    if let Some(err_part) = error {
        return Err(AppError::OAuthError(format!(
            "Google từ chối ủy quyền: {}",
            err_part
        )));
    }

    if let Some(decoded_code) = code {
        if !decoded_code.is_empty() {
            return Ok(decoded_code);
        }
    }

    Err(AppError::OAuthError("Không tìm thấy authorization code trong callback".into()))
}

fn read_http_request_line(stream: &mut TcpStream) -> std::io::Result<String> {
    let mut buffer = [0u8; 4096];
    let mut total = 0;

    while total < buffer.len() {
        match stream.read(&mut buffer[total..]) {
            Ok(0) => break,
            Ok(n) => {
                total += n;
                if buffer[..total].contains(&b'\n') {
                    break;
                }
            }
            Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut) => {
                if total == 0 {
                    return Ok(String::new());
                }
                break;
            }
            Err(e) => return Err(e),
        }
    }

    let request_str = String::from_utf8_lossy(&buffer[..total]);
    Ok(request_str.lines().next().unwrap_or_default().to_string())
}

fn write_http_response(stream: &mut TcpStream, status_line: &str, body_content: &str) {
    let response = format!(
        "{}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status_line,
        body_content.len(),
        body_content
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();
    let _ = stream.shutdown(Shutdown::Write);
}

/// Lắng nghe trên cổng loopback cục bộ để nhận redirect OAuth code từ trình duyệt.
/// Tại sao: Dùng vòng lặp `accept()` bỏ qua preconnect rỗng và `/favicon.ico` để không sập phiên
/// đăng nhập trước khi callback thật của Google tới, đồng thời tôn trọng timeout và `cancel_flag`.
pub fn listen_for_auth_code(
    listener: TcpListener,
    timeout_secs: u64,
    cancel_flag: Arc<AtomicBool>,
    expected_state: &str,
) -> Result<String> {
    listener.set_nonblocking(true)
        .map_err(|e| AppError::OAuthError(format!("Lỗi cấu hình socket: {}", e)))?;

    let start = Instant::now();
    let timeout = Duration::from_secs(timeout_secs);

    loop {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err(AppError::OAuthError("Người dùng đã hủy đăng nhập".into()));
        }
        if start.elapsed() > timeout {
            return Err(AppError::OAuthError("Quá thời gian chờ ủy quyền từ Google (timeout)".into()));
        }

        let mut stream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(ref e) if e.kind() == ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(50));
                continue;
            }
            Err(e) => return Err(AppError::OAuthError(format!("Lỗi chờ kết nối: {}", e))),
        };

        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(1)));

        let first_line = match read_http_request_line(&mut stream) {
            Ok(line) if !line.is_empty() => line,
            _ => continue,
        };

        if extract_request_path(&first_line) != "/oauth/callback" {
            write_http_response(&mut stream, "HTTP/1.1 404 Not Found", "");
            continue;
        }

        let code_result = parse_oauth_callback(&first_line, expected_state);
        let (status_line, body_content) = match &code_result {
            Ok(_) => (
                "HTTP/1.1 200 OK",
                "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Xác thực thành công</title><style>body{background:#0a0a0a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}.box{background:#111;padding:40px;border-radius:24px;border:1px solid #222;text-align:center;}h2{color:#4ade80;margin-top:0;}p{color:#888;}</style></head><body><div class='box'><h2>Đăng nhập thành công!</h2><p>Bạn có thể đóng tab này và quay lại Password Manager.</p></div><script>setTimeout(function(){window.close();}, 1500);</script></body></html>"
            ),
            Err(_) => (
                "HTTP/1.1 400 Bad Request",
                "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Lỗi xác thực</title><style>body{background:#0a0a0a;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}.box{background:#111;padding:40px;border-radius:24px;border:1px solid #222;text-align:center;}h2{color:#f87171;margin-top:0;}p{color:#888;}</style></head><body><div class='box'><h2>Xác thực thất bại</h2><p>Đã xảy ra lỗi khi nhận quyền từ Google. Vui lòng thử lại.</p></div></body></html>"
            ),
        };

        write_http_response(&mut stream, status_line, body_content);
        return code_result;
    }
}

/// Trao đổi authorization code và code_verifier lấy Access Token & Refresh Token từ Google.
pub async fn exchange_code_for_tokens(
    client_id: &str,
    client_secret: Option<&str>,
    code: &str,
    code_verifier: &str,
    redirect_uri: &str,
) -> Result<OAuthTokenResponse> {
    let client = reqwest::Client::new();
    let mut params = HashMap::new();
    params.insert("client_id", client_id);
    if let Some(secret) = client_secret {
        params.insert("client_secret", secret);
    }
    params.insert("code", code);
    params.insert("code_verifier", code_verifier);
    params.insert("redirect_uri", redirect_uri);
    params.insert("grant_type", "authorization_code");

    let response = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| AppError::NetworkError(format!("Không thể kết nối máy chủ Google: {}", e)))?;

    if !response.status().is_success() {
        let err_text = response.text().await.unwrap_or_default();
        return Err(AppError::OAuthError(format!("Lỗi cấp token từ Google: {}", err_text)));
    }

    let token_resp: OAuthTokenResponse = response
        .json()
        .await
        .map_err(|e| AppError::OAuthError(format!("Lỗi parse token response: {}", e)))?;

    Ok(token_resp)
}

/// Làm mới Access Token bằng Refresh Token khi Access Token hết hạn sau 1 giờ.
pub async fn refresh_access_token(
    client_id: &str,
    client_secret: Option<&str>,
    refresh_token: &str,
) -> Result<OAuthTokenResponse> {
    let client = reqwest::Client::new();
    let mut params = HashMap::new();
    params.insert("client_id", client_id);
    if let Some(secret) = client_secret {
        params.insert("client_secret", secret);
    }
    params.insert("refresh_token", refresh_token);
    params.insert("grant_type", "refresh_token");

    let response = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| AppError::NetworkError(format!("Lỗi kết nối khi làm mới token: {}", e)))?;

    if !response.status().is_success() {
        let err_text = response.text().await.unwrap_or_default();
        return Err(AppError::OAuthError(format!("Lỗi refresh token: {}", err_text)));
    }

    let token_resp: OAuthTokenResponse = response
        .json()
        .await
        .map_err(|e| AppError::OAuthError(format!("Lỗi parse refreshed token: {}", e)))?;

    Ok(token_resp)
}

