import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useVault } from '../useVault';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}));

describe('useVault', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(invoke).mockImplementation(async (cmd) => {
      if (cmd === 'get_all_entries') return [];
      return undefined;
    });
    Object.assign(navigator, {
      clipboard: {
        writeText: vi.fn().mockResolvedValue(undefined),
        readText: vi.fn().mockResolvedValue('secret'),
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancels pending clipboard clear and toast timers when vault locks', async () => {
    const onLock = vi.fn();
    const { result } = renderHook(() => useVault({ onLock }));

    await act(async () => {
      await result.current.copyToClipboard('secret');
    });
    expect(result.current.toast).toBe('Đã copy vào clipboard');

    await act(async () => {
      await result.current.handleLock();
    });
    expect(onLock).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(31000);
    });
    expect(navigator.clipboard.readText).not.toHaveBeenCalled();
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
});
