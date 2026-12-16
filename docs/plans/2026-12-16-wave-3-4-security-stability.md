# Kế hoạch Triển khai — Đợt 3 (P1), Đợt 4 (P2/P3) & Dọn dẹp Repo

> Ngày tạo: 2026-12-16 | Nền tảng hiện tại: `main` (`a58076d` — đã hoàn tất Wave 1, Wave 2, CI 3-OS & secrets check)  
> Backlog tham chiếu: [`PROBLEMS.md`](../../PROBLEMS.md) & [`docs/PROBLEMS.md`](../PROBLEMS.md)

---

## 1. Mục tiêu

Hoàn tất toàn bộ **10 hạng mục còn lại** trong `PROBLEMS.md` và dọn sạch các file/nhánh rác tồn đọng trong repository:

1. **Đợt 3 (`fix/wave-3-security-core` — P1):**
   - `#24`: Bảo vệ `refresh_token` / `client_secret` Google Drive khỏi plaintext trên đĩa + thêm `Zeroize` trong RAM.
   - `#23`: Thay `Math.random()` tạo PIN 4 số QR bằng CSPRNG (`crypto.getRandomValues` + rejection sampling).
   - `#25`: Sửa lỗi đụng độ `Object.prototype` khi đếm mật khẩu trùng trong `HealthDashboard`.
2. **Đợt 4 (`fix/wave-4-stability-lean` — P2/P3) + Dọn dẹp Repo:**
   - `#26`: Hỗ trợ đầy đủ trường tùy chỉnh `Multiline` (hoặc gỡ nếu không dùng — chờ chốt).
   - `#27`: Bỏ nuốt lỗi `migrate_db` và `.unwrap_or_default()` JSON trong `db.rs`.
   - `#28`: Dọn `setTimeout` clipboard (30s) và toast (3s) khi khóa Vault hoặc gọi liên tiếp trong `useVault.ts`.
   - `#32`: Tránh ghi `vault.salt` sớm trong `create_vault` + bỏ `.lock().unwrap()` ở `gdrive_cancel_auth`.
   - `#30`: Gỡ 6 dependency JS thừa trong `package.json`.
   - `#31`: Gom code trùng `getStrength` và `onImportEntry`.
   - `#29`: Bổ sung bộ test Rust & Vitest thật cho các luồng core trên.
   - **Dọn dẹp Repo:** Xóa >40 file `src-tauri/*_test_*.db` mồ côi + sửa test tạo DB vào `temp_dir()`, xóa asset template thừa (`src/assets/react.svg`, `public/tauri.svg`), và dọn nhánh/tag Git thừa (`refs/tags/main` gây ambiguous ref).

---

## 2. Quyết định đã chốt

| Hạng mục | Phương án đã chốt | Chi tiết áp dụng |
| :--- | :--- | :--- |
| **`#24` Lưu `StoredGoogleAuth`** | **Phương án A** | Lưu JSON `StoredGoogleAuth` vào bảng `app_settings` bên trong `vault.db` (mã hóa SQLCipher + Argon2id), tự migrate và xóa `gdrive_token.json` cũ; giữ kèm trong `.vaultbak` (đã mã hóa theo Master Password). |
| **`#26` Trường `Multiline`** | **Phương án A** | Hỗ trợ `<textarea>` khi sửa, `whitespace-pre-wrap break-all` khi xem, thêm nút `+ Nhiều dòng`, chuyển nút import file vào chế độ sửa và tự nâng cấp sang `Multiline` khi file có `\n`. |
| **Nhánh & Dọn rác** | **Phương án A** | Tách 2 nhánh/PR riêng: `fix/wave-3-security-core` → `fix/wave-4-stability-lean` (gộp dọn `src-tauri/*_test_*.db`, `react.svg`, `tauri.svg`, tag `refs/tags/main`, và nhánh local cũ vào Wave 4). |

---

## 3. Phân tích Edge Cases (Khám bệnh trước)

| Hạng mục | Edge Case phát hiện từ code hiện tại | Hướng xử lý |
| :--- | :--- | :--- |
| **`#24`** | Giữ `MutexGuard` của `state.db_conn` qua `.await` trong `gdrive_*` gây lỗi `Send` hoặc deadlock. | Lock `db_conn` trong block ngắn đọc `StoredGoogleAuth`, drop `MutexGuard` trước `.await`; chỉ lock lại nếu cần xóa token khi `invalid_grant`. |
| **`#24`** | Máy đang dùng sẵn `gdrive_token.json` plaintext từ Wave 1–2. | Trong `load_stored_auth`: nếu `app_settings` chưa có nhưng `gdrive_token.json` tồn tại → đọc, lưu vào `app_settings` rồi xóa `gdrive_token.json`. |
| **`#23`** | `2^32 % 9000 ≠ 0` gây sai lệch phân phối nếu chia dư trực tiếp. | Rejection sampling với `limit = Math.floor(0x1_0000_0000 / 9000) * 9000`. |
| **`#25`** | Mật khẩu là `"toString"`, `"constructor"`, `"valueOf"`, `"__proto__"`. | Dùng `new Map<string, number>()` thay `Record<string, number>`. |
| **`#26`** | Nút `<Upload />` import file ở `EntryDetailForm.tsx` hiện nằm ngoài chế độ Sửa, dễ gây sửa trên RAM mà không lưu. | Chuyển nút import file vào chế độ chỉnh sửa cho `Text` và `Multiline`; tự nâng lên `Multiline` nếu file có `\n`. |
| **`#27`** | `open_connection` gọi `migrate_db` trước khi `open_vault` kiểm tra khóa (`SELECT ... sqlite_master`). Bỏ `let _ =` tại `open_connection` sẽ báo sai lỗi khi nhập sai mật khẩu. | Chuyển `migrate_db(&conn)?` sang `open_vault` **sau** bước kiểm tra bảng `entries`; trong `migrate_db` chỉ bỏ qua lỗi chứa `"duplicate column name"`. |
| **`#28`** | Copy 2 lần trong 30s hoặc bấm Khóa / auto-lock / unmount trước khi hết 30s → timer cũ vẫn chạy `clipboard.readText()` sau khi khóa; `showToast` liên tiếp bị timer cũ tắt sớm. | Lưu 2 timer ID trong `useRef`, `clearTimeout` trước khi tạo mới, dọn sạch trong `handleLock()` và unmount `useEffect`. |
| **`#32`** | `create_vault` ghi `vault.salt` trước `db_create_vault`; nếu tạo DB lỗi sẽ sót `vault.salt` mồ côi chặn `restore(initial: true)`. | Đổi thứ tự: `derive_key` → `db_create_vault` → `db_open_vault` → `write_synced(&salt_path, ...)`, xóa file tạo dở nếu bước sau lỗi. |
| **Test DB rác** | `db.rs` và `tests/commands_test.rs` tạo `./<uuid>_test_*.db` trong `src-tauri/` và không `drop(conn)` trước `remove_file`, làm Windows khóa file và để sót >40 file `.db`. | Dùng `std::env::temp_dir()` và `drop(conn)` trước `fs::remove_file`. |

---

## 4. Kế hoạch sửa đổi chi tiết

### Đợt 3 — `fix/wave-3-security-core` (P1)
1. **`#24` (`oauth.rs`, `db.rs`, `gdrive.rs`, `commands.rs`):**
   - Thêm `#[derive(Zeroize, ZeroizeOnDrop)]` cho `StoredGoogleAuth` trong `src-tauri/src/oauth.rs`.
   - Lưu/đọc/xóa `StoredGoogleAuth` theo phương án bạn chọn (A: bảng `app_settings` trong `vault.db` + migrate xóa `gdrive_token.json`; hoặc B: `keyring`).
   - Không ghi `client_secret` xuống đĩa nếu dùng `DEFAULT_CLIENT_SECRET` mặc định khi build.
2. **`#23` (`src/components/QrTransferModal.tsx`):**
   - Trích xuất `generateSecurePin()` dùng `window.crypto.getRandomValues(new Uint32Array(1))` + rejection sampling cho `1000..9999`.
3. **`#25` (`src/components/HealthDashboard.tsx`):**
   - Đổi `passwordCounts` sang `new Map<string, number>()`.
4. **Test Đợt 3:**
   - Thêm test `QrTransferModal.test.tsx` (PIN luôn 4 chữ số `1000..9999` và gọi `crypto.getRandomValues`), `HealthDashboard.test.tsx` (`"toString"`, `"constructor"`), và test Rust cho `StoredGoogleAuth` (`Zeroize` + lưu/migrate an toàn).

### Đợt 4 — `fix/wave-4-stability-lean` (P2/P3) + Dọn dẹp Repo
1. **`#26` (`EntryDetailForm.tsx`, `useVault.ts`):**
   - Hỗ trợ `Multiline` `<textarea>` + nút `+ Nhiều dòng` + import file nâng cấp `Multiline` (theo quyết định đã chọn).
2. **`#27` (`src-tauri/src/db.rs`):**
   - Chuyển `migrate_db(&conn)?` sang `open_vault` sau kiểm tra key, chỉ bỏ qua lỗi `"duplicate column name"`.
   - Trả `AppError::DatabaseError` khi parse JSON `password_history` / `custom_fields` bị lỗi thay vì `.unwrap_or_default()`.
3. **`#28` (`src/shared/hooks/useVault.ts`):**
   - Quản lý `clipboardTimerRef` và `toastTimerRef`, dọn sạch khi khóa/unmount/gọi lặp.
4. **`#32` (`src-tauri/src/commands.rs`):**
   - Sửa thứ tự ghi `vault.salt` trong `create_vault` và bỏ `.lock().unwrap()` ở `gdrive_cancel_auth`.
5. **`#30` (`package.json`, `package-lock.json`):**
   - Chạy `npm uninstall @tauri-apps/plugin-dialog @tauri-apps/plugin-fs @tauri-apps/plugin-opener clsx date-fns tailwind-merge` *(giữ `tauri-plugin-fs` ở Rust vì đang dùng cho Android content URI)*.
6. **`#31` (`src/utils/passwordStrength.ts`, `SettingsPanel.tsx`, `HealthDashboard.tsx`, `useVault.ts`, `DesktopDashboard.tsx`, `MobileDashboard.tsx`):**
   - Gom `getPasswordStrength()` và `handleImportEntry()`.
7. **`#29` (Bộ test thật):**
   - Tách `create_vault_at`, `unlock_vault_at`, `change_master_password_at` trong `commands.rs` và viết test integration thật trong `src-tauri/tests/commands_test.rs`.
   - Thêm test `db.rs` cho JSON hỏng & lỗi migration.
   - Thêm `src/shared/hooks/__tests__/useVault.test.ts` và `src/shared/components/__tests__/EntryDetailForm.test.tsx`.
8. **Dọn dẹp file/nhánh rác trong repo:**
   - Xóa toàn bộ **42+ file `src-tauri/*_test_*.db`** mồ côi và sửa `db.rs` / `commands_test.rs` dùng `std::env::temp_dir()` + `drop(conn)` trước khi xóa.
   - Xóa asset template không dùng: `src/assets/react.svg` và `public/tauri.svg` (0 tham chiếu trong `src/` và `index.html`).
   - Dọn Git local (sau khi bạn xác nhận): xóa tag trùng tên `refs/tags/main` (`5a51c17`, gây `warning: refname 'main' is ambiguous`) và các nhánh local cũ đã merge/lỗi thời (`feature/code-field`, `feature/desktop-os`, `feature/gdrive-cloud-backup`, `feature/mobile-android-support`, `feature/workflow`, `fix/backup-acl-and-quality-audit`, `fix/ultility`, `fix/wave-2-vault-integrity`, `staging`, `test`).
   - *(Giữ nguyên `.env`, `.project-root/`, `.agents/`, `.codegraph/`, `docs/specs/`, `e2e/` vì đang phục vụ dự án/môi trường).*
9. **Cập nhật tài liệu (`PROBLEMS.md`, `docs/PROBLEMS.md`):**
   - Đánh dấu `[x]` toàn bộ `#23`–`#32` khi các test pass.

---

## 5. Kế hoạch kiểm thử (Verification Plan)

### Automated Tests
```powershell
npx vitest run --pool=forks
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```
- Sau khi push nhánh lên GitHub và mở PR vào `main`, kiểm tra `CI Test` (`.github/workflows/test.yml`) pass đủ 3 OS (`ubuntu-22.04`, `windows-latest`, `macos-latest`).

### Manual Verification
1. **Google Drive (`#24`):** Kết nối lại Drive → không còn `gdrive_token.json` plaintext trong `app_data_dir`; khóa/mở lại Vault vẫn giữ kết nối; ngắt kết nối xóa sạch khỏi DB.
2. **QR (`#23`):** Xuất & quét mã QR với PIN 4 số mới hoạt động bình thường.
3. **Health (`#25`):** Thử mật khẩu `toString` / `constructor` không báo trùng sai.
4. **Multiline (`#26`):** Tạo/import file nhiều dòng, lưu → xem → sửa → lưu không mất `\n`.
5. **Clipboard (`#28`):** Copy rồi khóa Vault ngay → sau 30s không báo lỗi đọc clipboard.
6. **Clean repo:** Kiểm tra `git status` không còn `src-tauri/*_test_*.db` sinh thêm sau khi chạy `cargo test`.
