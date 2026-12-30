import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SettingsPanel from '../SettingsPanel';

const mockInvoke = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: any[]) => mockInvoke(...args),
}));

vi.mock('@tauri-apps/api/app', () => ({
  getVersion: vi.fn().mockResolvedValue('1.2.1'),
}));

describe('SettingsPanel Component', () => {
  const mockOnBack = vi.fn();
  const mockOnHome = vi.fn();
  const mockOnLock = vi.fn();
  const mockOnVaultCleared = vi.fn().mockResolvedValue(undefined);
  const mockShowToast = vi.fn();

  const renderSettingsPanel = () =>
    render(
      <SettingsPanel
        onBack={mockOnBack}
        onHome={mockOnHome}
        onLock={mockOnLock}
        onVaultCleared={mockOnVaultCleared}
        showToast={mockShowToast}
      />
    );

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnVaultCleared.mockResolvedValue(undefined);
  });

  it('renders settings panel elements properly', () => {
    renderSettingsPanel();
    expect(screen.getByText('Cài đặt')).toBeInTheDocument();
    expect(screen.getByText('Đổi mật khẩu chủ')).toBeInTheDocument();
    expect(screen.getByText('Sao lưu & Khôi phục')).toBeInTheDocument();
    expect(screen.getByText('Vùng nguy hiểm')).toBeInTheDocument();
  });

  it('validates new password length under 8 characters', async () => {
    const { container } = renderSettingsPanel();
    const passwordInputs = container.querySelectorAll<HTMLInputElement>('input[type="password"]');
    
    await userEvent.type(passwordInputs[0], 'oldpass123');
    await userEvent.type(passwordInputs[1], 'short');

    const submitBtn = screen.getByRole('button', { name: /đổi mật khẩu/i });
    fireEvent.click(submitBtn);

    expect(await screen.findByText('Mật khẩu mới phải từ 8 ký tự trở lên')).toBeInTheDocument();
    expect(mockInvoke).not.toHaveBeenCalledWith('change_master_password', expect.anything());
  });

  it('handles export backup successfully with user selected path', async () => {
    mockInvoke.mockImplementation(async cmd => cmd === 'export_backup' ? 'C:\\backups\\my_vault.vaultbak' : undefined);

    renderSettingsPanel();
    
    const exportBtn = screen.getByRole('button', { name: /chọn nơi lưu & tạo bản sao lưu/i });
    await userEvent.click(exportBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('export_backup');
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.stringContaining('C:\\backups\\my_vault.vaultbak')
      );
    });
  });

  it('aborts export if user cancels the save dialog', async () => {
    mockInvoke.mockResolvedValue(null);

    renderSettingsPanel();
    
    const exportBtn = screen.getByRole('button', { name: /chọn nơi lưu & tạo bản sao lưu/i });
    await userEvent.click(exportBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('export_backup');
      expect(mockShowToast).not.toHaveBeenCalled();
    });
  });

  it('keeps the current vault open and clears the password after a rejected local restore', async () => {
    mockInvoke.mockImplementation(async cmd => {
      if (cmd === 'import_backup') throw 'Sai mật khẩu';
      return { is_connected: false };
    });
    renderSettingsPanel();
    const file = new File(['{}'], 'backup.vaultbak');
    await userEvent.upload(screen.getByLabelText('Chọn tệp sao lưu'), file);
    const password = screen.getByLabelText('Mật khẩu chủ của bản sao lưu');
    await userEvent.type(password, 'wrong-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục ngay' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sai mật khẩu');
    expect(password).toHaveValue('');
    expect(mockOnLock).not.toHaveBeenCalled();
  });

  it('shows in-app confirmation modal and deletes all entries only when CONFIRM is typed', async () => {
    mockInvoke.mockResolvedValue(undefined);

    renderSettingsPanel();

    const openDeleteBtn = screen.getByRole('button', { name: /xóa toàn bộ mật khẩu/i });
    await userEvent.click(openDeleteBtn);

    expect(screen.getByText('Xác nhận xóa vĩnh viễn')).toBeInTheDocument();

    const deleteBtn = screen.getByRole('button', { name: /xóa tất cả/i });
    expect(deleteBtn).toBeDisabled();

    const input = screen.getByPlaceholderText('Nhập CONFIRM');
    await userEvent.type(input, 'WRONG');
    expect(deleteBtn).toBeDisabled();

    await userEvent.clear(input);
    await userEvent.type(input, 'CONFIRM');
    expect(deleteBtn).toBeEnabled();

    await userEvent.click(deleteBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('delete_all_entries');
      expect(mockOnVaultCleared).toHaveBeenCalledTimes(1);
      expect(mockShowToast).toHaveBeenCalledWith('Đã xóa toàn bộ mật khẩu!');
    });
  });

  it('renders Google Drive section and opens guide modal when clicking connect', async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === 'gdrive_get_status') {
        return Promise.resolve({ is_connected: false });
      }
      return Promise.resolve();
    });

    renderSettingsPanel();

    expect(await screen.findByText('Sao lưu Đám mây (Google Drive)')).toBeInTheDocument();
    expect(screen.getByText('Chưa kết nối')).toBeInTheDocument();

    const connectBtn = screen.getByRole('button', { name: /kết nối google drive/i });
    await userEvent.click(connectBtn);

    expect(screen.getByText('Hướng dẫn xác thực Google Drive')).toBeInTheDocument();
    expect(screen.getByText(/Ứng dụng chưa xác minh/i)).toBeInTheDocument();
  });

  it('triggers cloud backup when connected and updates list', async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === 'gdrive_get_status') {
        return Promise.resolve({ is_connected: true, connected_at: 1700000000 });
      }
      if (cmd === 'gdrive_list_backups') {
        return Promise.resolve([
          {
            id: 'cloud_file_1',
            name: 'vault_backup_20261110_120000.vaultbak',
            size: 45056,
            created_time: '2026-11-10T12:00:00.000Z',
          },
        ]);
      }
      if (cmd === 'gdrive_upload_backup') {
        return Promise.resolve('new_file_id');
      }
      return Promise.resolve();
    });

    renderSettingsPanel();

    expect(await screen.findByText('Đã kết nối')).toBeInTheDocument();
    expect(await screen.findByText('vault_backup_20261110_120000.vaultbak')).toBeInTheDocument();

    const backupBtn = screen.getByRole('button', { name: /sao lưu ngay lên google drive/i });
    await userEvent.click(backupBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('gdrive_upload_backup');
      expect(mockShowToast).toHaveBeenCalledWith('Đã sao lưu lên Google Drive thành công!');
    });
  });

  it('locks vault via onLock after restoring a Google Drive backup instead of calling onHome', async () => {
    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === 'gdrive_get_status') {
        return Promise.resolve({ is_connected: true, connected_at: 1700000000 });
      }
      if (cmd === 'gdrive_list_backups') {
        return Promise.resolve([
          {
            id: 'cloud_file_1',
            name: 'vault_backup_20261110_120000.vaultbak',
            size: 45056,
            created_time: '2026-11-10T12:00:00.000Z',
          },
        ]);
      }
      if (cmd === 'gdrive_restore_backup') {
        return Promise.resolve();
      }
      return Promise.resolve();
    });

    renderSettingsPanel();

    expect(await screen.findByText('vault_backup_20261110_120000.vaultbak')).toBeInTheDocument();

    const restoreBtn = screen.getByRole('button', { name: 'Khôi phục' });
    await userEvent.click(restoreBtn);

    const confirmBtn = screen.getByRole('button', { name: 'Khôi phục ngay' });
    expect(confirmBtn).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Mật khẩu chủ của bản sao lưu'), 'backup-pass');
    await userEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('gdrive_restore_backup', { fileId: 'cloud_file_1', password: 'backup-pass' });
      expect(mockOnLock).toHaveBeenCalledWith(
        'Khôi phục từ Google Drive thành công! Vui lòng mở khóa bằng mật khẩu chủ của bản sao lưu.'
      );
      expect(mockOnHome).not.toHaveBeenCalled();
    });
  });

  it('suppresses false OAuth error toast when user cancels active Google Drive login', async () => {
    let rejectAuth: (err: Error) => void = () => {};

    mockInvoke.mockImplementation((cmd: string) => {
      if (cmd === 'gdrive_get_status') {
        return Promise.resolve({ is_connected: false });
      }
      if (cmd === 'gdrive_start_auth') {
        return new Promise((_resolve, reject) => {
          rejectAuth = reject;
        });
      }
      return Promise.resolve();
    });

    renderSettingsPanel();

    const connectBtn = await screen.findByRole('button', { name: /kết nối google drive/i });
    await userEvent.click(connectBtn);

    const confirmOpenBtn = screen.getByRole('button', { name: /đã hiểu, mở trình duyệt đăng nhập/i });
    await userEvent.click(confirmOpenBtn);

    const cancelAuthBtn = await screen.findByRole('button', { name: 'Hủy đăng nhập' });
    await userEvent.click(cancelAuthBtn);

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('gdrive_cancel_auth');
    });

    rejectAuth(new Error('Người dùng đã hủy đăng nhập'));

    await waitFor(() => {
      expect(screen.queryByText('Hủy đăng nhập')).not.toBeInTheDocument();
    });
    expect(mockShowToast).not.toHaveBeenCalledWith(expect.stringContaining('Lỗi kết nối Google Drive'));
  });

  it('shows up-to-date message when no update is available', async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === 'gdrive_get_status') return { is_connected: false };
      if (cmd === 'check_for_update') return null;
      return undefined;
    });
    renderSettingsPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra cập nhật' }));

    expect(await screen.findByText('Bạn đang dùng phiên bản mới nhất.')).toBeInTheDocument();
  });

  it('shows available version and triggers install_update when clicked', async () => {
    mockInvoke.mockImplementation(async (cmd) => {
      if (cmd === 'gdrive_get_status') return { is_connected: false };
      if (cmd === 'check_for_update') return { current_version: '1.2.1', version: '1.2.2', body: 'Fix' };
      if (cmd === 'install_update') return true;
      return undefined;
    });
    renderSettingsPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Kiểm tra cập nhật' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cập nhật lên v1.2.2' }));

    expect(mockInvoke).toHaveBeenCalledWith('install_update');
  });
});
