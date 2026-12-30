import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import CommandPalette from '../CommandPalette';
import { PasswordEntry } from '../../types';

const sampleEntries: PasswordEntry[] = [
  {
    id: 'e1',
    title: 'Ngân hàng Vietcombank',
    username: 'nguyenvana@gmail.com',
    password: 'SecretBankPassword999!',
    url: 'https://vcb.com.vn',
    notes: 'Tài khoản chính',
    category: 'Tài chính',
    created_at: 1000,
    updated_at: 2000,
    is_favorite: true,
    password_history: [],
    custom_fields: [],
  },
  {
    id: 'e2',
    title: 'GitHub',
    username: 'octocat',
    password: 'UniqueGitHubTokenSecret!',
    url: 'https://github.com',
    notes: '',
    category: 'Work',
    created_at: 1000,
    updated_at: 1500,
    is_favorite: false,
    password_history: [],
    custom_fields: [],
  },
];

describe('CommandPalette', () => {
  it('filters entries accent-insensitively and excludes password values from search', async () => {
    const onSelectEntry = vi.fn();
    const onCopyPassword = vi.fn();
    const onAction = vi.fn();
    const onClose = vi.fn();

    render(
      <CommandPalette
        entries={sampleEntries}
        onSelectEntry={onSelectEntry}
        onCopyPassword={onCopyPassword}
        onAction={onAction}
        onClose={onClose}
      />,
    );

    const input = screen.getByPlaceholderText(/Tìm tài khoản/i);
    await userEvent.type(input, 'ngan hang');
    expect(screen.getByText('Ngân hàng Vietcombank')).toBeInTheDocument();
    expect(screen.queryByText('GitHub')).not.toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, 'SecretBankPassword999');
    expect(screen.queryByText('Ngân hàng Vietcombank')).not.toBeInTheDocument();
  });

  it('selects entry on Enter and closes on Escape', async () => {
    const onSelectEntry = vi.fn();
    const onClose = vi.fn();

    render(
      <CommandPalette
        entries={sampleEntries}
        onSelectEntry={onSelectEntry}
        onCopyPassword={vi.fn()}
        onAction={vi.fn()}
        onClose={onClose}
      />,
    );

    const input = screen.getByPlaceholderText(/Tìm tài khoản/i);
    await userEvent.type(input, 'github{enter}');
    expect(onSelectEntry).toHaveBeenCalledWith(sampleEntries[1]);
    expect(onClose).toHaveBeenCalledTimes(1);

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
