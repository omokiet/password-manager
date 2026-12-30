import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import Dashboard from '../Dashboard';

// Mock Tauri invoke
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn((command) => {
    if (command === 'get_all_entries') {
      return Promise.resolve([]);
    }
    return Promise.resolve();
  })
}));

describe('Dashboard Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 1024;
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    vi.mocked(invoke).mockImplementation((command) => {
      if (command === 'get_all_entries') {
        return Promise.resolve([]);
      }
      return Promise.resolve();
    });
  });
  it('renders Vault by default', async () => {
    render(<Dashboard onLock={() => {}} />);
    const vaultElements = await screen.findAllByText(/Vault/i);
    expect(vaultElements.length).toBeGreaterThanOrEqual(1);
  });

  it('navigates to Settings when Settings button is clicked', async () => {
    render(<Dashboard onLock={() => {}} />);
    const settingsButton = await screen.findByTitle('Cài đặt');
    fireEvent.click(settingsButton);
    expect(await screen.findByText(/Đổi mật khẩu chủ/i)).toBeInTheDocument();
  });

  it('navigates back to Vault from Settings', async () => {
    render(<Dashboard onLock={() => {}} />);
    const settingsBtn = await screen.findByTitle('Cài đặt');
    fireEvent.click(settingsBtn);
    
    // In settings, there should be a back button
    // The Back button in SettingsPanel calls onBack()
    const backButton = await screen.findByTitle('Quay lại') || screen.getAllByRole('button')[0]; 
    fireEvent.click(backButton);
    
    // We should be back in Vault
    const elements = await screen.findAllByText(/Vault/i);
    expect(elements.length).toBeGreaterThanOrEqual(1);
  });

  it('renders mobile navigation bar when on mobile', async () => {
    window.innerWidth = 500;
    window.matchMedia = vi.fn().mockImplementation(query => ({
      matches: true,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    render(<Dashboard onLock={() => {}} />);
    expect(await screen.findByRole('navigation', { name: 'Mobile Navigation' })).toBeInTheDocument();
  });

  it('clears cached entries in Vault immediately after delete_all_entries in Settings', async () => {
    let entries = [
      {
        id: 'entry-1',
        title: 'GitHub Secret',
        username: 'octocat',
        password: 'pw',
        url: 'https://github.com',
        notes: '',
        category: 'Work',
        created_at: 1700000000,
        updated_at: 1700000000,
        is_favorite: false,
        password_history: [],
        custom_fields: [],
      },
    ];

    vi.mocked(invoke).mockImplementation((command) => {
      if (command === 'get_all_entries') {
        return Promise.resolve([...entries]);
      }
      if (command === 'delete_all_entries') {
        entries = [];
        return Promise.resolve();
      }
      if (command === 'gdrive_get_status') {
        return Promise.resolve({ is_connected: false });
      }
      return Promise.resolve();
    });

    render(<Dashboard onLock={() => {}} />);

    expect(await screen.findByText('GitHub Secret')).toBeInTheDocument();

    const settingsBtn = await screen.findByTitle('Cài đặt');
    await userEvent.click(settingsBtn);

    await userEvent.click(screen.getByRole('button', { name: /xóa toàn bộ mật khẩu/i }));
    await userEvent.type(screen.getByPlaceholderText('Nhập CONFIRM'), 'CONFIRM');
    await userEvent.click(screen.getByRole('button', { name: /xóa tất cả/i }));

    await waitFor(() => {
      expect(invoke).toHaveBeenCalledWith('delete_all_entries');
    });

    await userEvent.click(screen.getByTitle('Quay lại'));

    await waitFor(() => {
      expect(screen.queryByText('GitHub Secret')).not.toBeInTheDocument();
      expect(screen.getByText('Không tìm thấy mục nào.')).toBeInTheDocument();
    });
  });
});

describe('Dashboard data safety', () => {
  const screenListeners = new Set<(e: { matches: boolean }) => void>();

  const makeEntry = (id: string, title: string, password: string) => ({
    id,
    title,
    username: `${title}-user`,
    password,
    url: '',
    notes: '',
    category: 'General',
    created_at: 1700000000,
    updated_at: 1700000000,
    is_favorite: false,
    password_history: [],
    custom_fields: [],
  });

  const openDashboard = (isMobile: boolean, commands: Record<string, () => Promise<unknown>>) => {
    screenListeners.clear();
    window.innerWidth = isMobile ? 500 : 1024;
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: isMobile,
      media: query,
      addEventListener: (_: string, listener: (e: { matches: boolean }) => void) => screenListeners.add(listener),
      removeEventListener: (_: string, listener: (e: { matches: boolean }) => void) => screenListeners.delete(listener),
    }));
    vi.mocked(invoke).mockImplementation((command) => commands[command]?.() ?? Promise.resolve());
    render(<Dashboard onLock={() => {}} />);
  };

  const editGitHubPassword = async () => {
    await userEvent.click(await screen.findByText('GitHub'));
    await userEvent.click(screen.getByRole('button', { name: 'Sửa' }));
    await userEvent.type(screen.getByDisplayValue('saved-pw'), '-unsaved');
  };

  it.each([
    ['desktop', false],
    ['mobile', true],
  ])('shows why the vault could not be read instead of an empty list on %s', async (_name, isMobile) => {
    openDashboard(isMobile, { get_all_entries: () => Promise.reject('Lỗi cơ sở dữ liệu: cột hỏng') });

    expect(await screen.findByRole('alert')).toHaveTextContent('Lỗi cơ sở dữ liệu: cột hỏng');
    expect(screen.queryByText('Không tìm thấy mục nào.')).not.toBeInTheDocument();
  });

  it('goes back to the saved password when an edit is cancelled', async () => {
    openDashboard(false, { get_all_entries: async () => [makeEntry('1', 'GitHub', 'saved-pw')] });
    await editGitHubPassword();

    await userEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    await userEvent.click(screen.getByTitle('Sao chép mật khẩu'));

    expect(invoke).toHaveBeenCalledWith('copy_to_clipboard', expect.objectContaining({ text: 'saved-pw' }));
  });

  it('keeps unsaved edits when the window shrinks to the mobile layout', async () => {
    openDashboard(false, { get_all_entries: async () => [makeEntry('1', 'GitHub', 'saved-pw')] });
    await editGitHubPassword();

    act(() => screenListeners.forEach((listener) => listener({ matches: true })));

    expect(screen.getByRole('navigation', { name: 'Mobile Navigation' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('saved-pw-unsaved')).toBeInTheDocument();
  });

  it('copies a password generated on mobile and leaves the viewed entry alone', async () => {
    openDashboard(true, { get_all_entries: async () => [makeEntry('1', 'GitHub', 'saved-pw')] });
    await userEvent.click(await screen.findByText('GitHub'));

    await userEvent.click(screen.getByRole('button', { name: 'Tạo Pass' }));
    const generated = (screen.getByRole('textbox') as HTMLInputElement).value;
    await userEvent.click(screen.getByRole('button', { name: 'Sử dụng' }));
    expect(invoke).toHaveBeenCalledWith('copy_to_clipboard', expect.objectContaining({ text: generated }));

    await userEvent.click(screen.getByTitle('Sao chép mật khẩu'));
    expect(invoke).toHaveBeenLastCalledWith('copy_to_clipboard', expect.objectContaining({ text: 'saved-pw' }));
  });

  it('hides the password again when another entry is opened', async () => {
    openDashboard(false, {
      get_all_entries: async () => [makeEntry('1', 'GitHub', 'first-pw'), makeEntry('2', 'GitLab', 'second-pw')],
    });
    await userEvent.click(await screen.findByText('GitHub'));
    await userEvent.click(screen.getByTitle('Hiện mật khẩu'));
    expect(document.body).toHaveTextContent('first-pw');

    await userEvent.click(screen.getByText('GitLab'));

    expect(document.body).not.toHaveTextContent('second-pw');
  });

  it('reports a failed delete instead of leaving the dialog open silently', async () => {
    openDashboard(false, {
      get_all_entries: async () => [makeEntry('1', 'GitHub', 'saved-pw')],
      delete_entry: () => Promise.reject('locked'),
    });
    await userEvent.click(await screen.findByText('GitHub'));
    await userEvent.click(screen.getByTitle('Xóa'));

    const dialog = screen.getByText('Xác nhận xóa').parentElement!;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Xóa' }));

    expect(await screen.findByText('Lỗi khi xóa')).toBeInTheDocument();
    expect(screen.queryByText('Xác nhận xóa')).not.toBeInTheDocument();
  });
});
