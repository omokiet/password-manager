import { useState } from 'react';
import { PasswordEntry } from '../types';
import { analyzeVaultHealth, getEntryAgeDays } from '../utils/vaultHealth';
import {
  Activity,
  AlertTriangle,
  Clock,
  Copy,
  ShieldAlert,
  CheckCircle2,
  ArrowLeft,
  Home,
} from 'lucide-react';

interface Props {
  entries: PasswordEntry[];
  onBack: () => void;
  onHome: () => void;
  onEdit?: (entry: PasswordEntry) => void;
}

type HealthTab = 'all' | 'weak' | 'reused' | 'old';

export default function HealthDashboard({ entries, onBack, onHome, onEdit }: Props) {
  const [activeTab, setActiveTab] = useState<HealthTab>('all');
  const { score, weakEntries, reusedEntries, reusedGroups, oldEntries } =
    analyzeVaultHealth(entries);

  const ringRadius = 22;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - score / 100);
  const ringStrokeClass =
    score >= 80 ? 'stroke-emerald-400' : score >= 50 ? 'stroke-amber-400' : 'stroke-red-500';

  const showWeak = (activeTab === 'all' || activeTab === 'weak') && weakEntries.length > 0;
  const showReused = (activeTab === 'all' || activeTab === 'reused') && reusedEntries.length > 0;
  const showOld = (activeTab === 'all' || activeTab === 'old') && oldEntries.length > 0;

  return (
    <div className="max-w-4xl w-full mx-auto px-6 md:px-10 py-8 md:py-10 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <div className="inline-block rounded-full px-3 py-1 mb-3 text-[10px] uppercase tracking-[0.2em] font-medium bg-white/5 text-zinc-400 border border-white/10">
            Bảo mật
          </div>
          <h2 className="text-3xl font-medium text-white tracking-tight leading-tight">
            Độ mạnh Mật khẩu
          </h2>
        </div>
        <div className="flex gap-2">
          <button
            onClick={onBack}
            className="w-10 h-10 flex items-center justify-center bg-white/5 hover:bg-white/10 rounded-full transition-colors border border-white/10 active:scale-95 text-white"
            title="Quay lại"
          >
            <ArrowLeft size={16} />
          </button>
          <button
            onClick={onHome}
            className="w-10 h-10 flex items-center justify-center bg-white text-black hover:bg-zinc-100 rounded-full transition-colors border border-transparent active:scale-95"
            title="Về Trang chủ"
          >
            <Home size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`p-5 rounded-3xl bg-white/[0.03] border text-left transition-colors flex flex-col justify-between ${
            activeTab === 'all' ? 'border-white/25' : 'border-white/10 hover:border-white/20'
          }`}
        >
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/10 flex items-center justify-center text-blue-400">
              <Activity size={18} />
            </div>
            <svg width="54" height="54" viewBox="0 0 54 54" className="-rotate-90">
              <circle
                cx="27"
                cy="27"
                r={ringRadius}
                fill="none"
                strokeWidth="4"
                className="stroke-white/10"
              />
              <circle
                cx="27"
                cy="27"
                r={ringRadius}
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className={ringStrokeClass}
              />
            </svg>
          </div>
          <div>
            <div className="text-3xl font-medium text-white mb-1">{score}%</div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-400 font-semibold">
              Điểm độ mạnh
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'weak' ? 'all' : 'weak')}
          className={`p-5 rounded-3xl bg-white/[0.03] border text-left transition-colors flex flex-col justify-between ${
            activeTab === 'weak' ? 'border-red-500/50' : 'border-white/10 hover:border-white/20'
          }`}
        >
          <div className="w-10 h-10 rounded-2xl bg-red-500/10 flex items-center justify-center text-red-400 mb-3">
            <ShieldAlert size={18} />
          </div>
          <div>
            <div className="text-3xl font-medium text-white mb-1">{weakEntries.length}</div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-400 font-semibold">
              Mật khẩu yếu
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'reused' ? 'all' : 'reused')}
          className={`p-5 rounded-3xl bg-white/[0.03] border text-left transition-colors flex flex-col justify-between ${
            activeTab === 'reused'
              ? 'border-orange-500/50'
              : 'border-white/10 hover:border-white/20'
          }`}
        >
          <div className="w-10 h-10 rounded-2xl bg-orange-500/10 flex items-center justify-center text-orange-400 mb-3">
            <Copy size={18} />
          </div>
          <div>
            <div className="text-3xl font-medium text-white mb-1">{reusedEntries.length}</div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-400 font-semibold">
              Dùng lại
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab(activeTab === 'old' ? 'all' : 'old')}
          className={`p-5 rounded-3xl bg-white/[0.03] border text-left transition-colors flex flex-col justify-between ${
            activeTab === 'old' ? 'border-yellow-500/50' : 'border-white/10 hover:border-white/20'
          }`}
        >
          <div className="w-10 h-10 rounded-2xl bg-yellow-500/10 flex items-center justify-center text-yellow-400 mb-3">
            <Clock size={18} />
          </div>
          <div>
            <div className="text-3xl font-medium text-white mb-1">{oldEntries.length}</div>
            <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-400 font-semibold">
              Cũ (&gt;90 ngày)
            </div>
          </div>
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[
          { id: 'all' as const, label: 'Tất cả vấn đề' },
          { id: 'weak' as const, label: `Yếu (${weakEntries.length})` },
          { id: 'reused' as const, label: `Trùng lặp (${reusedEntries.length})` },
          { id: 'old' as const, label: `Cũ >90 ngày (${oldEntries.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              activeTab === tab.id
                ? 'bg-white text-black border-white'
                : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {score === 100 && entries.length > 0 && (
          <div className="p-6 rounded-3xl bg-green-500/10 border border-green-500/20 flex items-center gap-4 text-green-400">
            <CheckCircle2 size={24} />
            <div>
              <h4 className="font-medium">Tuyệt vời!</h4>
              <p className="text-sm opacity-80 mt-0.5">
                Tất cả mật khẩu của bạn đều an toàn, độc nhất và được cập nhật gần đây.
              </p>
            </div>
          </div>
        )}

        {showWeak && (
          <div className="p-1.5 rounded-[1.75rem] bg-white/[0.02] border border-white/10">
            <div className="bg-[#0a0a0d]/80 rounded-[calc(1.75rem-0.375rem)] p-5 border border-white/5">
              <div className="flex items-center gap-3 text-red-400 mb-4">
                <AlertTriangle size={16} />
                <h4 className="font-medium text-sm">Cần đổi mật khẩu yếu ({weakEntries.length})</h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {weakEntries.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => onEdit && onEdit(e)}
                    className="px-3.5 py-1.5 bg-white/5 hover:bg-white/10 active:scale-95 rounded-full text-xs text-zinc-200 border border-white/10 transition-all flex items-center gap-1.5"
                    title={`Sửa: ${e.username}`}
                  >
                    {e.title}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {showReused && (
          <div className="p-1.5 rounded-[1.75rem] bg-white/[0.02] border border-white/10">
            <div className="bg-[#0a0a0d]/80 rounded-[calc(1.75rem-0.375rem)] p-5 border border-white/5">
              <div className="flex items-center gap-3 text-orange-400 mb-4">
                <Copy size={16} />
                <h4 className="font-medium text-sm">
                  Mật khẩu bị trùng lặp ({reusedEntries.length})
                </h4>
              </div>
              <div className="space-y-3">
                {reusedGroups.map((group) => (
                  <div
                    key={group.groupIndex}
                    className="p-3 rounded-2xl bg-white/[0.03] border border-white/10"
                  >
                    <div className="text-[11px] text-zinc-400 font-medium mb-2">
                      Nhóm #{group.groupIndex} — {group.entries.length} tài khoản dùng chung mật khẩu
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {group.entries.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => onEdit && onEdit(e)}
                          className="px-3 py-1.5 bg-white/5 hover:bg-white/10 active:scale-95 rounded-full text-xs text-zinc-200 border border-white/10 transition-all"
                          title={`Sửa: ${e.username}`}
                        >
                          {e.title}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {showOld && (
          <div className="p-1.5 rounded-[1.75rem] bg-white/[0.02] border border-white/10">
            <div className="bg-[#0a0a0d]/80 rounded-[calc(1.75rem-0.375rem)] p-5 border border-white/5">
              <div className="flex items-center gap-3 text-yellow-400 mb-4">
                <Clock size={16} />
                <h4 className="font-medium text-sm">
                  Mật khẩu cũ hơn 90 ngày ({oldEntries.length})
                </h4>
              </div>
              <div className="space-y-2">
                {oldEntries.map((e) => (
                  <div
                    key={e.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl bg-white/[0.03] border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-200 truncate">{e.title}</div>
                      <div className="text-xs text-zinc-400 truncate">
                        {e.username || 'Không có tên đăng nhập'} · {getEntryAgeDays(e.updated_at)} ngày trước
                      </div>
                    </div>
                    {onEdit && (
                      <button
                        type="button"
                        onClick={() => onEdit(e)}
                        className="px-3 py-1.5 rounded-full text-xs font-medium bg-white/5 hover:bg-white/10 text-white border border-white/10 shrink-0"
                      >
                        Cập nhật
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {!showWeak && !showReused && !showOld && !(score === 100 && entries.length > 0) && (
          <div className="p-8 rounded-3xl bg-white/[0.02] border border-white/10 text-center text-sm text-zinc-400">
            Không có mục nào trong nhóm bộ lọc này.
          </div>
        )}
      </div>
    </div>
  );
}
