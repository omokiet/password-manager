use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use tauri_app_lib::oauth::{
    build_auth_url, derive_code_challenge, generate_oauth_state, generate_pkce_pair,
    listen_for_auth_code, parse_oauth_callback, percent_decode,
};

#[test]
fn test_rfc7636_test_vector_challenge() {
    let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    let expected_challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    let challenge = derive_code_challenge(verifier);
    assert_eq!(challenge, expected_challenge);
}

#[test]
fn test_generate_pkce_pair() {
    let (verifier, challenge) = generate_pkce_pair();

    assert!(verifier.len() >= 43 && verifier.len() <= 128);
    assert!(verifier.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.' || c == '_' || c == '~'));

    let expected_challenge = derive_code_challenge(&verifier);
    assert_eq!(challenge, expected_challenge);
}

#[test]
fn test_build_auth_url_includes_state() {
    let client_id = "test-client-id.apps.googleusercontent.com";
    let redirect_uri = "http://127.0.0.1:8080/oauth/callback";
    let challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    let state = generate_oauth_state();

    assert_eq!(state.len(), 32);
    let url = build_auth_url(client_id, redirect_uri, challenge, &state);

    assert!(url.starts_with("https://accounts.google.com/o/oauth2/v2/auth"));
    assert!(url.contains("client_id=test-client-id.apps.googleusercontent.com"));
    assert!(url.contains("code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"));
    assert!(url.contains("code_challenge_method=S256"));
    assert!(url.contains(&format!("state={}", state)));
    assert!(url.contains("scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.appdata"));
    assert!(url.contains("response_type=code"));
    assert!(url.contains("access_type=offline"));
}

#[test]
fn test_percent_decode_and_callback_parsing() {
    assert_eq!(percent_decode("4%2F0AY0e-g%2Btest"), "4/0AY0e-g+test");

    let request_line = "GET /oauth/callback?code=4%2F0AY0e-g_encoded&state=xyz123 HTTP/1.1";
    let code = parse_oauth_callback(request_line, "xyz123").unwrap();
    assert_eq!(code, "4/0AY0e-g_encoded");
}

#[test]
fn test_parse_oauth_callback_rejects_bad_state_and_error() {
    let wrong_state = "GET /oauth/callback?code=abc&state=tampered HTTP/1.1";
    let state_err = parse_oauth_callback(wrong_state, "expected").unwrap_err();
    assert!(state_err.to_string().contains("state"));

    let missing_state = "GET /oauth/callback?code=abc HTTP/1.1";
    assert!(parse_oauth_callback(missing_state, "expected").is_err());

    let denied = "GET /oauth/callback?error=access_denied&state=expected HTTP/1.1";
    let err = parse_oauth_callback(denied, "expected").unwrap_err();
    assert!(err.to_string().contains("access_denied"));

    let fake_param_name = "GET /oauth/callback?xcode=abc&state=expected HTTP/1.1";
    assert!(parse_oauth_callback(fake_param_name, "expected").is_err());
}

#[test]
fn test_listen_for_auth_code_cancel() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let cancel_flag = Arc::new(AtomicBool::new(true));
    let result = listen_for_auth_code(listener, 5, cancel_flag, "state123");
    assert!(result.is_err());
    assert!(result.unwrap_err().to_string().contains("hủy"));
}

#[test]
fn test_listen_for_auth_code_ignores_preconnect_and_favicon() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let cancel_flag = Arc::new(AtomicBool::new(false));
    let expected_state = "csrf_state_token_999";

    let client_handle = std::thread::spawn(move || {
        // 1. Speculative preconnect closing immediately with 0 bytes
        let preconnect = TcpStream::connect(addr).unwrap();
        drop(preconnect);

        // 2. Browser favicon request
        let mut fav_stream = TcpStream::connect(addr).unwrap();
        fav_stream.write_all(b"GET /favicon.ico HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
        let mut fav_resp = String::new();
        fav_stream.read_to_string(&mut fav_resp).unwrap();
        assert!(fav_resp.starts_with("HTTP/1.1 404 Not Found"));

        // 3. Real OAuth callback with percent-encoded code and valid state
        let mut cb_stream = TcpStream::connect(addr).unwrap();
        let req = format!(
            "GET /oauth/callback?code=4%2Freal_auth_code&state={} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
            expected_state
        );
        cb_stream.write_all(req.as_bytes()).unwrap();
        let mut cb_resp = String::new();
        cb_stream.read_to_string(&mut cb_resp).unwrap();
        assert!(cb_resp.starts_with("HTTP/1.1 200 OK"));
    });

    let code = listen_for_auth_code(listener, 5, cancel_flag, expected_state).unwrap();
    assert_eq!(code, "4/real_auth_code");
    client_handle.join().unwrap();
}

#[test]
fn test_listen_for_auth_code_rejects_csrf_mismatch() {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let cancel_flag = Arc::new(AtomicBool::new(false));

    let client_handle = std::thread::spawn(move || {
        let mut cb_stream = TcpStream::connect(addr).unwrap();
        cb_stream
            .write_all(b"GET /oauth/callback?code=evil_code&state=wrong_state HTTP/1.1\r\n\r\n")
            .unwrap();
        let mut resp = String::new();
        cb_stream.read_to_string(&mut resp).unwrap();
        assert!(resp.starts_with("HTTP/1.1 400 Bad Request"));
    });

    let result = listen_for_auth_code(listener, 5, cancel_flag, "valid_state");
    assert!(result.is_err());
    client_handle.join().unwrap();
}

