import { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { PasswordEntry, CustomField, CustomFieldType } from '../../types';
import {
  buildCategoryGroups,
  canonicalizeCategory,
  foldSearchText,
  normalizeCategoryKey,
  CategoryGroup,
} from '../../utils/category';

export const CLIPBOARD_TIMEOUT_MS = 30000;

export const emptyEntry: PasswordEntry = {
  id: '',
  title: '',
  username: '',
  password: '',
  url: '',
  notes: '',
  category: 'General',
  created_at: 0,
  updated_at: 0,
  is_favorite: false,
  password_history: [],
  custom_fields: [],
};

interface UseVaultOptions {
  onLock: (notice?: string) => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function matchesEntrySearch(entry: PasswordEntry, query: string): boolean {
  const foldedQuery = foldSearchText(query);
  if (!foldedQuery) return true;

  const searchableParts = [
    entry.title,
    entry.username,
    entry.url,
    entry.notes,
    entry.category,
  ];

  if (entry.custom_fields) {
    for (const field of entry.custom_fields) {
      if (field.field_type === 'Password') continue;
      searchableParts.push(field.label, field.value);
    }
  }

  return searchableParts.some((part) => foldSearchText(part).includes(foldedQuery));
}

export function useVault({ onLock }: UseVaultOptions) {
  const [entries, setEntries] = useState<PasswordEntry[]>([]);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<PasswordEntry | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [toast, setToast] = useState('');
  const [clipboardExpiresAt, setClipboardExpiresAt] = useState<number | null>(null);
  const [showHistoryIdx, setShowHistoryIdx] = useState<number | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showCustomPasswords, setShowCustomPasswords] = useState<Record<string, boolean>>({});
  const [qrModalConfig, setQrModalConfig] = useState<{
    isOpen: boolean;
    mode: 'export' | 'import';
    entry?: PasswordEntry | null;
  } | null>(null);
  const [viewHistory, setViewHistory] = useState<('vault' | 'settings' | 'health' | 'guide')[]>(['vault']);
  const viewMode = viewHistory[viewHistory.length - 1];
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (clipboardTimerRef.current) {
      clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setClipboardExpiresAt(null);
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen('clipboard-clear-failed', () => {
      showToast('Cảnh báo: OS chặn xóa clipboard');
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // Mật khẩu đang hiện không được lộ sang mục khác; layout effect để không nháy một khung hình.
  useLayoutEffect(() => {
    setShowPassword(false);
    setShowHistoryIdx(null);
  }, [selectedEntry?.id]);

  const navigateTo = (view: 'vault' | 'settings' | 'health' | 'guide') => {
    if (viewMode === view) return;
    if (view === 'vault') {
      setViewHistory(['vault']);
    } else {
      setViewHistory((prev) => [...prev, view]);
    }
  };

  const goBack = () => {
    setViewHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : ['vault']));
  };

  const goHome = () => {
    setViewHistory(['vault']);
  };

  const loadEntries = async () => {
    try {
      const data: PasswordEntry[] = await invoke('get_all_entries');
      setEntries(data);
      setLoadError('');
    } catch (e) {
      console.error('Failed to load entries:', e);
      setLoadError(String(e));
    }
  };

  const clearVaultState = async () => {
    setEntries([]);
    setSelectedEntry(null);
    setIsEditing(false);
    setSelectedCategory(null);
    setOnlyFavorites(false);
    setShowCommandPalette(false);
    setSearch('');
    setDeleteConfirmId(null);
    setQrModalConfig(null);
    setShowHistoryIdx(null);
    setShowCustomPasswords({});
    await loadEntries();
  };

  useEffect(() => {
    loadEntries();
  }, []);

  const categoryGroups: CategoryGroup[] = useMemo(() => buildCategoryGroups(entries), [entries]);
  const categories = useMemo(() => categoryGroups.map((g) => g.label), [categoryGroups]);

  useEffect(() => {
    if (selectedCategory && !categoryGroups.some((g) => g.key === selectedCategory)) {
      setSelectedCategory(null);
    }
  }, [selectedCategory, categoryGroups]);

  // Auto-lock sau 5 phút không tương tác chuột/bàn phím
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;

    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        handleLock();
      }, 300000);
    };

    resetTimer();
    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart'];
    events.forEach((e) => document.addEventListener(e, resetTimer));

    return () => {
      clearTimeout(timeoutId);
      events.forEach((e) => document.removeEventListener(e, resetTimer));
    };
  }, []);

  const handleLock = async () => {
    clearTimers();
    try {
      await invoke('lock_vault');
      onLock();
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntry) return;

    const normalizedEntry: PasswordEntry = {
      ...selectedEntry,
      category: canonicalizeCategory(selectedEntry.category, categoryGroups),
    };

    try {
      if (normalizedEntry.id) {
        const updated = await invoke<PasswordEntry>('update_entry', { entry: normalizedEntry });
        setSelectedEntry(updated);
      } else {
        const saved = await invoke<PasswordEntry>('add_entry', { entry: normalizedEntry });
        setSelectedEntry(saved);
      }
      setIsEditing(false);
      await loadEntries();
      showToast('Lưu thành công');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi lưu');
    }
  };

  const handleDelete = async (id: string) => {
    setDeleteConfirmId(null);
    try {
      await invoke('delete_entry', { id });
      setSelectedEntry(null);
      setIsEditing(false);
      await loadEntries();
      showToast('Đã xóa mục');
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi xóa');
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast('');
    }, 3000);
  };

  const copyToClipboard = async (text: string) => {
    try {
      await invoke('copy_to_clipboard', { text, clearAfterMs: CLIPBOARD_TIMEOUT_MS });
      showToast('Đã copy vào clipboard');
      setClipboardExpiresAt(Date.now() + CLIPBOARD_TIMEOUT_MS);
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = setTimeout(() => {
        clipboardTimerRef.current = null;
        setClipboardExpiresAt(null);
      }, CLIPBOARD_TIMEOUT_MS);
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi copy');
    }
  };

  const handleGeneratedPassword = (password: string) => {
    if (isEditing && selectedEntry) setSelectedEntry({ ...selectedEntry, password });
    else copyToClipboard(password);
  };

  const handleAddCustomField = (type: CustomFieldType) => {
    if (!selectedEntry) return;
    const newField: CustomField = {
      id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
      label: 'Trường mới',
      value: '',
      field_type: type,
    };
    setSelectedEntry({
      ...selectedEntry,
      custom_fields: [...(selectedEntry.custom_fields || []), newField],
    });
  };

  const handleUpdateCustomField = (index: number, updates: Partial<CustomField>) => {
    if (!selectedEntry || !selectedEntry.custom_fields) return;
    const newFields = [...selectedEntry.custom_fields];
    newFields[index] = { ...newFields[index], ...updates };
    setSelectedEntry({ ...selectedEntry, custom_fields: newFields });
  };

  const handleRemoveCustomField = (index: number) => {
    if (!selectedEntry || !selectedEntry.custom_fields) return;
    const newFields = [...selectedEntry.custom_fields];
    newFields.splice(index, 1);
    setSelectedEntry({ ...selectedEntry, custom_fields: newFields });
  };

  const handleImportFile = async (index: number) => {
    try {
      const contents = await invoke<string | null>('read_file_content');
      if (contents !== null) {
        handleUpdateCustomField(
          index,
          contents.includes('\n') ? { value: contents, field_type: 'Multiline' } : { value: contents },
        );
        showToast('Đã import file');
      }
    } catch (err) {
      console.error(err);
      showToast('Lỗi khi đọc file');
    }
  };

  const handleImportEntry = async (imported: Partial<PasswordEntry>) => {
    await invoke('add_entry', {
      entry: {
        ...emptyEntry,
        ...imported,
        category: canonicalizeCategory(imported.category ?? 'General', categoryGroups),
        id: '',
        is_favorite: false,
        password_history: [],
        custom_fields: [],
        created_at: 0,
        updated_at: 0,
      },
    });
    await loadEntries();
  };

  const toggleCustomPassword = (id: string) => {
    setShowCustomPasswords((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleAddNew = () => {
    const activeGroup = selectedCategory
      ? categoryGroups.find((g) => g.key === selectedCategory)
      : undefined;
    goHome();
    setSelectedEntry({ ...emptyEntry, category: activeGroup?.label || 'General' });
    setIsEditing(true);
  };

  const filtered = useMemo(
    () =>
      entries
        .filter((e) => {
          const matchSearch = matchesEntrySearch(e, search);
          const matchCategory = selectedCategory
            ? normalizeCategoryKey(e.category) === selectedCategory
            : true;
          const matchFavorite = onlyFavorites ? e.is_favorite : true;
          return matchSearch && matchCategory && matchFavorite;
        })
        .sort((a, b) => {
          if (a.is_favorite && !b.is_favorite) return -1;
          if (!a.is_favorite && b.is_favorite) return 1;
          return b.created_at - a.created_at;
        }),
    [entries, search, selectedCategory, onlyFavorites],
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const modalBlocking = Boolean(showGenerator || qrModalConfig?.isOpen || deleteConfirmId);

      if (mod && !e.shiftKey && key === 'k') {
        if (modalBlocking) return;
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }

      if (showCommandPalette || modalBlocking || isEditableTarget(e.target)) return;

      if (mod && !e.shiftKey && key === 'n') {
        e.preventDefault();
        handleAddNew();
        return;
      }

      if (mod && !e.shiftKey && key === 'l') {
        e.preventDefault();
        handleLock();
        return;
      }

      if (mod && e.shiftKey && key === 'c') {
        if (selectedEntry && !isEditing && viewMode === 'vault' && selectedEntry.username) {
          e.preventDefault();
          copyToClipboard(selectedEntry.username);
        }
        return;
      }

      if (mod && !e.shiftKey && key === 'c') {
        if (window.getSelection()?.toString()) return;
        if (selectedEntry && !isEditing && viewMode === 'vault') {
          e.preventDefault();
          copyToClipboard(selectedEntry.password);
        }
        return;
      }

      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !isEditing && viewMode === 'vault' && filtered.length > 0) {
        e.preventDefault();
        const currentIdx = selectedEntry ? filtered.findIndex((item) => item.id === selectedEntry.id) : -1;
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          currentIdx === -1
            ? delta > 0
              ? 0
              : filtered.length - 1
            : (currentIdx + delta + filtered.length) % filtered.length;
        setSelectedEntry(filtered[nextIdx]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedEntry,
    isEditing,
    viewMode,
    filtered,
    showGenerator,
    qrModalConfig,
    deleteConfirmId,
    showCommandPalette,
    selectedCategory,
    categoryGroups,
  ]);

  return {
    entries,
    loadError,
    search,
    setSearch,
    selectedEntry,
    setSelectedEntry,
    isEditing,
    setIsEditing,
    showGenerator,
    setShowGenerator,
    showCommandPalette,
    setShowCommandPalette,
    toast,
    showToast,
    clipboardExpiresAt,
    clipboardDurationMs: CLIPBOARD_TIMEOUT_MS,
    showHistoryIdx,
    setShowHistoryIdx,
    showPassword,
    setShowPassword,
    showCustomPasswords,
    qrModalConfig,
    setQrModalConfig,
    viewMode,
    navigateTo,
    goBack,
    goHome,
    selectedCategory,
    setSelectedCategory,
    onlyFavorites,
    setOnlyFavorites,
    deleteConfirmId,
    setDeleteConfirmId,
    categoryGroups,
    categories,
    filtered,
    loadEntries,
    clearVaultState,
    handleLock,
    handleSave,
    handleDelete,
    copyToClipboard,
    handleGeneratedPassword,
    handleAddCustomField,
    handleUpdateCustomField,
    handleRemoveCustomField,
    handleImportFile,
    handleImportEntry,
    toggleCustomPassword,
    handleAddNew,
  };
}
