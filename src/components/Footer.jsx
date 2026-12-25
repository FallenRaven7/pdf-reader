import { useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useDesktop } from '../context/desktopStore';

export default function Footer() {
  const { isDesktop, appInfo } = useDesktop();
  const location = useLocation();

  if (location.pathname === '/reader') {
    return null;
  }

  return (
    <footer className="footer">
      <div className="footer-inner">
        <ShieldCheck size={16} />
        <span>
          {isDesktop
            ? `DailyPDF Desktop${appInfo?.version ? ` v${appInfo.version}` : ''} — 100% offline processing on your PC — nothing leaves your device.`
            : 'DailyPDF — All files are processed locally inside your browser — nothing is uploaded to any server.'}
        </span>
      </div>
    </footer>
  );
}
