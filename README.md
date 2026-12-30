<div align="center">

<img src="src-tauri/icons/128x128.png" width="88" height="88" alt="Password Manager Icon" />

# Password Manager

**Trình quản lý mật khẩu offline, Zero-Knowledge — dữ liệu chỉ nằm trên máy bạn.**

[![Release](https://img.shields.io/github/v/release/omokiet/password-manager?label=release&color=10b981)](https://github.com/omokiet/password-manager/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/omokiet/password-manager/test.yml?branch=main&label=CI)](https://github.com/omokiet/password-manager/actions/workflows/test.yml)
[![Platform](https://img.shields.io/badge/release-Windows%20%7C%20Linux-blue)](#tải-về--cài-đặt)
[![Stack](https://img.shields.io/badge/Tauri%202-Rust%20%2B%20React-orange)](https://tauri.app)

[Tải bản mới nhất](https://github.com/omokiet/password-manager/releases/latest) · [Kiến trúc bảo mật](#kiến-trúc-bảo-mật) · [Phím tắt](#phím-tắt) · [Phát triển](#phát-triển)

</div>

---

## Vì sao chọn app này?

- **Không server trung gian, không tài khoản bắt buộc.** Mở Vault là dùng ngay, không cần mạng.
- **Zero-Knowledge thật sự.** Master Password không bao giờ ghi xuống đĩa hay gửi ra ngoài. Quên mật khẩu chủ nghĩa là mất dữ liệu.
- **Nhẹ & gọn.** Backend Rust + SQLCipher, frontend React/TypeScript, đóng gói bằng Tauri 2.
- **Tự động cập nhật có chữ ký.** Mỗi bản release đều ký Ed25519 trước khi phát hành.

---

## Tải về & Cài đặt

Tải bộ cài mới nhất tại **[GitHub Releases](https://github.com/omokiet/password-manager/releases/latest)**:

| Nền tảng | Trạng thái | Ghi chú |
| :-- | :-- | :-- |
| **Windows (x64)** | Phát hành tự động | Cài bằng `-setup.exe` hoặc `.msi` |
| **Linux (x64)** | Phát hành tự động | `.AppImage` (cần cho auto-update), `.deb`, `.rpm` |
| **macOS** | Build thủ công | Mã nguồn hỗ trợ đầy đủ; tạm tách khỏi CI release do queue runner |
| **Android** | Build thủ công | Giao diện mobile companion |

> **Cập nhật tự động:** Từ bản `v1.2.2` trở đi, app tự kiểm tra bản mới ở màn hình khóa và có nút kiểm tra trong **Cài đặt → Cập nhật ứng dụng**. Nếu bạn đang dùng `v1.2.1` hoặc cũ hơn, hãy cài tay `v1.2.2` một lần.

---

## Kiến trúc bảo mật

```mermaid
flowchart LR
  MP["Master Password"] --> A["Argon2id\n(64MB · iter 3 · p=4 + salt 16B)"]
  A --> K["Khóa trong RAM\n(Zeroizing)"]
  K --> DB["SQLCipher\nvault.db"]
  DB --> B["Backup .vaultbak\n(Local / Google Drive appDataFolder)"]
  DB --> QR["Chia sẻ QR\n(PIN 12 số · AES-256-GCM)"]
```

- **Key Derivation:** Argon2id (64MB RAM, 3 vòng, song song 4, salt 16 byte ngẫu nhiên).
- **Mã hóa lưu trữ:** Toàn bộ `vault.db` mã hóa ở tầng block bằng SQLCipher (`PRAGMA key`).
- **Dọn RAM (`zeroize`):** Khóa giải mã và mật khẩu plaintext được xóa về `0x00` khi drop hoặc khóa Vault.
- **Auto-lock & Privacy Overlay:** Khóa sau 5 phút không thao tác (hoặc 60 giây khi chạy nền) và che mờ nội dung khi chuyển ứng dụng.
- **Clipboard an toàn hơn:** Xóa ở phía Rust sau 30 giây kể cả khi đã khóa Vault hoặc cửa sổ mất focus; đóng app thì xóa ngay, không đụng nội dung bạn copy sau đó, và cảnh báo nếu OS chặn xóa.
- **CSP chặt & quyền tối thiểu:** Không cho WebView gọi HTTP ra ngoài; link ngoài chỉ mở qua `opener` với scheme mặc định (`http`, `https`, `mailto`, `tel`).

### Giới hạn đã biết

- **Lịch sử clipboard Windows (`Win+V`):** Nếu bật Clipboard History, mật khẩu đã copy vẫn còn trong lịch sử đó (chờ nâng Tauri lên 2.12+ để dùng `write_secret`, xem `PROBLEMS.md` #42).
- **QR chuyển thiết bị:** Bản mới tạo PIN **12 số** (giảm rủi ro dò ngoại tuyến trên ảnh QR). Bản mới vẫn nhận PIN 4 số từ thiết bị cũ, nhưng thiết bị nhận bản cũ không nhập được PIN 12 số.

---

## Tính năng chính

- **Quản lý mục đăng nhập:** Thêm, sửa, xóa, gắn sao yêu thích, tìm kiếm toàn văn không dấu tiếng Việt (bỏ qua mật khẩu và trường bí mật), tự gộp danh mục không phân biệt hoa/thường.
- **Bố cục thích ứng:** Desktop 3 cột (Nav rail / Danh sách / Chi tiết) và Mobile dùng chung state — thu nhỏ cửa sổ không mất nội dung đang sửa.
- **Command Palette & Phím tắt:** Tìm/nhảy nhanh với `Ctrl/Cmd+K`, tô màu chữ/số/ký tự đặc biệt, thanh đếm ngược xóa clipboard 30 giây.
- **Trường tùy chỉnh & Lịch sử:** Hỗ trợ `Văn bản`, `Mật khẩu`, `Nhiều dòng` (import file nhỏ tối đa 10KB); giữ 5 mật khẩu cũ gần nhất kèm nút copy.
- **Health Dashboard:** Điểm sức khỏe Vault, liệt kê mật khẩu yếu, nhóm dùng trùng lặp và mật khẩu quá 90 ngày tính từ lần **đổi mật khẩu** gần nhất.
- **Sao lưu & Chia sẻ:**
  - Export/Import `.vaultbak` cục bộ có kiểm tra toàn vẹn.
  - **Google Drive Cloud Backup:** OAuth 2.0 PKCE trực tiếp với Google, lưu JSON bọc dữ liệu SQLCipher mã hóa + salt hex vào `appDataFolder`, khôi phục nguyên tử có rollback.
  - **QR mã hóa offline:** Chuyển nhanh từng mục giữa Desktop và Mobile bằng PIN 12 số.

---

## Phím tắt

| Phím | Chức năng |
| :-- | :-- |
| `Ctrl/Cmd + K` | Mở / đóng Command Palette |
| `Ctrl/Cmd + N` | Thêm mật khẩu mới |
| `Ctrl/Cmd + C` | Sao chép mật khẩu (khi không bôi đen chữ) |
| `Ctrl/Cmd + Shift + C` | Sao chép tên đăng nhập |
| `Ctrl/Cmd + L` | Khóa Vault ngay |
| `↑` / `↓` | Di chuyển giữa các mục trong danh sách |

---

## Phát triển

### Yêu cầu
- Node.js 18+
- Rust 1.88+
- **Windows:** Strawberry Perl (để biên dịch OpenSSL / SQLCipher)

### Chạy Dev & Test
```bash
npm install
npm run tauri dev

# Test frontend (Vitest)
npm test

# Build frontend
npm run build

# Test backend (Rust)
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

### Đóng gói & Phát hành Auto-Update
```bash
npm run tauri build
```

1. Tăng `version` đồng bộ trong `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`.
2. Đảm bảo **Repository secrets** có: `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `TAURI_SIGNING_PRIVATE_KEY` (và `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` nếu khóa có mật khẩu).
3. Push tag `v<version>` lên GitHub — workflow `.github/workflows/release.yml` sẽ:
   - Kiểm tra secrets, xác nhận tag khớp `tauri.conf.json` và tạo draft release.
   - Build và ký Ed25519 trên `ubuntu-22.04` và `windows-latest` (`timeout-minutes: 45`).
   - Gom file `.sig`, sinh `latest.json` (không bị race ghi đè), upload `--clobber` rồi mới publish release.
