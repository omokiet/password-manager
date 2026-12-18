import { PasswordEntry } from '../types';
import { getPasswordStrength } from './passwordStrength';

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export interface ReusedPasswordGroup {
  groupIndex: number;
  entries: PasswordEntry[];
}

export interface VaultHealthSummary {
  score: number;
  weakEntries: PasswordEntry[];
  reusedEntries: PasswordEntry[];
  reusedGroups: ReusedPasswordGroup[];
  oldEntries: PasswordEntry[];
  issueEntryIds: Set<string>;
}

export function getEntryAgeDays(updatedAt: number, nowMs = Date.now()): number {
  const updatedAtMs = updatedAt > 1e11 ? updatedAt : updatedAt * 1000;
  return Math.max(0, Math.floor((nowMs - updatedAtMs) / (24 * 60 * 60 * 1000)));
}

export function analyzeVaultHealth(entries: PasswordEntry[], nowMs = Date.now()): VaultHealthSummary {
  const weakEntries = entries.filter((e) => getPasswordStrength(e.password) < 3);

  const byPassword = new Map<string, PasswordEntry[]>();
  for (const entry of entries) {
    const group = byPassword.get(entry.password);
    if (group) {
      group.push(entry);
    } else {
      byPassword.set(entry.password, [entry]);
    }
  }

  const reusedGroups: ReusedPasswordGroup[] = [];
  const reusedEntries: PasswordEntry[] = [];
  let groupIndex = 1;
  for (const group of byPassword.values()) {
    if (group.length > 1) {
      reusedGroups.push({ groupIndex: groupIndex++, entries: group });
      reusedEntries.push(...group);
    }
  }

  const oldEntries = entries.filter((e) => {
    const updatedAtMs = e.updated_at > 1e11 ? e.updated_at : e.updated_at * 1000;
    return nowMs - updatedAtMs > NINETY_DAYS_MS;
  });

  const score =
    entries.length === 0
      ? 100
      : Math.max(
          0,
          Math.round(
            100 -
              (weakEntries.length / entries.length) * 40 -
              (reusedEntries.length / entries.length) * 40 -
              (oldEntries.length / entries.length) * 20,
          ),
        );

  const issueEntryIds = new Set<string>();
  for (const e of weakEntries) issueEntryIds.add(e.id);
  for (const e of reusedEntries) issueEntryIds.add(e.id);

  return {
    score,
    weakEntries,
    reusedEntries,
    reusedGroups,
    oldEntries,
    issueEntryIds,
  };
}
