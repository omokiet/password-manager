import { useState, useEffect } from 'react';
import RestoreBackup from './RestoreBackup';
import { invoke } from '@tauri-apps/api/core';
import { Unlock, ArrowRight, Eye, EyeOff } from 'lucide-react';

interface Props {
  onUnlocked: () => void;
  initialNotice?: string;
}

export default function VaultScreen({ onUnlocked, initialNotice }: Props) {
  const [isCreating, setIsCreating] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialNotice ?? '');
  const [isLoading, setIsLoading] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [canImport, setCanImport] = useState(false);

  useEffect(() => {
    setNotice(initialNotice ?? '');
  }, [initialNotice]);

  useEffect(() => {
    invoke<boolean>('check_vault_exists')
      .then((exists) => {
        setCanImport(!exists);
        setIsCreating(!exists);
        setIsChecking(false);
      })
      .catch(() => setIsChecking(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    
    if (isCreating) {
      if (password.length < 8) {
        setError('Mật khẩu tối thiểu 8 ký tự.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Mật khẩu xác nhận không khớp.');
        return;
      }
    }

    setIsLoading(true);
    try {
      if (isCreating) {
        await invoke('create_vault', { password });
      } else {
        await invoke('unlock_vault', { password });
      }
      onUnlocked();
    } catch (err: any) {
      setError(err as string);
    } finally {
      setIsLoading(false);
    }
  };

  if (isChecking) return null;

  return (
    <div className="flex-1 flex flex-col items-center justify-center p-4 w-full h-full relative">
      <div className="w-full max-w-[420px] z-10 flex flex-col justify-center">
        
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-7 animate-in fade-in slide-in-from-bottom-8 duration-1000 ease-[cubic-bezier(0.32,0.72,0,1)]">
          <img
            src="/icon.svg"
            alt="Password Manager"
            className="w-16 h-16 mb-5 drop-shadow-[0_14px_30px_rgba(16,185,129,0.2)] select-none"
          />
          <h1 className="text-3xl md:text-4xl font-semibold text-white tracking-tight mb-2.5">
            {isCreating ? 'Tạo Vault' : 'Mở khóa Vault'}
          </h1>
          <p className="text-zinc-400 text-sm max-w-[290px] leading-relaxed">
            {isCreating 
              ? 'Thiết lập mật khẩu chủ. Dữ liệu được mã hóa Zero-Knowledge.' 
              : 'Nhập mật khẩu chủ để giải mã dữ liệu trên thiết bị này.'}
          </p>
        </div>

        {/* Form Container */}
        <div className="p-1.5 rounded-[2rem] bg-white/[0.03] border border-white/[0.07] animate-in fade-in slide-in-from-bottom-8 duration-1000 delay-150 fill-mode-both ease-[cubic-bezier(0.32,0.72,0,1)] shadow-[0_24px_60px_rgba(0,0,0,0.45)]">
          <form onSubmit={handleSubmit} className="bg-[#0b0e14]/90 backdrop-blur-xl rounded-[calc(2rem-0.375rem)] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] border border-white/[0.05]">
            <div className="space-y-4">
              
              <div className="space-y-1.5 relative group">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-white/[0.04] border border-white/10 rounded-[1.25rem] px-5 py-4 pr-12 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/15 focus:bg-white/[0.07] transition-all duration-200"
                  placeholder="Mật khẩu chủ"
                  required
                  disabled={isLoading}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors p-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              {isCreating && (
                <div className="space-y-1.5 relative group animate-in fade-in slide-in-from-top-4 duration-500">
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-white/[0.04] border border-white/10 rounded-[1.25rem] px-5 py-4 pr-12 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400/50 focus:ring-2 focus:ring-emerald-400/15 focus:bg-white/[0.07] transition-all duration-200"
                    placeholder="Xác nhận mật khẩu"
                    required
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Ẩn mật khẩu xác nhận' : 'Hiện mật khẩu xác nhận'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white transition-colors p-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/50 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              )}

              {notice && (
                <div className="text-emerald-400 text-[13px] font-medium px-2 text-center animate-in fade-in slide-in-from-top-2">
                  {notice}
                </div>
              )}

              {error && (
                <div className="text-red-400 text-[13px] font-medium px-2 text-center animate-in fade-in slide-in-from-top-2">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full group flex items-center justify-center gap-2 bg-white hover:bg-zinc-200 text-zinc-950 font-semibold rounded-full px-6 py-4 mt-6 transition-all duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0e14] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{isLoading ? 'Đang giải mã...' : isCreating ? 'Khởi tạo' : 'Mở khóa'}</span>
                {!isLoading && (
                  isCreating
                    ? <ArrowRight size={16} strokeWidth={2} className="transition-transform duration-200 group-hover:translate-x-0.5" />
                    : <Unlock size={16} strokeWidth={2} className="transition-transform duration-200 group-hover:scale-105" />
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Footer Link */}
        <div className="mt-6 text-center animate-in fade-in duration-1000 delay-300 fill-mode-both">
          <button
            type="button"
            onClick={() => {
              setIsCreating(!isCreating);
              setError('');
              setNotice('');
              setPassword('');
              setConfirmPassword('');
            }}
            className="text-[10px] text-zinc-500 hover:text-white transition-colors uppercase tracking-[0.15em] font-medium"
          >
            {isCreating ? 'Đã có Vault? Mở khóa ngay' : 'Chưa có Vault? Tạo mới'}
          </button>
          
          {canImport && isCreating && !isLoading && (
            <div className="mt-4">
              <RestoreBackup initial onRestored={message => {
                setCanImport(false);
                setIsCreating(false);
                setPassword('');
                setConfirmPassword('');
                setError('');
                setNotice(message);
              }} />
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
