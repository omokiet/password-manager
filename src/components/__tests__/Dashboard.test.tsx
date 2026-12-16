import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import Dashboard from '../Dashboard';

// Mock Tauri invoke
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
