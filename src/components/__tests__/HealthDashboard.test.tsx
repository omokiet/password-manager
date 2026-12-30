import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import HealthDashboard from '../HealthDashboard';
import { PasswordEntry } from '../../types';

describe('HealthDashboard Component', () => {
  it('correctly calculates old entries using seconds timestamp', () => {
    const currentSeconds = Math.floor(Date.now() / 1000);
    const ninetyOneDaysInSeconds = 91 * 24 * 60 * 60;

    const entries: PasswordEntry[] = [
      {
        id: '1',
        title: 'Recent Entry',
        username: 'user1',
        password: 'StrongPassword123!',
        url: '',
        notes: '',
        category: 'Work',
        created_at: currentSeconds,
        updated_at: currentSeconds, // vừa cập nhật
      },
      {
        id: '2',
        title: 'Old Entry',
        username: 'user2',
        password: 'AnotherStrongPwd456!',
        url: '',
        notes: '',
        category: 'Personal',
        created_at: currentSeconds - ninetyOneDaysInSeconds,
        updated_at: currentSeconds - ninetyOneDaysInSeconds, // > 90 ngày
      },
    ];

    render(
      <HealthDashboard
        entries={entries}
        onBack={() => {}}
        onHome={() => {}}
      />
    );

    // Old entries counter should only be 1, not 2
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('Cũ (>90 ngày)')).toBeInTheDocument();
  });

  it('awards 100% score when all entries are fresh, strong, and unique', () => {
    const currentSeconds = Math.floor(Date.now() / 1000);
    const entries: PasswordEntry[] = [
      {
        id: '1',
        title: 'Entry 1',
        username: 'user1',
        password: 'SuperStrongPassword123!',
        url: '',
        notes: '',
        category: 'Work',
        created_at: currentSeconds,
        updated_at: currentSeconds,
      },
    ];

    render(
      <HealthDashboard
        entries={entries}
        onBack={() => {}}
        onHome={() => {}}
      />
    );

    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('Tuyệt vời!')).toBeInTheDocument();
  });

  it('ignores Object.prototype keys when detecting reused passwords', () => {
    const now = Math.floor(Date.now() / 1000);
    const entries: PasswordEntry[] = [
      {
        id: '1',
        title: 'Proto Single',
        username: 'u1',
        password: 'toString',
        url: '',
        notes: '',
        category: 'Work',
        created_at: now,
        updated_at: now,
        is_favorite: false,
        password_history: [],
      },
      {
        id: '2',
        title: 'Proto Dup 1',
        username: 'u2',
        password: 'constructor',
        url: '',
        notes: '',
        category: 'Work',
        created_at: now,
        updated_at: now,
        is_favorite: false,
        password_history: [],
      },
      {
        id: '3',
        title: 'Proto Dup 2',
        username: 'u3',
        password: 'constructor',
        url: '',
        notes: '',
        category: 'Work',
        created_at: now,
        updated_at: now,
        is_favorite: false,
        password_history: [],
      },
    ];

    render(<HealthDashboard entries={entries} onBack={() => {}} onHome={() => {}} />);

    const reusedHeading = screen.getByText('Mật khẩu bị trùng lặp (2)');
    const reusedCard = reusedHeading.parentElement!.parentElement!;
    expect(within(reusedCard).getByText('Proto Dup 1')).toBeInTheDocument();
    expect(within(reusedCard).getByText('Proto Dup 2')).toBeInTheDocument();
    expect(within(reusedCard).queryByText('Proto Single')).not.toBeInTheDocument();
  });

  it('lists old entries (>90 days) and lets user edit one', async () => {
    const currentSeconds = Math.floor(Date.now() / 1000);
    const oldSeconds = currentSeconds - 100 * 24 * 60 * 60;
    const onEdit = vi.fn();
    const entries: PasswordEntry[] = [
      {
        id: 'old-1',
        title: 'Legacy Bank',
        username: 'olduser',
        password: 'StrongPassword123!',
        url: '',
        notes: '',
        category: 'Finance',
        created_at: oldSeconds,
        updated_at: oldSeconds,
      },
    ];

    render(<HealthDashboard entries={entries} onBack={() => {}} onHome={() => {}} onEdit={onEdit} />);
    expect(screen.getByText('Mật khẩu cũ hơn 90 ngày (1)')).toBeInTheDocument();
    expect(screen.getByText('Legacy Bank')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Cập nhật' }).click();
    expect(onEdit).toHaveBeenCalledWith(entries[0]);
  });

  it('ages a password from its last change, not from the last edit of the entry', () => {
    const day = 24 * 60 * 60;
    const now = Math.floor(Date.now() / 1000);
    const base = { username: 'u', url: '', notes: '', category: 'Work', is_favorite: false };
    const entries: PasswordEntry[] = [
      {
        ...base,
        id: '1',
        title: 'Only notes edited today',
        password: 'StrongPassword123!',
        created_at: now - 100 * day,
        updated_at: now,
        password_history: [],
      },
      {
        ...base,
        id: '2',
        title: 'Password changed recently',
        password: 'AnotherStrongPwd456!',
        created_at: now - 400 * day,
        updated_at: now,
        password_history: [
          { old_password: 'first', changed_at: now - 200 * day },
          { old_password: 'second', changed_at: now - 5 * day },
        ],
      },
    ];

    render(<HealthDashboard entries={entries} onBack={() => {}} onHome={() => {}} />);

    expect(screen.getByText('Mật khẩu cũ hơn 90 ngày (1)')).toBeInTheDocument();
    expect(screen.getByText('Only notes edited today')).toBeInTheDocument();
    expect(screen.getByText(/100 ngày trước/)).toBeInTheDocument();
    expect(screen.queryByText('Password changed recently')).not.toBeInTheDocument();
  });
});

