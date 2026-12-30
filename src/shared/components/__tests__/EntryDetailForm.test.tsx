import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import EntryDetailForm from '../EntryDetailForm';
import { useVault } from '../../hooks/useVault';

function createVaultMock(overrides: Partial<ReturnType<typeof useVault>> = {}): ReturnType<typeof useVault> {
  return {
    entries: [],
    loadError: '',
    search: '',
    setSearch: vi.fn(),
    selectedEntry: {
      id: 'e1',
      title: 'SSH',
      username: 'root',
      password: 'pw',
      url: '',
      notes: '',
      category: 'Work',
      created_at: 1,
      updated_at: 1,
      is_favorite: false,
      password_history: [],
      custom_fields: [
        { id: 'cf1', label: 'Recovery', value: 'code1\ncode2', field_type: 'Multiline' },
      ],
    },
    setSelectedEntry: vi.fn(),
    isEditing: true,
    setIsEditing: vi.fn(),
    showGenerator: false,
    setShowGenerator: vi.fn(),
    showCommandPalette: false,
    setShowCommandPalette: vi.fn(),
    toast: '',
    showToast: vi.fn(),
    clipboardExpiresAt: null,
    clipboardDurationMs: 30000,
    showHistoryIdx: null,
    setShowHistoryIdx: vi.fn(),
    showPassword: false,
    setShowPassword: vi.fn(),
    showCustomPasswords: {},
    qrModalConfig: null,
    setQrModalConfig: vi.fn(),
    viewMode: 'vault',
    navigateTo: vi.fn(),
    goBack: vi.fn(),
    goHome: vi.fn(),
    selectedCategory: null,
    setSelectedCategory: vi.fn(),
    onlyFavorites: false,
    setOnlyFavorites: vi.fn(),
    deleteConfirmId: null,
    setDeleteConfirmId: vi.fn(),
    categoryGroups: [{ key: 'work', label: 'Work', count: 1 }],
    categories: ['Work'],
    filtered: [],
    loadEntries: vi.fn(),
    clearVaultState: vi.fn(),
    handleLock: vi.fn(),
    handleSave: vi.fn((e) => e.preventDefault()),
    handleDelete: vi.fn(),
    copyToClipboard: vi.fn(),
    handleGeneratedPassword: vi.fn(),
    handleAddCustomField: vi.fn(),
    handleUpdateCustomField: vi.fn(),
    handleRemoveCustomField: vi.fn(),
    handleImportFile: vi.fn(),
    handleImportEntry: vi.fn(),
    toggleCustomPassword: vi.fn(),
    handleAddNew: vi.fn(),
    ...overrides,
  };
}

describe('EntryDetailForm', () => {
  it('renders textarea for Multiline field and exposes add Multiline & import buttons in edit mode', async () => {
    const handleAddCustomField = vi.fn();
    const handleImportFile = vi.fn();
    render(<EntryDetailForm vault={createVaultMock({ handleAddCustomField, handleImportFile })} />);

    const textarea = screen.getByPlaceholderText('Giá trị nhiều dòng') as HTMLTextAreaElement;
    expect(textarea.tagName).toBe('TEXTAREA');
    expect(textarea.value).toBe('code1\ncode2');

    await userEvent.click(screen.getByRole('button', { name: /nhiều dòng/i }));
    expect(handleAddCustomField).toHaveBeenCalledWith('Multiline');

    await userEvent.click(screen.getByRole('button', { name: 'Nhập từ tệp' }));
    expect(handleImportFile).toHaveBeenCalledWith(0);
  });

  it('preserves whitespace-pre-wrap for Multiline values in view mode', () => {
    render(<EntryDetailForm vault={createVaultMock({ isEditing: false })} />);
    const valueEl = screen.getByText(/code1/);
    expect(valueEl).toHaveClass('whitespace-pre-wrap');
    expect(screen.queryByRole('button', { name: 'Nhập từ tệp' })).not.toBeInTheDocument();
  });

  it('shows merge hint for case-mismatched category, strength bar, color-coded password, and safe URL handling', async () => {
    const copyToClipboard = vi.fn();
    const setSelectedEntry = vi.fn();

    const { rerender } = render(
      <EntryDetailForm
        vault={createVaultMock({
          isEditing: true,
          setSelectedEntry,
          selectedEntry: {
            id: 'e1',
            title: 'Work App',
            username: 'u',
            password: 'Ab1!LongStrongPassword',
            url: 'javascript:alert(1)',
            notes: '',
            category: 'work',
            created_at: 1,
            updated_at: 1,
            is_favorite: false,
            password_history: [{ old_password: 'old1', changed_at: 1700000000 }],
            custom_fields: [],
          },
        })}
      />,
    );

    expect(screen.getByLabelText('Độ mạnh mật khẩu')).toBeInTheDocument();
    expect(screen.getByText(/Sẽ gộp vào danh mục có sẵn: "Work"/)).toBeInTheDocument();

    rerender(
      <EntryDetailForm
        vault={createVaultMock({
          isEditing: false,
          showPassword: true,
          copyToClipboard,
          selectedEntry: {
            id: 'e1',
            title: 'Work App',
            username: 'u',
            password: 'Ab1!',
            url: 'javascript:alert(1)',
            notes: '',
            category: 'Work',
            created_at: 1,
            updated_at: 1,
            is_favorite: false,
            password_history: [{ old_password: 'old1', changed_at: 1700000000 }],
            custom_fields: [],
          },
        })}
      />,
    );

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('1')).toHaveClass('text-sky-400');
    expect(screen.getByText('!')).toHaveClass('text-amber-400');

    await userEvent.click(screen.getByRole('button', { name: 'Sao chép mật khẩu cũ' }));
    expect(copyToClipboard).toHaveBeenCalledWith('old1');
  });
});
