import { describe, it, expect } from 'vitest';
import {
  buildCategoryGroups,
  canonicalizeCategory,
  foldSearchText,
  normalizeCategoryKey,
} from '../category';
import { PasswordEntry } from '../../types';

function makeEntry(id: string, category: string): PasswordEntry {
  return {
    id,
    title: `Title ${id}`,
    username: 'user',
    password: 'StrongPassword123!',
    url: '',
    notes: '',
    category,
    created_at: 1000,
    updated_at: 1000,
    is_favorite: false,
    password_history: [],
    custom_fields: [],
  };
}

describe('category utils', () => {
  it('normalizes casing, whitespace, and Unicode NFC/NFD', () => {
    const nfc = 'Công   việc'.normalize('NFC');
    const nfd = 'công việc'.normalize('NFD');
    expect(normalizeCategoryKey(nfc)).toBe(normalizeCategoryKey(nfd));
    expect(normalizeCategoryKey('  WORK  ')).toBe('work');
  });

  it('folds Vietnamese diacritics for search', () => {
    expect(foldSearchText('Ngân hàng Điện tử')).toBe('ngan hang dien tu');
    expect(foldSearchText('Đổi mật khẩu')).toBe('doi mat khau');
  });

  it('groups categories case-insensitively and picks canonical label', () => {
    const entries = [
      makeEntry('1', 'work'),
      makeEntry('2', 'Work'),
      makeEntry('3', ' WORK '),
      makeEntry('4', 'Work'),
      makeEntry('5', 'personal'),
    ];

    const groups = buildCategoryGroups(entries);
    expect(groups).toEqual([
      { key: 'work', label: 'Work', count: 4 },
      { key: 'personal', label: 'personal', count: 1 },
    ]);
  });

  it('canonicalizes category against existing groups and preserves intentional casing', () => {
    const existing = [{ key: 'work', label: 'Work', count: 2 }];

    expect(canonicalizeCategory('  work ', existing)).toBe('Work');
    expect(canonicalizeCategory('tài chính', existing)).toBe('Tài chính');
    expect(canonicalizeCategory('iCloud', existing)).toBe('iCloud');
    expect(canonicalizeCategory('AWS', existing)).toBe('AWS');
    expect(canonicalizeCategory('   ', existing)).toBe('General');
  });
});
