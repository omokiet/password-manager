export interface EntryAvatar {
  initials: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export interface PasswordToken {
  char: string;
  kind: 'letter' | 'digit' | 'symbol';
}

export interface StrengthMeta {
  label: string;
  barClass: string;
  textClass: string;
  segments: number;
}

const AVATAR_PALETTES = [
  { bgClass: 'bg-sky-500/15', textClass: 'text-sky-300', borderClass: 'border-sky-500/25' },
  { bgClass: 'bg-emerald-500/15', textClass: 'text-emerald-300', borderClass: 'border-emerald-500/25' },
  { bgClass: 'bg-violet-500/15', textClass: 'text-violet-300', borderClass: 'border-violet-500/25' },
  { bgClass: 'bg-amber-500/15', textClass: 'text-amber-300', borderClass: 'border-amber-500/25' },
  { bgClass: 'bg-rose-500/15', textClass: 'text-rose-300', borderClass: 'border-rose-500/25' },
  { bgClass: 'bg-cyan-500/15', textClass: 'text-cyan-300', borderClass: 'border-cyan-500/25' },
  { bgClass: 'bg-indigo-500/15', textClass: 'text-indigo-300', borderClass: 'border-indigo-500/25' },
  { bgClass: 'bg-teal-500/15', textClass: 'text-teal-300', borderClass: 'border-teal-500/25' },
] as const;

function extractSeed(title: string, url?: string): string {
  if (url) {
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      if (host) return host;
    } catch {
      // Fall back to title when URL is incomplete or non-standard.
    }
  }
  return title.trim() || 'Vault';
}

export function getEntryAvatar(title: string, url?: string): EntryAvatar {
  const cleanTitle = title.trim();
  const words = cleanTitle.split(/\s+/).filter(Boolean);
  let initials = '?';
  if (words.length >= 2) {
    initials = (words[0][0] + words[1][0]).toUpperCase();
  } else if (words.length === 1) {
    initials = words[0].slice(0, 2).toUpperCase();
  }

  const seed = extractSeed(cleanTitle, url).toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const palette = AVATAR_PALETTES[hash % AVATAR_PALETTES.length];

  return {
    initials,
    ...palette,
  };
}

export function tokenizePassword(password: string): PasswordToken[] {
  return Array.from(password).map((char) => {
    if (/[0-9]/.test(char)) return { char, kind: 'digit' };
    if (/\p{L}/u.test(char)) return { char, kind: 'letter' };
    return { char, kind: 'symbol' };
  });
}

export function getStrengthMeta(score: number): StrengthMeta {
  if (score <= 1) {
    return { label: 'Rất yếu', barClass: 'bg-red-500', textClass: 'text-red-400', segments: 1 };
  }
  if (score === 2) {
    return { label: 'Yếu', barClass: 'bg-orange-500', textClass: 'text-orange-400', segments: 2 };
  }
  if (score === 3) {
    return { label: 'Trung bình', barClass: 'bg-amber-400', textClass: 'text-amber-300', segments: 3 };
  }
  return { label: 'Mạnh', barClass: 'bg-emerald-400', textClass: 'text-emerald-400', segments: 4 };
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
