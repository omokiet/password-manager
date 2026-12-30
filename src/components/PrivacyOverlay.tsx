interface PrivacyOverlayProps {
  isVisible: boolean;
}

export default function PrivacyOverlay({ isVisible }: PrivacyOverlayProps) {
  if (!isVisible) return null;

  return (
    <div 
      data-testid="privacy-overlay"
      className="fixed inset-0 z-[200] bg-[#080a0e] flex flex-col items-center justify-center select-none cursor-default"
      aria-hidden="true"
    >
      <img src="/icon.svg" alt="" className="w-16 h-16 mb-4 opacity-90 animate-pulse" />
      <p className="text-zinc-300 text-sm font-medium tracking-wide">Vault đang được bảo vệ</p>
    </div>
  );
}

