import { useIsMobile } from '../shared/hooks/useIsMobile';
import { useVault } from '../shared/hooks/useVault';
import DesktopDashboard from '../desktop/DesktopDashboard';
import MobileDashboard from '../mobile/MobileDashboard';

interface Props {
  onLock: (notice?: string) => void;
}

export default function Dashboard({ onLock }: Props) {
  const isMobile = useIsMobile();
  // State nằm ở đây để thu nhỏ cửa sổ (đổi layout) không làm mất nội dung đang sửa.
  const vault = useVault({ onLock });
  const Layout = isMobile ? MobileDashboard : DesktopDashboard;
  return <Layout vault={vault} onLock={onLock} />;
}
