import { PasswordEntry } from '../types';
import { getPasswordStrength } from './passwordStrength';

const OLD_PASSWORD_DAYS = 90;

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

// updated_at also moves when only the notes change, so age counts from the last password change.
export function getPasswordAgeDays(entry: PasswordEntry, nowMs = Date.now()): number {
  const lastChange = entry.password_history?.[entry.password_history.length - 1];
  const changedAt = lastChange?.changed_at ?? entry.created_at;
  const changedAtMs = changedAt > 1e11 ? changedAt : changedAt * 1000;
  return Math.max(0, Math.floor((nowMs - changedAtMs) / (24 * 60 * 60 * 1000)));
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

  const oldEntries = entries.filter((e) => getPasswordAgeDays(e, nowMs) >= OLD_PASSWORD_DAYS);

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
