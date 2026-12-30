import {
  Shield,
  Plus,
  Search,
  LogOut,
  Copy,
  Trash2,
  Star,
  Settings,
  Activity,
  HelpCircle,
  QrCode,
  User,
  X,
  Command,
} from 'lucide-react';
import { useVault } from '../shared/hooks/useVault';
import EntryDetailForm from '../shared/components/EntryDetailForm';
import PasswordGenerator from '../components/PasswordGenerator';
import SettingsPanel from '../components/SettingsPanel';
import HealthDashboard from '../components/HealthDashboard';
import UserGuide from '../components/UserGuide';
import QrTransferModal from '../components/QrTransferModal';
import CommandPalette from '../components/CommandPalette';
import { getEntryAvatar } from '../utils/entryVisuals';
import { analyzeVaultHealth } from '../utils/vaultHealth';
import { normalizeCategoryKey } from '../utils/category';

interface Props {
  vault: ReturnType<typeof useVault>;
  onLock: (notice?: string) => void;
}

export default function DesktopDashboard({ vault, onLock }: Props) {
  const {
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
    clipboardDurationMs,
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
    filtered,
    clearVaultState,
    handleLock,
    handleDelete,
    copyToClipboard,
    handleGeneratedPassword,
    handleImportEntry,
    handleAddNew,
  } = vault;

  const health = analyzeVaultHealth(entries);
  const selectedAvatar = selectedEntry
    ? getEntryAvatar(selectedEntry.title, selectedEntry.url)
    : null;

  return (
    <div className="flex h-full w-full bg-[#09090b] overflow-hidden text-zinc-200">
      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-[100] bg-[#121216]/95 backdrop-blur-xl border border-white/15 text-white px-4 py-3 rounded-2xl shadow-2xl overflow-hidden min-w-[240px] animate-in slide-in-from-right-8 fade-in duration-300">
          <div className="flex items-center gap-3 text-sm font-medium">
            <div className="w-2 h-2 rounded-full bg-sky-400 animate-pulse shrink-0" />
            <span>{toast}</span>
          </div>
          {clipboardExpiresAt && (
            <div className="mt-2 h-0.5 w-full bg-white/10 rounded-full overflow-hidden">
              <div
                key={clipboardExpiresAt}
                className="h-full bg-sky-400 animate-clipboard-shrink"
                style={{ animationDuration: `${clipboardDurationMs}ms` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-sm bg-[#111115] border border-white/15 rounded-3xl p-6 shadow-2xl mx-4">
            <h3 className="text-xl font-medium text-white mb-2">Xác nhận xóa</h3>
            <p className="text-sm text-zinc-400 mb-6">
              Bạn có chắc chắn muốn xóa mục này? Hành động này không thể hoàn tác.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white bg-white/5 hover:bg-white/10 transition-colors"
              >
                Hủy
              </button>
              <button
                onClick={() => handleDelete(deleteConfirmId)}
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white bg-red-500/80 hover:bg-red-500 transition-colors"
              >
                Xóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generator Modal */}
      {showGenerator && (
        <PasswordGenerator
          onClose={() => setShowGenerator(false)}
          onSelect={handleGeneratedPassword}
        />
      )}

      {/* QR Transfer Modal */}
      {qrModalConfig?.isOpen && (
        <QrTransferModal
          mode={qrModalConfig.mode}
          entry={qrModalConfig.entry}
          onClose={() => setQrModalConfig(null)}
          onImportEntry={handleImportEntry}
        />
      )}

      {/* Command Palette (Ctrl+K) */}
      {showCommandPalette && (
        <CommandPalette
          entries={entries}
          onClose={() => setShowCommandPalette(false)}
          onSelectEntry={(entry) => {
            goHome();
            setSelectedEntry(entry);
            setIsEditing(false);
          }}
          onCopyPassword={(pwd) => copyToClipboard(pwd)}
          onAction={(action) => {
            if (action === 'new') handleAddNew();
            else if (action === 'health') navigateTo('health');
            else if (action === 'settings') navigateTo('settings');
            else if (action === 'guide') navigateTo('guide');
            else if (action === 'qr') setQrModalConfig({ isOpen: true, mode: 'import' });
            else if (action === 'lock') handleLock();
          }}
        />
      )}

      {/* Left Navigation Rail */}
      <aside className="w-16 shrink-0 border-r border-white/10 bg-[#060608] flex flex-col items-center justify-between py-5 z-20">
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={goHome}
            title="Vault"
            className={`w-10 h-10 rounded-2xl border flex items-center justify-center transition-colors ${
              viewMode === 'vault'
                ? 'bg-white text-black border-white'
                : 'bg-white/5 border-white/10 text-white hover:bg-white/10'
            }`}
          >
            <Shield size={17} strokeWidth={1.75} />
          </button>

          <div className="w-6 h-px bg-white/10 my-1" />

          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title="Tìm kiếm nhanh (Ctrl+K)"
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white border border-transparent hover:border-white/10 transition-colors"
          >
            <Command size={16} />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('health')}
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition-colors border active:scale-95 ${
              viewMode === 'health'
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-white/5 border-transparent hover:bg-white/10 text-zinc-400 hover:text-white hover:border-white/10'
            }`}
            title="Độ mạnh Mật khẩu"
          >
            <Activity size={16} strokeWidth={2} />
            {health.issueEntryIds.size > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setQrModalConfig({ isOpen: true, mode: 'import' })}
            className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition-colors border border-transparent hover:border-white/10 active:scale-95"
            title="Quét mã QR"
          >
            <QrCode size={16} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('settings')}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors border active:scale-95 ${
              viewMode === 'settings'
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-white/5 border-transparent hover:bg-white/10 text-zinc-400 hover:text-white hover:border-white/10'
            }`}
            title="Cài đặt"
          >
            <Settings size={16} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('guide')}
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors border active:scale-95 ${
              viewMode === 'guide'
                ? 'bg-white/15 border-white/25 text-white'
                : 'bg-white/5 border-transparent hover:bg-white/10 text-zinc-400 hover:text-white hover:border-white/10'
            }`}
            title="Hướng dẫn sử dụng"
          >
            <HelpCircle size={16} strokeWidth={2} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleLock}
          className="w-10 h-10 rounded-xl flex items-center justify-center bg-white/5 hover:bg-red-500/15 text-zinc-400 hover:text-red-300 transition-colors border border-transparent hover:border-red-500/20 active:scale-95"
          title="Khóa Vault"
        >
          <LogOut size={16} strokeWidth={2} />
        </button>
      </aside>

      {/* Entry List Column */}
      <div className="w-[340px] shrink-0 border-r border-white/10 bg-[#0a0a0d] flex flex-col relative z-10">
        <div className="px-5 pt-5 pb-3 flex justify-between items-center">
          <div className="flex items-center gap-2.5">
            <h1 className="font-semibold text-base text-white tracking-tight">Vault</h1>
            <span className="text-[11px] font-mono text-zinc-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
              {entries.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            className="text-[11px] font-mono text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-1 rounded-lg transition-colors"
            title="Mở bảng lệnh (Ctrl+K)"
          >
            Ctrl+K
          </button>
        </div>

        <div className="px-4 pb-3 space-y-3">
          <div className="relative group">
            <Search
              size={14}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 group-focus-within:text-white transition-colors"
            />
            <input
              type="text"
              placeholder="Tìm tên, email, URL, ghi chú..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl pl-9 pr-8 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-0.5"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {(categoryGroups.length > 0 || entries.some((e) => e.is_favorite)) && (
            <div className="flex gap-1.5 overflow-x-auto custom-scrollbar pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(null);
                  setOnlyFavorites(false);
                }}
                className={`shrink-0 px-2.5 py-1 text-xs font-medium rounded-full transition-colors border ${
                  !selectedCategory && !onlyFavorites
                    ? 'bg-white text-black border-white'
                    : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                }`}
              >
                Tất cả
              </button>

              <button
                type="button"
                onClick={() => setOnlyFavorites((prev) => !prev)}
                className={`shrink-0 px-2.5 py-1 text-xs font-medium rounded-full transition-colors border flex items-center gap-1 ${
                  onlyFavorites
                    ? 'bg-amber-400/20 text-amber-300 border-amber-400/40'
                    : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                }`}
                title="Chỉ hiện mục yêu thích"
              >
                <Star size={11} className={onlyFavorites ? 'fill-amber-300' : ''} />
                <span>Yêu thích</span>
              </button>

              {categoryGroups.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() =>
                    setSelectedCategory(selectedCategory === cat.key ? null : cat.key)
                  }
                  className={`shrink-0 px-2.5 py-1 text-xs font-medium rounded-full transition-colors border flex items-center gap-1.5 ${
                    selectedCategory === cat.key
                      ? 'bg-white text-black border-white'
                      : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`text-[10px] ${
                      selectedCategory === cat.key ? 'text-zinc-700' : 'text-zinc-500'
                    }`}
                  >
                    {cat.count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Entries List */}
        <div className="flex-1 overflow-y-auto px-3 space-y-1 custom-scrollbar">
          {loadError && (
            <p
              role="alert"
              className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm break-words"
            >
              Không đọc được Vault. {loadError}
            </p>
          )}
          {filtered.length === 0 && !loadError ? (
            <div className="text-center py-12 text-zinc-500 text-sm font-medium">
              Không tìm thấy mục nào.
            </div>
          ) : (
            filtered.map((entry) => {
              const avatar = getEntryAvatar(entry.title, entry.url);
              const isSelected = selectedEntry?.id === entry.id && viewMode === 'vault';
              const hasIssue = health.issueEntryIds.has(entry.id);

              return (
                <div
                  key={entry.id}
                  onClick={() => {
                    goHome();
                    setSelectedEntry(entry);
                    setIsEditing(false);
                  }}
                  className={`group px-3 py-2.5 rounded-2xl cursor-pointer transition-all duration-200 flex items-center justify-between border ${
                    isSelected
                      ? 'bg-white/10 border-white/15 shadow-sm'
                      : 'border-transparent hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`relative w-9 h-9 rounded-xl border flex items-center justify-center text-xs font-semibold shrink-0 ${
                        isSelected
                          ? 'bg-white text-black border-white'
                          : `${avatar.bgClass} ${avatar.textClass} ${avatar.borderClass}`
                      }`}
                    >
                      {avatar.initials}
                      {hasIssue && (
                        <span
                          className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#0a0a0d]"
                          title="Mật khẩu yếu hoặc dùng lại"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h3
                          className={`font-medium text-sm truncate ${
                            isSelected ? 'text-white' : 'text-zinc-200 group-hover:text-white'
                          }`}
                        >
                          {entry.title}
                        </h3>
                        {entry.is_favorite && (
                          <Star size={11} className="text-amber-400 fill-amber-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {entry.username || 'Không có tên đăng nhập'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                    {entry.username && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          copyToClipboard(entry.username);
                        }}
                        className="p-1.5 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors active:scale-95"
                        title="Sao chép tên đăng nhập"
                      >
                        <User size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        copyToClipboard(entry.password);
                      }}
                      className="p-1.5 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors active:scale-95"
                      title="Sao chép Mật khẩu"
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Add Entry Button */}
        <div className="p-4 border-t border-white/10">
          <button
            onClick={handleAddNew}
            className="w-full group relative flex items-center justify-center bg-white text-black font-medium rounded-full py-3 text-sm transition-all duration-300 active:scale-[0.98] hover:bg-zinc-100"
          >
            <span>Mật khẩu mới</span>
            <Plus size={16} strokeWidth={2.25} className="ml-2" />
          </button>
        </div>
      </div>

      {/* Main Detail Area */}
      <div className="flex-1 flex flex-col relative overflow-y-auto custom-scrollbar bg-[#050507]">
        {viewMode === 'guide' ? (
          <UserGuide onBack={goBack} onHome={goHome} />
        ) : viewMode === 'health' ? (
          <HealthDashboard
            entries={entries}
            onBack={goBack}
            onHome={goHome}
            onEdit={(entry) => {
              setSelectedEntry(entry);
              setIsEditing(true);
              goHome();
            }}
          />
        ) : viewMode === 'settings' ? (
          <SettingsPanel
            onBack={goBack}
            onHome={goHome}
            onLock={onLock}
            onVaultCleared={clearVaultState}
            showToast={showToast}
          />
        ) : selectedEntry ? (
          <div className="max-w-3xl w-full mx-auto px-10 py-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
            <div className="flex justify-between items-start gap-4 pb-6 mb-8 border-b border-white/10">
              <div className="flex items-start gap-4 min-w-0">
                {selectedAvatar && (
                  <div
                    className={`w-12 h-12 rounded-2xl border flex items-center justify-center text-base font-semibold shrink-0 mt-1 ${selectedAvatar.bgClass} ${selectedAvatar.textClass} ${selectedAvatar.borderClass}`}
                  >
                    {selectedAvatar.initials}
                  </div>
                )}
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      const key = normalizeCategoryKey(selectedEntry.category || 'General');
                      setSelectedCategory(key || null);
                    }}
                    className="inline-block rounded-full px-2.5 py-0.5 mb-2 text-[11px] font-medium bg-white/5 hover:bg-white/10 text-zinc-300 border border-white/10 transition-colors"
                  >
                    {selectedEntry.category || 'General'}
                  </button>
                  <h2 className="text-3xl font-semibold text-white tracking-tight leading-tight flex items-center gap-3">
                    <span className="truncate">
                      {isEditing
                        ? selectedEntry.id
                          ? 'Chỉnh sửa'
                          : 'Thêm mới'
                        : selectedEntry.title}
                    </span>
                    {isEditing ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedEntry({
                            ...selectedEntry,
                            is_favorite: !selectedEntry.is_favorite,
                          })
                        }
                        className={`p-2 rounded-full border transition-all shrink-0 ${
                          selectedEntry.is_favorite
                            ? 'bg-amber-400/20 border-amber-400/50 text-amber-400'
                            : 'bg-white/5 border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Star
                          size={18}
                          className={selectedEntry.is_favorite ? 'fill-amber-400' : ''}
                        />
                      </button>
                    ) : (
                      selectedEntry.is_favorite && (
                        <Star
                          size={22}
                          className="text-amber-400 fill-amber-400 shrink-0"
                        />
                      )
                    )}
                  </h2>
                </div>
              </div>

              {!isEditing && (
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setQrModalConfig({ isOpen: true, mode: 'export', entry: selectedEntry })
                    }
                    className="w-10 h-10 flex items-center justify-center bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white rounded-full transition-colors border border-white/10 active:scale-95"
                    title="Chia sẻ qua mã QR"
                  >
                    <QrCode size={16} />
                  </button>
                  <button
                    onClick={() => setIsEditing(true)}
                    className="px-5 py-2 bg-white/5 hover:bg-white/10 rounded-full text-sm font-medium transition-colors border border-white/10 active:scale-95 text-white"
                  >
                    Sửa
                  </button>
                  <button
                    onClick={() => setDeleteConfirmId(selectedEntry.id)}
                    className="w-10 h-10 flex items-center justify-center bg-white/5 hover:bg-red-500/20 text-zinc-300 hover:text-red-400 rounded-full transition-colors border border-white/10 active:scale-95"
                    title="Xóa"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              )}
            </div>

            <EntryDetailForm vault={vault} />
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-zinc-400 px-6 animate-in fade-in duration-500">
            <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-4">
              <Shield size={22} className="text-zinc-300" strokeWidth={1.5} />
            </div>
            <p className="text-sm font-medium text-zinc-300 mb-6">Chọn một mục hoặc tạo mới.</p>
            <div className="grid grid-cols-2 gap-x-8 gap-y-2.5 text-xs text-zinc-500 border border-white/10 bg-white/[0.02] rounded-2xl px-6 py-4">
              <div className="flex items-center justify-between gap-4">
                <span>Tìm kiếm nhanh</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-zinc-300">
                  Ctrl+K
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Mật khẩu mới</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-zinc-300">
                  Ctrl+N
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Copy mật khẩu</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-zinc-300">
                  Ctrl+C
                </kbd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span>Khóa Vault</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-zinc-300">
                  Ctrl+L
                </kbd>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
