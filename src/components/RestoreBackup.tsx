import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { invoke } from '@tauri-apps/api/core';
import type { CloudBackupItem } from '../shared/types';

interface Props {
  initial?: boolean;
  cloud?: CloudBackupItem | null;
  onClose?: () => void;
  onRestored: (notice: string) => void;
}

export default function RestoreBackup({ initial = false, cloud, onClose, onRestored }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setFile(null);
    setPassword('');
    setError('');
    onClose?.();
  };

  const restore = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password || busy || (!file && !cloud)) return;
    setBusy(true);
    setError('');
    try {
      if (cloud) {
        await invoke('gdrive_restore_backup', { fileId: cloud.id, password });
      } else if (file) {
        await invoke('import_backup', { backupJson: await file.text(), password, initial });
      }
      close();
      onRestored(cloud
        ? 'Khôi phục từ Google Drive thành công! Vui lòng mở khóa bằng mật khẩu chủ của bản sao lưu.'
        : 'Đã khôi phục Vault. Vui lòng mở khóa bằng mật khẩu chủ của bản sao lưu.');
    } catch (err) {
      const message = String(err);
      if (message.startsWith('Vault đã khóa.')) {
        close();
        onRestored(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
      setPassword('');
    }
  };

  if (!file && !cloud) {
    return (
      <>
        <button type="button" onClick={() => input.current?.click()}
          className="w-full rounded-2xl border border-white/10 px-4 py-3 text-sm text-zinc-300 hover:bg-white/10">
          Khôi phục từ bản sao lưu
        </button>
        <input ref={input} type="file" accept=".vaultbak" className="hidden"
          aria-label="Chọn tệp sao lưu" onChange={event => {
            setFile(event.target.files?.[0] ?? null);
            event.target.value = '';
          }} />
      </>
    );
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xl">
      <form role="dialog" aria-modal="true" aria-labelledby="restore-title" onSubmit={restore}
        className="w-full max-w-md max-h-full overflow-y-auto space-y-5 rounded-3xl border border-purple-500/20 bg-[#0f0f0f] p-6 text-left text-zinc-100 shadow-2xl">
        <h3 id="restore-title" className="font-medium">Xác nhận khôi phục {cloud ? 'từ Google Drive' : 'từ tệp'}</h3>
        <p className="break-all text-sm text-zinc-300">{cloud?.name ?? file?.name}</p>
        {!initial && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300">
          Bản sao lưu sẽ thay thế toàn bộ dữ liệu hiện tại. Sau khi khôi phục, Vault sẽ tự khóa.
        </p>}
        <label className="block text-sm">
          Mật khẩu chủ của bản sao lưu
          <input type="password" required autoFocus autoComplete="off" disabled={busy}
            className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3"
            value={password} onChange={e => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={close} disabled={busy}
            className="flex-1 rounded-xl bg-white/5 py-3 text-sm">Hủy</button>
          <button type="submit" disabled={busy || !password}
            className="flex-1 rounded-xl bg-purple-600 py-3 text-sm disabled:opacity-50">
            {busy ? 'Đang khôi phục...' : 'Khôi phục ngay'}
          </button>
        </div>
      </form>
    </div>, document.body
  );
}
