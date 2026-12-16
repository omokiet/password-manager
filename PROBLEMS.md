# PROBLEMS & CHECKLIST LỖI — Password Manager

> File này được quản lý song song cùng [docs/PROBLEMS.md](file:///d:/repositary/password-manager/docs/PROBLEMS.md) theo mô hình Spec-Driven Development.

Bảng theo dõi các vấn đề kỹ thuật, lỗ hổng bảo mật, lỗi logic, nợ kiểm thử và code thừa của dự án, đã đánh giá mức độ nghiêm trọng và sắp xếp theo thứ tự ưu tiên xử lý từ cao đến thấp (cập nhật từ Ponytail Audit 2026-11-12).

---

## Lộ Trình Ưu Tiên Xử Lý (Triage Order)

| Thứ tự | Nhóm / Đợt | Hạng mục | Mức độ | Lý do xử lý trước |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **~~Đợt 1 — Khẩn cấp (Blocker / Vỡ tính năng)~~** | ~~`#22`, `#21`, `#18`, `#19`~~ | **P0 — ĐÃ XỬ LÝ** | Đã xử lý trên nhánh `fix/wave-1-critical-bugs` (test pass). |
| **2** | **Đợt 2 — Bảo mật IPC & Toàn vẹn Vault** *(Ưu tiên tiếp theo)* | `#13`, `#20`, `#12` | **P0** | Chống đọc/dump file khi chưa mở khóa & tắt CSP (`#13`), chống race condition hỏng snapshot DB khi backup (`#20`), và chống kẹt vault vĩnh viễn khi crash rekey/restore lỗi (`#12`). |
| **3** | **Đợt 3 — Bảo mật nâng cao & Logic Core** | `#24`, `#23`, `#25` | **P1** | Bảo vệ refresh token khỏi plaintext trên đĩa (`#24`), thay `Math.random()` tạo PIN QR bằng CSPRNG (`#23`), sửa đụng độ `Object.prototype` trong Health Audit (`#25`). |
| **4** | **Đợt 4 — Độ ổn định, Test & Tinh gọn (Lean)** | `#26`, `#27`, `#28`, `#32`, `#30`, `#31`, `#29` | **P2 / P3** | Sửa mất dòng `Multiline` (`#26`), bỏ nuốt lỗi DB (`#27`), dọn timer clipboard/toast (`#28`), tránh ghi salt sớm & panic mutex (`#32`), gỡ 5 dependency + code trùng (`#30`, `#31`) trước khi khóa chặt bằng bộ test thật (`#29`). |

---

## Danh Sách Vấn Đề Đang Mở (Chưa Xử Lý — Xếp Theo Thứ Tự Xử Lý)

### Mức độ P0: Khẩn Cấp (Vỡ Tính Năng, Mất Dữ Liệu, Bảo Mật Nghiêm Trọng)

- [ ] **13. Lệnh IPC đọc file / backup chạy cả khi Vault bị khóa và `tauri.conf.json` đang tắt CSP**
  - **Vị trí:** `src-tauri/src/commands.rs:L248-362`, `src-tauri/tauri.conf.json:L20-22`
  - **Trạng thái:** CHƯA XỬ LÝ (P0 — Bảo mật IPC / WebView). *(Cập nhật từ backlog #13 cũ)*
  - **Vấn đề:** `read_file_content` (`L248-257`), `export_backup` (`L268-294`), và `import_backup` (`L296-362`) không kiểm tra `ensure_vault_unlocked` hay giới hạn đường dẫn, trong khi `tauri.conf.json` để `"csp": null`. Bất kỳ script nào chạy trong WebView đều có thể đọc file `<=10KB` bất kỳ, dump `vault.db` + `vault.salt`, hoặc ghi đè vault ngay cả khi đang khóa.
  - **Giải pháp:** Gọi `ensure_vault_unlocked(&state)?` trong `export_backup` và `read_file_content`, kiểm tra path hợp lệ (hoặc đọc qua scope dialog), yêu cầu xác nhận an toàn khi restore, và bật `csp` chặt trong `tauri.conf.json`.

- [ ] **20. Đọc `vault.db` để sao lưu không khóa `db_conn`, gây race condition hỏng snapshot khi đang ghi**
  - **Vị trí:** `src-tauri/src/commands.rs:L191-197, L268-278, L509-525`
  - **Trạng thái:** CHƯA XỬ LÝ (P0 — Nguy cơ hỏng file sao lưu).
  - **Vấn đề:** `gdrive_upload_backup` gọi `ensure_vault_unlocked` (lấy rồi nhả lock `db_conn` ngay lập tức), còn `export_backup` thậm chí không chạm `db_conn` trước khi gọi `fs::read(&path)`. Nếu lệnh ghi (`add_entry`/`update_entry`) chạy song song ở luồng khác, file `.vaultbak` có thể đọc phải trang SQLite ghi dở.
  - **Giải pháp:** Giữ khóa `state.db_conn` hoặc xuất snapshot nhất quán bằng SQLite `VACUUM INTO` / Online Backup API trước khi đóng gói backup.

- [ ] **12. Crash giữa `PRAGMA rekey` và rename salt làm hỏng vĩnh viễn khóa Vault; `import_backup` thiếu kiểm tra file rỗng / `file_id`**
  - **Vị trí:** `src-tauri/src/commands.rs:L96-117, L155-183, L296-362`, `src-tauri/src/gdrive.rs:L125-135, L273-278`
  - **Trạng thái:** CHƯA XỬ LÝ (P0 — Mất dữ liệu vĩnh viễn). *(Mở rộng từ backlog #12 cũ)*
  - **Vấn đề:**
    1. Sau `PRAGMA rekey` (`L164`), DB đã dùng khóa mới nhưng nếu mất điện trước `fs::rename(&temp_salt_path, &salt_path)` (`L173`), đĩa chỉ dùng lại `vault.salt` cũ vì `unlock_vault` (`L106-111`) không kiểm tra `vault.salt.tmp`.
    2. `import_backup` và `validate_cloud_backup_payload` chấp nhận payload hex rỗng (`{"db":"","salt":""}`), `import_backup` ngắt `*state.db_conn = None` (`L314`) trước khi thử mở kiểm tra file DB, xóa nhầm `.db.bak` (`L341`) nếu rename `tmp_db` lỗi, và `download_file` (`gdrive.rs:L276`) ghép trực tiếp `file_id` chưa kiểm tra vào URL.
  - **Giải pháp:** Lưu metadata khôi phục rekey (hoặc để `unlock_vault` thử `vault.salt.tmp` và hoàn tất rename nếu cần); kiểm tra `db_bytes`/`salt_bytes` khác rỗng và mở thử SQLCipher (nếu có key) hoặc header hợp lệ trước khi ghi đè `.bak`; validate `file_id` chỉ gồm `[A-Za-z0-9_-]+`.

---

### Mức độ P1: Bảo Mật Nâng Cao & Lỗi Logic Core

- [ ] **24. Refresh token và Client Secret Google Drive lưu plaintext trên đĩa và thiếu `Zeroize` trong RAM**
  - **Vị trí:** `src-tauri/src/gdrive.rs:L143-150`, `src-tauri/src/oauth.rs:L27-33`
  - **Trạng thái:** CHƯA XỬ LÝ (P1 — Bảo mật Token).
  - **Vấn đề:** `save_stored_auth` ghi `gdrive_token.json` chứa `refresh_token` và `client_secret` dạng JSON thuần trong `app_data_dir`, đồng thời struct `StoredGoogleAuth` chưa derive `Zeroize, ZeroizeOnDrop`.
  - **Giải pháp:** Mã hóa `gdrive_token.json` bằng keychain/DPAPI hệ điều hành (hoặc khóa dẫn xuất riêng) và thêm `#[derive(Zeroize, ZeroizeOnDrop)]` cho `StoredGoogleAuth`.

- [ ] **23. Mã PIN 4 số chia sẻ QR dùng `Math.random()` thay vì CSPRNG**
  - **Vị trí:** `src/components/QrTransferModal.tsx:L29-31`
  - **Trạng thái:** CHƯA XỬ LÝ (P1 — Weak Randomness).
  - **Vấn đề:** Dòng `L30` tạo PIN bằng `Math.random()` (PRNG không an toàn mật mã), làm yếu thêm không gian khóa vốn chỉ có 9000 tổ hợp khi mã hóa AES-256-GCM.
  - **Giải pháp:** Thay bằng `window.crypto.getRandomValues(new Uint32Array(1))` kèm rejection sampling cho dải `1000..9999`.

- [ ] **25. Kiểm tra mật khẩu dùng lại trong `HealthDashboard` đụng độ thuộc tính `Object.prototype`**
  - **Vị trí:** `src/components/HealthDashboard.tsx:L24-28`
  - **Trạng thái:** CHƯA XỬ LÝ (P1 — Bug Logic).
  - **Vấn đề:** `passwordCounts` là plain object `{}` (`Record<string, number>`). Nếu mật khẩu là `"toString"`, `"constructor"`, hoặc `"valueOf"`, biểu thức `passwordCounts[e.password] || 0` đọc ra hàm từ `Object.prototype` khiến kết quả thành `"function toString()...1"`, làm `> 1` luôn trả về `false` và bỏ sót mật khẩu trùng.
  - **Giải pháp:** Đổi `passwordCounts` sang `new Map<string, number>()` dùng `.get()` và `.set()`.

---

### Mức độ P2: Bug Dữ Liệu Phụ, Nuốt Lỗi, Timer & Thiếu Kiểm Thử

- [ ] **26. Kiểu trường tùy chỉnh `Multiline` thiếu UI `<textarea>` và nút tạo, làm dẹt dữ liệu nhiều dòng**
  - **Vị trí:** `src-tauri/src/models.rs:L38-43`, `src/shared/components/EntryDetailForm.tsx:L195-250`, `src/shared/hooks/useVault.ts:L201-217`, `src-tauri/src/db.rs:L281`
  - **Trạng thái:** CHƯA XỬ LÝ (P2 — Mất format dữ liệu).
  - **Vấn đề:** Backend định nghĩa `CustomFieldType::Multiline` (như Recovery Codes), và `handleImportFile` cho phép import file `.txt`/`.pem`, nhưng `EntryDetailForm` chỉ xử lý `'Password'` và `'Text'`, ép mọi giá trị vào `<input type="text">` một dòng làm mất xuống dòng khi sửa.
  - **Giải pháp:** Hỗ trợ render `<textarea>` và `whitespace-pre-wrap` cho `'Multiline'` (cùng nút thêm hoặc tự chuyển khi import file nhiều dòng), hoặc loại bỏ biến thể `Multiline` nếu không dùng.

- [ ] **27. Nuốt lỗi `migrate_db` và `.unwrap_or_default()` JSON làm mất thầm lặng `password_history` / `custom_fields`**
  - **Vị trí:** `src-tauri/src/db.rs:L80-100, L135-147, L204-207`
  - **Trạng thái:** CHƯA XỬ LÝ (P2 — Nguy cơ mất metadata).
  - **Vấn đề:** `update_entry` và `get_all_entries` dùng `serde_json::from_str(...).unwrap_or_default()`, nên nếu JSON bị hỏng sẽ lẳng lặng reset `password_history` về `[]` ở lần sửa tiếp theo. Tương tự `open_connection` bỏ qua toàn bộ lỗi từ `migrate_db` bằng `let _ =`.
  - **Giải pháp:** Trả về `AppError::DatabaseError` khi parse JSON cột lỗi; trong `migrate_db` chỉ bỏ qua lỗi `"duplicate column"` của SQLite, còn lỗi khác trả về caller.

- [ ] **28. Timer xóa clipboard 30s và ẩn toast 3s không được `clearTimeout` khi khóa Vault hoặc gọi liên tiếp**
  - **Vị trí:** `src/shared/hooks/useVault.ts:L150-171`
  - **Trạng thái:** CHƯA XỬ LÝ (P2 — Leak timer / UX bug).
  - **Vấn đề:** `copyToClipboard` đặt `setTimeout(..., 30000)` nhưng không hủy khi `handleLock()` / auto-lock / unmount xảy ra, dẫn tới app vẫn gọi `navigator.clipboard.readText()` sau khi đã khóa. `showToast` cũng không hủy timer 3s cũ nên thông báo sau bị tắt sớm.
  - **Giải pháp:** Lưu timer ID trong `useRef`, `clearTimeout` trước khi tạo timer mới và dọn dẹp khi unmount hoặc `handleLock`.

- [ ] **29. Thiếu test cho luồng IPC `commands.rs`, OAuth nhiều kết nối, `useVault` và Cloud Restore**
  - **Vị trí:** `src-tauri/tests/commands_test.rs`, `src-tauri/src/oauth.rs`, `src/shared/hooks/useVault.ts`, `src/components/__tests__/SettingsPanel.test.tsx`
  - **Trạng thái:** CHƯA XỬ LÝ (P2 — Nợ kiểm thử).
  - **Vấn đề:** `commands_test.rs` không gọi bất kỳ hàm nào trong `commands.rs` (tự khai báo `struct BackupData` giả để test). Chưa có test kiểm tra `create_vault`, `unlock_vault`, `change_master_password`, `export_backup`/`import_backup`, `listen_for_auth_code` khi trình duyệt gửi `/favicon.ico` trước, `useVault`, hoặc `confirmRestoreCloudBackup`.
  - **Giải pháp:** Tách core logic khỏi `State<AppState>` để viết integration test Rust thật, thêm test OAuth gửi `/favicon.ico` + `/oauth/callback`, và viết Vitest cho `useVault` + cloud restore.

---

### Mức độ P3: Tinh Gọn Code (Lean), Trùng Lặp & Dọn Dẹp Phụ

- [ ] **30. Dependency và capability thừa: `tauri-plugin-fs` (`fs:default`), `clsx`, `date-fns`, `tailwind-merge`**
  - **Vị trí:** `src-tauri/Cargo.toml:L37`, `src-tauri/src/lib.rs:L16`, `src-tauri/capabilities/default.json:L12`, `package.json:L18,20,21,27`
  - **Trạng thái:** CHƯA XỬ LÝ (P3 — Bloat / Dư quyền).
  - **Vấn đề:** Toàn bộ repo không có bất kỳ lời gọi hay import nào tới 5 package trên hoặc capability `fs:default` (đọc file đang đi qua custom command `read_file_content`).
  - **Giải pháp:** Gỡ `tauri-plugin-fs` khỏi `Cargo.toml`/`lib.rs`, bỏ `"fs:default"` trong `default.json`, gỡ `@tauri-apps/plugin-fs`, `clsx`, `date-fns`, `tailwind-merge` khỏi `package.json`.

- [ ] **31. Trùng lặp code: `getStrength`, serializer backup giữa `commands.rs`/`gdrive.rs`, và `onImportEntry` ở Desktop/Mobile**
  - **Vị trí:** `src/components/SettingsPanel.tsx:L159-167` vs `src/components/HealthDashboard.tsx:L12-20`; `src-tauri/src/commands.rs:L263-288, L522-533` vs `src-tauri/src/gdrive.rs:L71-74`; `src/desktop/DesktopDashboard.tsx:L98-111` vs `src/mobile/MobileDashboard.tsx:L99-112`
  - **Trạng thái:** CHƯA XỬ LÝ (P3 — Duplication).
  - **Vấn đề:** Cùng logic chấm điểm mật khẩu, đóng gói JSON `.vaultbak`, và payload mặc định khi nhập entry từ QR bị nhân bản ở hai nơi, dễ lệch khi nâng cấp.
  - **Giải pháp:** Gom `getStrength` vào `src/utils/`, dùng chung một struct & hàm `build_backup_json` giữa `commands.rs` và `gdrive.rs`, chuyển `importEntry` vào `useVault`.

- [ ] **32. Ghi `.salt` / `.salt.tmp` trước khi validate khóa và `.lock().unwrap()` gây panic nếu mutex bị poison**
  - **Vị trí:** `src-tauri/src/commands.rs:L78-90, L155-160, L202, L405`
  - **Trạng thái:** CHƯA XỬ LÝ (P3 — Rác đĩa & Panic).
  - **Vấn đề:** `change_master_password` băm 2 lần Argon2id 64MB và tạo `vault.salt.tmp` (`L155-156`) trước khi kiểm tra `get_connection(&state)?` (`L159`), để lại file rác nếu vault đang khóa; `create_vault` ghi `vault.salt` (`L80`) trước `db_create_vault` (`L85`); các chỗ `.lock().unwrap()` sẽ crash tiến trình nếu có panic trước đó làm poison mutex.
  - **Giải pháp:** Kiểm tra `get_connection` trước khi hash/ghi file tạm, dọn `vault.salt` nếu `db_create_vault` thất bại, và map lỗi `.lock()` thành `AppError::DatabaseError`.

---

## Lịch Sử Các Vấn Đề Đã Xử Lý (Resolved Archive)

- [x] **1. Lỗi ACL chặn ghi file khi Export Backup** (`src/components/SettingsPanel.tsx`, `src-tauri/src/commands.rs`) — ĐÃ XỬ LÝ: Backend ghi trực tiếp từ `target_path` thay vì `writeTextFile` qua WebView ACL.
- [x] **2. Nguy cơ hỏng Vault vĩnh viễn khi Restore thất bại nửa chừng (Non-atomic Restore)** (`src-tauri/src/commands.rs`) — ĐÃ XỬ LÝ: Tạo `.bak` và rollback khi đổi tên file salt thất bại *(cần hoàn thiện thêm theo #12)*.
- [x] **3. Lệch đơn vị thời gian (Seconds vs Milliseconds) làm sai điểm bảo mật** (`src/components/HealthDashboard.tsx`) — ĐÃ XỬ LÝ: Chuẩn hóa `updated_at` sang mili-giây.
- [x] **4. Plaintext Password trong struct `PasswordEntry` không được Zeroize khỏi bộ nhớ** (`src-tauri/src/models.rs`) — ĐÃ XỬ LÝ: Derive `Zeroize, ZeroizeOnDrop`.
- [x] **5. Tầng IPC Commands có 0% Test Coverage** (`src-tauri/tests/commands_test.rs`) — ĐÃ XỬ LÝ một phần *(chỉ mới test `db`/model, chưa test `commands.rs` — theo dõi tiếp ở #29)*.
- [x] **6. Màn hình Cài đặt `SettingsPanel.tsx` không có bài test nào** (`src/components/__tests__/SettingsPanel.test.tsx`, `HealthDashboard.test.tsx`) — ĐÃ XỬ LÝ phần cơ bản *(theo dõi test restore ở #29)*.
- [x] **7. Rò rỉ file rác `salt.tmp` khi đổi mật khẩu chủ thất bại** (`src-tauri/src/commands.rs`) — ĐÃ XỬ LÝ trong nhánh lỗi `PRAGMA rekey`/`rename` *(trường hợp gọi khi vault khóa xử lý ở #32)*.
- [x] **8. Dead Code: Mã hóa AES-256-GCM không sử dụng** (`src-tauri/src/crypto.rs`, `src-tauri/Cargo.toml`) — ĐÃ XỬ LÝ.
- [x] **9. Lãng phí RAM khi gửi toàn bộ chuỗi Hex DB qua WebView** (`src-tauri/src/commands.rs`) — ĐÃ XỬ LÝ cho luồng `export_backup`.
- [x] **10. Chưa vô hiệu hóa nút bấm (disabled) khi đang xử lý tác vụ** (`src/components/SettingsPanel.tsx`) — ĐÃ XỬ LÝ.
- [x] **11. `useVault` không cập nhật ID sau khi thêm entry mới, gây trùng lặp bản ghi khi sửa tiếp** (`src/shared/hooks/useVault.ts:L106-114`) — ĐÃ XỬ LÝ.
- [x] **14. Màn hình Desktop bị che đen (Privacy Overlay) mỗi khi click sang cửa sổ khác** (`src/App.tsx`) — ĐÃ XỬ LÝ: Chuyển sang `document.visibilityState === 'hidden'`.
- [x] **15. `window.prompt()` chặn thread và không hoạt động trên Mobile WebView** (`src/components/SettingsPanel.tsx`) — ĐÃ XỬ LÝ: Thay bằng modal xác nhận `CONFIRM`.
- [x] **16. Trùng lặp hơn 500 dòng markup form chi tiết giữa DesktopDashboard và MobileDashboard** (`src/shared/components/EntryDetailForm.tsx`) — ĐÃ XỬ LÝ.
- [x] **17. Sao lưu & Khôi phục Đám mây Cá nhân Google Drive Encrypted Cloud Backup (SPEC-002)** (`src-tauri/src/oauth.rs`, `src-tauri/src/gdrive.rs`, `src-tauri/src/commands.rs`, `src/components/SettingsPanel.tsx`, `src/components/GoogleDriveGuideModal.tsx`) — ĐÃ XỬ LÝ bản đầu *(các lỗi phát hiện qua Audit theo dõi tại #20, #24, #29)*.
- [x] **18. Cloud restore giữ nguyên UI đã mở khóa trong khi backend đã khóa Database** (`src/App.tsx`, `src/components/VaultScreen.tsx`, `src/components/Dashboard.tsx`, `src/components/SettingsPanel.tsx`, `src/shared/hooks/useVault.ts`, `src/desktop/DesktopDashboard.tsx`, `src/mobile/MobileDashboard.tsx`) — ĐÃ XỬ LÝ: Gọi `onLock(notice)` thay vì `onHome()` sau khi khôi phục thành công từ Google Drive và hiển thị banner thông báo ở `VaultScreen`.
- [x] **19. Xóa toàn bộ dữ liệu (`delete_all_entries`) nhưng UI React vẫn giữ nguyên danh sách cũ** (`src/shared/hooks/useVault.ts`, `src/components/SettingsPanel.tsx`, `src/desktop/DesktopDashboard.tsx`, `src/mobile/MobileDashboard.tsx`) — ĐÃ XỬ LÝ: Bổ sung `clearVaultState()` (reset toàn bộ filter/selection/history/QR state + `loadEntries()`) truyền qua `onVaultCleared` và gọi trong `handleDeleteAll`.
- [x] **21. OAuth loopback listener sập ở kết nối đầu (`/favicon.ico` / preconnect), thiếu CSRF `state` và thiếu URL-decode `code`** (`src-tauri/src/oauth.rs`, `src-tauri/src/commands.rs`, `src/components/SettingsPanel.tsx`, `src-tauri/tests/oauth_test.rs`) — ĐÃ XỬ LÝ: Thêm CSRF `state` (constant-time compare), `percent_decode`, bỏ qua kết nối rỗng/preconnect và trả 404 cho `/favicon.ico`, khóa vòng `Arc::ptr_eq` cho `auth_canceller`, và chặn toast lỗi giả trên UI khi user hủy đăng nhập.
- [x] **22. GitHub Actions release build thiếu `GDRIVE_CLIENT_ID` và `GDRIVE_CLIENT_SECRET`** (`.github/workflows/release.yml`, `src-tauri/build.rs`) — ĐÃ XỬ LÝ: Bổ sung step kiểm tra + truyền secrets Google Drive vào `tauri-action`, đồng thời chặn env rỗng ghi đè `.env` trong `build.rs`. *(Lưu ý: cần cấu hình `GDRIVE_CLIENT_ID` & `GDRIVE_CLIENT_SECRET` trên GitHub Repository Secrets trước khi gắn tag release).*
