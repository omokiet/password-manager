import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import VaultScreen from '../VaultScreen';
import { invoke } from '@tauri-apps/api/core';
import { vi } from 'vitest';

// Mock tauri invoke
vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(true),
}));

describe('VaultScreen', () => {
  const mockOnUnlocked = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders unlock screen by default', async () => {
    render(<VaultScreen onUnlocked={mockOnUnlocked} />);
    
    expect(await screen.findByText('Mở khóa Vault')).toBeInTheDocument();
    expect(screen.getByText('Nhập mật khẩu chủ để giải mã dữ liệu trên thiết bị này.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Mật khẩu chủ')).toBeInTheDocument();
    expect(screen.queryByText('Khôi phục từ bản sao lưu')).not.toBeInTheDocument();
  });

  it('restores on a new device and returns to the unlock screen', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(false);
    render(<VaultScreen onUnlocked={mockOnUnlocked} />);
    const picker = await screen.findByLabelText('Chọn tệp sao lưu');
    await userEvent.upload(picker, new File(['{}'], 'backup.vaultbak'));
    await userEvent.type(screen.getByLabelText('Mật khẩu chủ của bản sao lưu'), 'backup-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Khôi phục ngay' }));
    expect(await screen.findByText('Mở khóa Vault')).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('import_backup', { backupJson: '{}', password: 'backup-pass', initial: true });
    expect(mockOnUnlocked).not.toHaveBeenCalled();
  });

  it('toggles to create screen when link is clicked', async () => {
    render(<VaultScreen onUnlocked={mockOnUnlocked} />);
    
    const createLink = await screen.findByText('Chưa có Vault? Tạo mới');
    await userEvent.click(createLink);
    
    expect(screen.getByText('Tạo Vault')).toBeInTheDocument();
    expect(screen.queryByText('Khôi phục từ bản sao lưu')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('Xác nhận mật khẩu')).toBeInTheDocument();
  });

  it('shows error if password is less than 8 characters during creation', async () => {
    render(<VaultScreen onUnlocked={mockOnUnlocked} />);
    
    // Switch to create
    await userEvent.click(await screen.findByText('Chưa có Vault? Tạo mới'));
    
    // Input short password
    const passwordInput = screen.getByPlaceholderText('Mật khẩu chủ');
    const confirmInput = screen.getByPlaceholderText('Xác nhận mật khẩu');
    
    await userEvent.type(passwordInput, '1234567');
    await userEvent.type(confirmInput, '1234567');
    
    const submitBtn = screen.getByRole('button', { name: 'Khởi tạo' });
    await userEvent.click(submitBtn);
    
    expect(screen.getByText('Mật khẩu tối thiểu 8 ký tự.')).toBeInTheDocument();
  });

  it('shows error if passwords do not match during creation', async () => {
    render(<VaultScreen onUnlocked={mockOnUnlocked} />);
    
    await userEvent.click(await screen.findByText('Chưa có Vault? Tạo mới'));
    
    const passwordInput = screen.getByPlaceholderText('Mật khẩu chủ');
    const confirmInput = screen.getByPlaceholderText('Xác nhận mật khẩu');
    
    await userEvent.type(passwordInput, 'longenough1');
    await userEvent.type(confirmInput, 'longenough2');
    
    const submitBtn = screen.getByRole('button', { name: 'Khởi tạo' });
    await userEvent.click(submitBtn);
    
    expect(screen.getByText('Mật khẩu xác nhận không khớp.')).toBeInTheDocument();
  });

  it('displays initialNotice banner when provided', async () => {
    render(
      <VaultScreen
        onUnlocked={mockOnUnlocked}
        initialNotice="Khôi phục từ Google Drive thành công! Vui lòng mở khóa bằng mật khẩu chủ của bản sao lưu."
      />
    );

    expect(
      await screen.findByText(
        'Khôi phục từ Google Drive thành công! Vui lòng mở khóa bằng mật khẩu chủ của bản sao lưu.'
      )
    ).toBeInTheDocument();
  });
});
