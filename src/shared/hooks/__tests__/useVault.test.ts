import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useVault } from '../useVault';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
}));

describe('useVault', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd === 'get_all_entries') return [];
      return undefined;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('hands the 30s clipboard clearing to the backend, where locking cannot cancel it', async () => {
    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));

    await act(async () => {
      await result.current.copyToClipboard('secret');
    });

    expect(invoke).toHaveBeenCalledWith('copy_to_clipboard', { text: 'secret', clearAfterMs: 30000 });
    expect(result.current.toast).toBe('Đã copy vào clipboard');
    expect(result.current.clipboardExpiresAt).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(30000);
    });
    expect(result.current.clipboardExpiresAt).toBeNull();
  });

  it('says so when copying fails, so the user does not paste stale content', async () => {
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd === 'copy_to_clipboard') throw 'clipboard busy';
      return [];
    });
    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));

    await act(async () => {
      await result.current.copyToClipboard('secret');
    });

    expect(result.current.toast).toBe('Lỗi khi copy');
    expect(result.current.clipboardExpiresAt).toBeNull();
  });

  it('warns when the backend reports that clearing the clipboard failed', async () => {
    let onClearFailed: (() => void) | undefined;
    vi.mocked(listen).mockImplementationOnce(async (event, handler) => {
      if (event === 'clipboard-clear-failed') onClearFailed = () => handler({} as any);
      return () => {};
    });
    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));
    await act(async () => {});

    act(() => {
      onClearFailed?.();
    });

    expect(result.current.toast).toBe('Cảnh báo: OS chặn xóa clipboard');
  });

  it('resets toast timer when showToast is called consecutively', () => {
    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));

    act(() => {
      result.current.showToast('First');
      vi.advanceTimersByTime(2000);
      result.current.showToast('Second');
      vi.advanceTimersByTime(2000);
    });
    expect(result.current.toast).toBe('Second');

    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(result.current.toast).toBe('');
  });

  it('upgrades custom field to Multiline when importing multiline file', async () => {
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd === 'get_all_entries') return [];
      if (cmd === 'read_file_content') return 'line1\nline2';
      return undefined;
    });

    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));
    act(() => {
      result.current.handleAddNew();
    });
    act(() => {
      result.current.handleAddCustomField('Text');
    });

    await act(async () => {
      await result.current.handleImportFile(0);
    });

    expect(result.current.selectedEntry?.custom_fields?.[0].value).toBe('line1\nline2');
    expect(result.current.selectedEntry?.custom_fields?.[0].field_type).toBe('Multiline');
  });

  it('imports QR entry via add_entry and refreshes list', async () => {
    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));
    await act(async () => {
      await result.current.handleImportEntry({ title: 'QR Account', password: 'pw' });
    });
    expect(invoke).toHaveBeenCalledWith('add_entry', expect.objectContaining({
      entry: expect.objectContaining({ title: 'QR Account', password: 'pw', id: '' }),
    }));
  });

  it('normalizes categories case-insensitively, canonicalizes on save, and resets orphan filter', async () => {
    let dbEntries = [
      {
        id: '1',
        title: 'Repo',
        username: 'dev',
        password: 'SecretValue123!',
        url: 'https://git.local',
        notes: 'ghi chú nội bộ',
        category: 'Work',
        created_at: 100,
        updated_at: 100,
        is_favorite: false,
        password_history: [],
        custom_fields: [{ id: 'cf-secret', label: 'PIN', value: 'HiddenPin999', field_type: 'Password' }],
      },
      {
        id: '2',
        title: 'Mail',
        username: 'me@mail.com',
        password: 'AnotherSecret456!',
        url: '',
        notes: '',
        category: ' work ',
        created_at: 101,
        updated_at: 101,
        is_favorite: false,
        password_history: [],
        custom_fields: [],
      },
    ];

    vi.mocked(invoke).mockImplementation(async (cmd, args: any) => {
      if (cmd === 'get_all_entries') return [...dbEntries];
      if (cmd === 'add_entry') {
        const added = { ...args.entry, id: '3', created_at: 102, updated_at: 102 };
        dbEntries = [...dbEntries, added];
        return added;
      }
      if (cmd === 'delete_entry') {
        dbEntries = dbEntries.filter((e) => e.id !== args.id);
        return undefined;
      }
      return undefined;
    });

    const { result } = renderHook(() => useVault({ onLock: vi.fn() }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.categoryGroups).toEqual([{ key: 'work', label: 'Work', count: 2 }]);

    act(() => {
      result.current.setSelectedCategory('work');
    });
    expect(result.current.filtered).toHaveLength(2);

    act(() => {
      result.current.setSelectedCategory(null);
      result.current.setSearch('noi bo');
    });
    expect(result.current.filtered.map((e) => e.id)).toEqual(['1']);

    act(() => {
      result.current.setSearch('HiddenPin999');
    });
    expect(result.current.filtered).toHaveLength(0);

    act(() => {
      result.current.setSearch('SecretValue123');
    });
    expect(result.current.filtered).toHaveLength(0);

    act(() => {
      result.current.setSearch('');
      result.current.handleAddNew();
    });
    act(() => {
      result.current.setSelectedEntry({
        ...result.current.selectedEntry!,
        title: 'Jira',
        password: 'pw',
        category: 'work',
      });
    });
    await act(async () => {
      await result.current.handleSave({ preventDefault: vi.fn() } as any);
    });
    expect(invoke).toHaveBeenCalledWith(
      'add_entry',
      expect.objectContaining({ entry: expect.objectContaining({ category: 'Work' }) }),
    );

    // Selecting a category and deleting all its entries resets orphan selectedCategory
    act(() => {
      result.current.setSelectedCategory('work');
    });
    expect(result.current.selectedCategory).toBe('work');

    await act(async () => {
      await result.current.handleDelete('1');
      await result.current.handleDelete('2');
      await result.current.handleDelete('3');
    });
    expect(result.current.selectedCategory).toBeNull();
  });
});
