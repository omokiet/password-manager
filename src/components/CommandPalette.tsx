import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  HelpCircle,
  LogOut,
  Plus,
  QrCode,
  Search,
  Settings,
  Star,
  X,
} from 'lucide-react';
import { PasswordEntry } from '../types';
import { matchesEntrySearch } from '../shared/hooks/useVault';
import { foldSearchText } from '../utils/category';
import { getEntryAvatar } from '../utils/entryVisuals';

export type PaletteActionId = 'new' | 'health' | 'settings' | 'guide' | 'qr' | 'lock';

interface PaletteAction {
  id: PaletteActionId;
  label: string;
  hint: string;
  icon: React.ReactNode;
}

type PaletteItem =
  | { kind: 'entry'; entry: PasswordEntry }
  | { kind: 'action'; action: PaletteAction };

interface Props {
  entries: PasswordEntry[];
  onSelectEntry: (entry: PasswordEntry) => void;
  onCopyPassword: (password: string) => void;
  onAction: (action: PaletteActionId) => void;
  onClose: () => void;
}

const QUICK_ACTIONS: PaletteAction[] = [
  { id: 'new', label: 'Tạo mật khẩu mới', hint: 'Ctrl+N', icon: <Plus size={15} /> },
  { id: 'health', label: 'Mở Độ mạnh mật khẩu', hint: 'Bảo mật', icon: <Activity size={15} /> },
  { id: 'qr', label: 'Quét mã QR nhập tài khoản', hint: 'QR', icon: <QrCode size={15} /> },
  { id: 'settings', label: 'Mở Cài đặt', hint: 'Backup & Drive', icon: <Settings size={15} /> },
  { id: 'guide', label: 'Hướng dẫn sử dụng', hint: 'Trợ giúp', icon: <HelpCircle size={15} /> },
  { id: 'lock', label: 'Khóa Vault ngay', hint: 'Ctrl+L', icon: <LogOut size={15} /> },
];

export default function CommandPalette({
  entries,
  onSelectEntry,
  onCopyPassword,
  onAction,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items: PaletteItem[] = useMemo(() => {
    const folded = foldSearchText(query);
    const matchedEntries = entries
      .filter((e) => matchesEntrySearch(e, query))
      .sort((a, b) => {
        if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1;
        return b.updated_at - a.updated_at;
      })
      .slice(0, folded ? 8 : 5)
      .map((entry): PaletteItem => ({ kind: 'entry', entry }));

    const matchedActions = QUICK_ACTIONS.filter(
      (action) => !folded || foldSearchText(`${action.label} ${action.hint}`).includes(folded),
    ).map((action): PaletteItem => ({ kind: 'action', action }));

    return [...matchedEntries, ...matchedActions];
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const executeItem = (item: PaletteItem, copyOnly = false) => {
    if (item.kind === 'entry') {
      if (copyOnly) {
        onCopyPassword(item.entry.password);
      } else {
        onSelectEntry(item.entry);
      }
      onClose();
      return;
    }
    onAction(item.action.id);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (items.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items[activeIndex];
      if (target) executeItem(target, e.ctrlKey || e.metaKey);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] p-4 animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm nhanh"
      onKeyDown={handleKeyDown}
    >
      <div className="absolute inset-0 bg-black/65 backdrop-blur-md" onClick={onClose} />

      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-[#0e0e11]/95 border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10">
          <Search size={16} className="text-zinc-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm tài khoản, email, URL, ghi chú hoặc lệnh..."
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Xóa từ khóa"
              className="p-1 text-zinc-500 hover:text-white rounded-md"
            >
              <X size={14} />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-mono text-zinc-400 bg-white/5 border border-white/10 rounded">
            Esc
          </kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2 space-y-1 custom-scrollbar">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              Không tìm thấy tài khoản hoặc lệnh phù hợp.
            </div>
          ) : (
            items.map((item, idx) => {
              const isActive = idx === activeIndex;
              if (item.kind === 'entry') {
                const avatar = getEntryAvatar(item.entry.title, item.entry.url);
                return (
                  <div
                    key={`entry-${item.entry.id}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                      isActive ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center text-xs font-semibold shrink-0 ${avatar.bgClass} ${avatar.textClass} ${avatar.borderClass}`}
                      >
                        {avatar.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-medium truncate">{item.entry.title}</span>
                          {item.entry.is_favorite && (
                            <Star size={11} className="text-amber-400 fill-amber-400 shrink-0" />
                          )}
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-400 shrink-0">
                            {item.entry.category || 'General'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 truncate">
                          {item.entry.username || item.entry.url || 'Không có tên đăng nhập'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        executeItem(item, true);
                      }}
                      title="Sao chép mật khẩu"
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                    >
                      <Copy size={14} />
                    </button>
                  </div>
                );
              }

              return (
                <button
                  key={`action-${item.action.id}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    isActive ? 'bg-white/10 text-white' : 'text-zinc-300 hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-zinc-300">
                      {item.action.icon}
                    </div>
                    <span className="text-sm font-medium">{item.action.label}</span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-500">{item.action.hint}</span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-white/10 bg-black/30 flex items-center justify-between text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span>↑↓ Chọn</span>
            <span>Enter Mở</span>
            <span>Ctrl+Enter Copy mật khẩu</span>
          </div>
          <span>Esc Đóng</span>
        </div>
      </div>
    </div>
  );
}
