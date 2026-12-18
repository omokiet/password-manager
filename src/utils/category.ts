import { PasswordEntry } from '../types';

export interface CategoryGroup {
  key: string;
  label: string;
  count: number;
}

export const PRESET_CATEGORIES = ['Công việc', 'Cá nhân', 'Tài chính', 'Mạng xã hội'] as const;

export function normalizeCategoryKey(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi-VN');
}

export function foldSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLocaleLowerCase('en-US')
    .trim();
}

function hasUppercase(value: string): boolean {
  return value !== value.toLocaleLowerCase('vi-VN');
}

function pickCanonicalLabel(counts: Map<string, number>): string {
  let bestLabel = '';
  let bestCount = -1;

  for (const [label, count] of counts.entries()) {
    const betterCount = count > bestCount;
    const tieWithBetterCase =
      count === bestCount && hasUppercase(label) && !hasUppercase(bestLabel);
    if (betterCount || tieWithBetterCase) {
      bestLabel = label;
      bestCount = count;
    }
  }

  return bestLabel;
}

export function buildCategoryGroups(entries: PasswordEntry[]): CategoryGroup[] {
  const grouped = new Map<string, Map<string, number>>();

  for (const entry of entries) {
    const cleaned = entry.category.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;

    const key = normalizeCategoryKey(cleaned);
    let variantCounts = grouped.get(key);
    if (!variantCounts) {
      variantCounts = new Map<string, number>();
      grouped.set(key, variantCounts);
    }
    variantCounts.set(cleaned, (variantCounts.get(cleaned) ?? 0) + 1);
  }

  return Array.from(grouped.entries())
    .map(([key, variantCounts]) => {
      let total = 0;
      for (const c of variantCounts.values()) total += c;
      return {
        key,
        label: pickCanonicalLabel(variantCounts),
        count: total,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'vi-VN'));
}

export function findMatchingCategoryGroup(
  raw: string,
  existingGroups: CategoryGroup[],
): CategoryGroup | undefined {
  const key = normalizeCategoryKey(raw);
  if (!key) return undefined;
  return existingGroups.find((g) => g.key === key);
}

export function canonicalizeCategory(raw: string, existingGroups: CategoryGroup[]): string {
  const cleaned = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'General';

  const existing = findMatchingCategoryGroup(cleaned, existingGroups);
  if (existing) return existing.label;

  // Preserve intentional casing like "iCloud" or "AWS"; capitalize only all-lowercase input.
  if (cleaned === cleaned.toLocaleLowerCase('vi-VN')) {
    return cleaned.charAt(0).toLocaleUpperCase('vi-VN') + cleaned.slice(1);
  }

  return cleaned;
}
