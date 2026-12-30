import { Copy, Eye, EyeOff, Plus, Upload, X, History, ExternalLink } from 'lucide-react';
import { useVault } from '../hooks/useVault';
import { PRESET_CATEGORIES, findMatchingCategoryGroup, normalizeCategoryKey } from '../../utils/category';
import { getPasswordStrength } from '../../utils/passwordStrength';
import { getStrengthMeta, isSafeHttpUrl, tokenizePassword } from '../../utils/entryVisuals';

interface Props {
  vault: ReturnType<typeof useVault>;
  isMobile?: boolean;
}

export default function EntryDetailForm({ vault, isMobile }: Props) {
  const {
    entries,
    selectedEntry,
    setSelectedEntry,
    isEditing,
    setIsEditing,
    handleSave,
    copyToClipboard,
    setShowGenerator,
    showPassword,
    setShowPassword,
    showCustomPasswords,
    toggleCustomPassword,
    handleAddCustomField,
    handleUpdateCustomField,
    handleRemoveCustomField,
    handleImportFile,
    showHistoryIdx,
    setShowHistoryIdx,
    categoryGroups,
  } = vault;

  if (!selectedEntry) return null;

  const strengthScore = getPasswordStrength(selectedEntry.password);
  const strengthMeta = getStrengthMeta(strengthScore);

  const categorySuggestions: string[] = [];
  const seenKeys = new Set<string>();
  for (const label of [...categoryGroups.map((g) => g.label), ...PRESET_CATEGORIES]) {
    const key = normalizeCategoryKey(label);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    categorySuggestions.push(label);
  }

  const matchedExistingCategory = isEditing
    ? findMatchingCategoryGroup(selectedEntry.category, categoryGroups)
    : undefined;
  const showCanonicalMergeHint = Boolean(
    matchedExistingCategory &&
      matchedExistingCategory.label !== selectedEntry.category.trim(),
  );

  const passwordTokens = showPassword ? tokenizePassword(selectedEntry.password) : [];
  const safeUrl = isSafeHttpUrl(selectedEntry.url);

  return (
    <form onSubmit={handleSave} className={isMobile ? 'space-y-6' : 'space-y-6'}>
      <div className="space-y-5">
        <div>
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2 ml-1">
            Tiêu đề
          </label>
          {isEditing ? (
            <input
              type="text"
              required
              placeholder="e.g. GitHub, Google, Netflix"
              value={selectedEntry.title}
              onChange={(e) => setSelectedEntry({ ...selectedEntry, title: e.target.value })}
              className={`w-full bg-white/5 border border-white/10 rounded-2xl px-4 text-white placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all font-medium ${
                isMobile ? 'py-3.5 text-base' : 'py-3 text-base'
              }`}
            />
          ) : (
            <div className="text-base text-zinc-200 font-medium px-1">{selectedEntry.title}</div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2 ml-1">
            Tên đăng nhập / Email
          </label>
          {isEditing ? (
            <input
              type="text"
              placeholder="username or email"
              value={selectedEntry.username}
              onChange={(e) => setSelectedEntry({ ...selectedEntry, username: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all font-mono text-sm"
            />
          ) : (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/10">
              <span className="font-mono text-sm text-zinc-200 break-all">
                {selectedEntry.username || '—'}
              </span>
              {selectedEntry.username && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedEntry.username)}
                  title="Sao chép tên đăng nhập"
                  className={`p-2 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors shrink-0 ${
                    isMobile ? 'min-h-[44px] min-w-[44px] flex items-center justify-center' : ''
                  }`}
                >
                  <Copy size={14} />
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-2 ml-1">
            <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em]">
              Mật khẩu
            </label>
            {isEditing && (
              <button
                type="button"
                onClick={() => setShowGenerator(true)}
                className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 transition-colors font-medium"
              >
                Tạo mật khẩu mạnh
              </button>
            )}
          </div>
          {isEditing ? (
            <div className="space-y-2.5">
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={selectedEntry.password}
                  onChange={(e) => setSelectedEntry({ ...selectedEntry, password: e.target.value })}
                  className="w-full bg-white/5 border border-white/10 rounded-2xl pl-4 pr-12 py-3 text-white placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all font-mono text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors p-1"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {selectedEntry.password && (
                <div className="px-1 space-y-1.5" aria-label="Độ mạnh mật khẩu">
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className={`h-1 rounded-full transition-colors ${
                          seg <= strengthMeta.segments ? strengthMeta.barClass : 'bg-white/10'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`font-medium ${strengthMeta.textClass}`}>
                      {strengthMeta.label}
                    </span>
                    <span className="text-zinc-500 font-mono">
                      {selectedEntry.password.length} ký tự
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/10 gap-3">
              <div className="font-mono text-sm tracking-wider text-zinc-200 break-all tabular-nums min-w-0">
                {showPassword
                  ? passwordTokens.map((token, idx) => (
                      <span
                        key={idx}
                        className={
                          token.kind === 'digit'
                            ? 'text-sky-400'
                            : token.kind === 'symbol'
                              ? 'text-amber-400'
                              : 'text-zinc-100'
                        }
                      >
                        {token.char}
                      </span>
                    ))
                  : '••••••••••••••••'}
              </div>
              <div className="flex gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className={`p-2 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors ${
                    isMobile ? 'min-h-[44px] min-w-[44px] flex items-center justify-center' : ''
                  }`}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedEntry.password)}
                  title="Sao chép mật khẩu"
                  className={`p-2 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors ${
                    isMobile ? 'min-h-[44px] min-w-[44px] flex items-center justify-center' : ''
                  }`}
                >
                  <Copy size={14} />
                </button>
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2 ml-1">
            Website URL
          </label>
          {isEditing ? (
            <input
              type="url"
              placeholder="https://example.com"
              value={selectedEntry.url}
              onChange={(e) => setSelectedEntry({ ...selectedEntry, url: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all text-sm"
            />
          ) : (
            <div className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/[0.03] border border-white/10 gap-2">
              {selectedEntry.url ? (
                safeUrl ? (
                  <a
                    href={selectedEntry.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-sky-400 hover:underline truncate flex items-center gap-1.5"
                  >
                    <span className="truncate">{selectedEntry.url}</span>
                    <ExternalLink size={12} className="shrink-0" />
                  </a>
                ) : (
                  <span className="text-sm text-zinc-300 truncate">{selectedEntry.url}</span>
                )
              ) : (
                <span className="text-sm text-zinc-500">—</span>
              )}
              {selectedEntry.url && (
                <button
                  type="button"
                  onClick={() => copyToClipboard(selectedEntry.url)}
                  title="Sao chép URL"
                  className="p-2 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg transition-colors shrink-0"
                >
                  <Copy size={14} />
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2 ml-1">
            Danh mục
          </label>
          {isEditing ? (
            <div className="space-y-2">
              <input
                type="text"
                placeholder="e.g. Công việc, Cá nhân, Tài chính"
                value={selectedEntry.category}
                onChange={(e) => setSelectedEntry({ ...selectedEntry, category: e.target.value })}
                className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all text-sm"
              />
              {showCanonicalMergeHint && matchedExistingCategory && (
                <p className="text-xs text-sky-400 px-1">
                  {`Sẽ gộp vào danh mục có sẵn: "${matchedExistingCategory.label}"`}
                </p>
              )}
              {categorySuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {categorySuggestions.map((label) => {
                    const isCurrent =
                      normalizeCategoryKey(selectedEntry.category) === normalizeCategoryKey(label);
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => setSelectedEntry({ ...selectedEntry, category: label })}
                        className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                          isCurrent
                            ? 'bg-white text-black border-white font-medium'
                            : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="text-sm text-zinc-300 px-1">{selectedEntry.category || 'General'}</div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-2 ml-1">
            Ghi chú
          </label>
          {isEditing ? (
            <textarea
              rows={3}
              placeholder="Ghi chú thêm..."
              value={selectedEntry.notes}
              onChange={(e) => setSelectedEntry({ ...selectedEntry, notes: e.target.value })}
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/10 transition-all text-sm resize-y"
            />
          ) : (
            <div className="text-sm text-zinc-300 whitespace-pre-wrap px-1 leading-relaxed">
              {selectedEntry.notes || '—'}
            </div>
          )}
        </div>

        {/* Custom Fields */}
        <div className="space-y-3 pt-4 border-t border-white/10">
          <label className="block text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] ml-1">
            Trường tùy biến
          </label>
          {selectedEntry.custom_fields &&
            selectedEntry.custom_fields.map((field, idx) =>
              isEditing ? (
                <div key={field.id} className="flex gap-2.5 items-start">
                  <input
                    type="text"
                    value={field.label}
                    onChange={(e) => handleUpdateCustomField(idx, { label: e.target.value })}
                    className="w-1/3 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                    placeholder="Tên trường"
                  />
                  {field.field_type === 'Multiline' ? (
                    <textarea
                      rows={3}
                      value={field.value}
                      onChange={(e) => handleUpdateCustomField(idx, { value: e.target.value })}
                      className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white resize-y"
                      placeholder="Giá trị nhiều dòng"
                    />
                  ) : (
                    <input
                      type={field.field_type === 'Password' ? 'password' : 'text'}
                      value={field.value}
                      onChange={(e) => handleUpdateCustomField(idx, { value: e.target.value })}
                      className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white"
                      placeholder="Giá trị"
                    />
                  )}
                  {(field.field_type === 'Text' || field.field_type === 'Multiline') && (
                    <button
                      type="button"
                      onClick={() => handleImportFile(idx)}
                      aria-label="Nhập từ tệp"
                      title="Nhập từ tệp"
                      className="p-2 text-zinc-400 hover:text-white"
                    >
                      <Upload size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveCustomField(idx)}
                    className="p-2 text-zinc-500 hover:text-red-400"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div
                  key={field.id}
                  className="flex items-start justify-between p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 gap-3"
                >
                  <span className="text-xs font-semibold text-zinc-400 uppercase tracking-wider shrink-0">
                    {field.label}
                  </span>
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className={`font-mono text-sm text-zinc-200 ${
                        field.field_type === 'Multiline' ? 'whitespace-pre-wrap break-all' : ''
                      }`}
                    >
                      {field.field_type === 'Password'
                        ? showCustomPasswords[field.id]
                          ? field.value
                          : '••••••••'
                        : field.value}
                    </span>
                    {field.field_type === 'Password' && (
                      <button
                        type="button"
                        onClick={() => toggleCustomPassword(field.id)}
                        className="p-1.5 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg shrink-0"
                      >
                        {showCustomPasswords[field.id] ? <EyeOff size={13} /> : <Eye size={13} />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => copyToClipboard(field.value)}
                      className="p-1.5 hover:bg-white/10 text-zinc-400 hover:text-white rounded-lg shrink-0"
                    >
                      <Copy size={13} />
                    </button>
                  </div>
                </div>
              ),
            )}

          {isEditing && (
            <div className="pt-2 flex gap-2 items-center flex-wrap">
              <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-semibold ml-1 mr-1">
                Thêm trường:
              </span>
              <button
                type="button"
                onClick={() => handleAddCustomField('Text')}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-full text-xs font-medium text-white transition-colors border border-white/10 flex items-center gap-1"
              >
                <Plus size={12} /> Văn bản
              </button>
              <button
                type="button"
                onClick={() => handleAddCustomField('Password')}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-full text-xs font-medium text-white transition-colors border border-white/10 flex items-center gap-1"
              >
                <Plus size={12} /> Mật khẩu
              </button>
              <button
                type="button"
                onClick={() => handleAddCustomField('Multiline')}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-full text-xs font-medium text-white transition-colors border border-white/10 flex items-center gap-1"
              >
                <Plus size={12} /> Nhiều dòng
              </button>
            </div>
          )}

          {!isEditing &&
            selectedEntry.password_history &&
            selectedEntry.password_history.length > 0 && (
              <div className="pt-4 border-t border-white/10">
                <label className="flex items-center gap-2 text-[11px] font-semibold text-zinc-400 uppercase tracking-[0.12em] mb-3 ml-1">
                  <History size={12} /> Lịch sử mật khẩu
                </label>
                <div className="space-y-2">
                  {selectedEntry.password_history.map((hist, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/10 gap-3"
                    >
                      <div className="font-mono text-sm tracking-widest text-zinc-300 break-all">
                        {showHistoryIdx === idx ? hist.old_password : '••••••••••••'}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-zinc-400 font-medium">
                          {new Date(hist.changed_at * 1000).toLocaleDateString()}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setShowHistoryIdx(showHistoryIdx === idx ? null : idx)
                          }
                          title={showHistoryIdx === idx ? 'Ẩn' : 'Hiện'}
                          className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                        >
                          {showHistoryIdx === idx ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(hist.old_password)}
                          aria-label="Sao chép mật khẩu cũ"
                          title="Sao chép mật khẩu cũ"
                          className="p-1.5 rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
        </div>
      </div>

      {isEditing && (
        <div
          className={`flex justify-end gap-3 pt-4 ${isMobile ? 'flex-col sm:flex-row' : ''}`}
        >
          <button
            type="button"
            onClick={() => {
              setIsEditing(false);
              setSelectedEntry(entries.find((e) => e.id === selectedEntry.id) ?? null);
            }}
            className={`bg-transparent border border-white/15 hover:border-white/30 text-zinc-300 rounded-full font-medium transition-colors ${
              isMobile ? 'py-3 px-5 text-sm order-2 sm:order-1' : 'px-6 py-3'
            }`}
          >
            Hủy
          </button>
          <button
            type="submit"
            className={`bg-white hover:bg-zinc-100 text-black active:scale-[0.98] font-medium rounded-full transition-all ${
              isMobile ? 'py-3.5 px-6 text-sm order-1 sm:order-2' : 'px-8 py-3'
            }`}
          >
            Lưu thay đổi
          </button>
        </div>
      )}
    </form>
  );
}
