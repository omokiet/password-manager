# Offline Zero-Knowledge Password Manager

Ứng dụng quản lý mật khẩu cá nhân cục bộ, chạy hoàn toàn offline trên Desktop (Windows/macOS/Linux) và Mobile (Android Companion). 

Mật khẩu chủ không bao giờ lưu trên đĩa. Toàn bộ cơ sở dữ liệu được mã hóa bằng SQLCipher và thuật toán phái sinh khóa Argon2id.

---

## Kiến trúc Bảo mật

- **Zero-Knowledge**: Master Password không ghi xuống file hay gửi qua mạng. Mất mật khẩu chủ đồng nghĩa mất toàn bộ dữ liệu.
- **Key Derivation (Argon2id)**: Memory 64MB, Iterations 3, Parallelism 4, Salt 16-byte ngẫu nhiên chống Rainbow Table và tấn công GPU offline.
- **Database Encryption**: Toàn bộ file SQLite (`vault.db`) được mã hóa mức block thông qua SQLCipher (`PRAGMA key`).
- **Memory Zeroization**: Khóa giải mã và plaintext mật khẩu được bọc trong các struct thực thi `zeroize`. RAM được xóa sạch về `0x00` ngay khi drop hoặc khi vault bị khóa.
- **Auto-lock**: Tự động khóa vault và xóa key khỏi RAM sau 5 phút không tương tác, hoặc khi app chuyển sang chế độ nền (60s grace period).
- **Chống rò rỉ giao diện (Privacy Overlay)**: Tự động che mờ màn hình khi chuyển ứng dụng (chống chụp trộm màn hình trên App Switcher).
- **Clipboard Sanitization**: Tự động xóa nội dung sao chép sau 30 giây, kể cả khi đã khóa vault hoặc đang ở ứng dụng khác. Đóng app thì xóa ngay.

---

## Tính năng

- **Quản lý mật khẩu**: Thêm, sửa, xóa, tìm kiếm toàn văn không dấu (tên, tài khoản, URL, ghi chú, danh mục), gom danh mục không phân biệt hoa/thường và đánh dấu yêu thích.
- **Điều hướng nhanh**: Command Palette (`Ctrl+K`), phím tắt thao tác (`Ctrl+N`, `Ctrl+C`, `Ctrl+Shift+C`, `Ctrl+L`, `↑`/`↓`), thanh đếm ngược xóa clipboard 30 giây và tô màu ký tự mật khẩu.
- **Trường dữ liệu tùy biến**: Thêm trường văn bản, mật khẩu phụ, nhiều dòng hoặc import file nhỏ (tối đa 10KB).
- **Lịch sử mật khẩu**: Lưu trữ 5 mật khẩu cũ gần nhất cho mỗi mục kèm nút sao chép nhanh.
- **Kiểm tra độ mạnh (Health Dashboard)**: Phân tích mật khẩu yếu, dùng lặp lại theo nhóm, hoặc quá 90 ngày chưa đổi kèm bộ lọc theo nhóm.
- **Trao đổi & Sao lưu Dữ liệu**:
  - Export/Import file sao lưu mã hóa `.vaultbak` cục bộ.
  - Quét mã QR mã hóa trực tiếp giữa Desktop và Mobile (xác thực bằng PIN 12 chữ số, giải mã AES-256-GCM trên RAM).
  - **Sao lưu Đám mây Cá nhân (Google Drive Encrypted Backup)**:
    - Sao lưu 1-chạm vào thư mục ẩn an toàn của người dùng (`appDataFolder`).
    - Xác thực OAuth 2.0 PKCE trực tiếp với Google, không qua máy chủ trung gian.
    - Zero-Knowledge: Chỉ tải lên bản sao lưu đã mã hóa hoàn toàn.
    - Khôi phục nguyên tử (Atomic Restore Rollback) với cơ chế bảo vệ chống lỗi mạng.

---

## Cài đặt & Phát triển

### Yêu cầu
- Node.js 18+
- Rust 1.88+
- Windows: Strawberry Perl (để biên dịch OpenSSL / SQLCipher)

### Chạy chế độ Dev
```bash
npm install
npm run tauri dev
```

### Chạy Test
```bash
# Frontend tests (Vitest)
npm test

# Backend tests (Cargo)
cargo test --manifest-path src-tauri/Cargo.toml
```

### Đóng gói ứng dụng
```bash
npm run tauri build
```

### Phát hành & Tự động cập nhật (Desktop)
- Push tag `v<version>` khớp với `version` trong `src-tauri/tauri.conf.json` (và `package.json` / `src-tauri/Cargo.toml`) để chạy `.github/workflows/release.yml`.
- Cần cấu hình GitHub Actions secrets: `GDRIVE_CLIENT_ID`, `GDRIVE_CLIENT_SECRET`, `TAURI_SIGNING_PRIVATE_KEY` (và `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` nếu khóa có mật khẩu).
- Workflow tạo bản nháp, build/ký Windows và Linux, sinh `latest.json` sau khi tất cả nền tảng hoàn tất rồi mới publish release để tránh lỗi ghi đè `latest.json`.
- Bản cũ hơn bản đầu tiên có updater cần cài tay 1 lần; từ đó trở đi app tự kiểm tra khi mở và trong **Cài đặt → Cập nhật ứng dụng**.
