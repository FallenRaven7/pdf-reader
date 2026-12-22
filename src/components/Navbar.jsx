import { Link, useLocation } from 'react-router-dom';
import { FileText, HardDrive, LayoutGrid } from 'lucide-react';
import { useDesktop } from '../context/desktopStore';
import ThemeToggle from './ThemeToggle';

export default function Navbar() {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const { isDesktop, appInfo } = useDesktop();

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="row-wrap">
          <Link to="/" className="brand-link">
            <span className="brand-badge" aria-hidden="true">
              <FileText size={19} strokeWidth={2.3} />
            </span>
            <span>DailyPDF</span>
          </Link>
          <span className="brand-tagline">
            {isDesktop ? 'Desktop PDF Reader & Toolkit' : 'Free Private Browser PDF Tools'}
          </span>
          {isDesktop && (
            <span className="desktop-badge" title="Running offline on Windows">
              <HardDrive size={12} />
              <span>Desktop Offline{appInfo?.version ? ` v${appInfo.version}` : ''}</span>
            </span>
          )}
        </div>

        <nav className="navbar-actions" aria-label="Primary navigation">
          {!isHome && (
            <Link to="/" className="nav-pill-link">
              <LayoutGrid size={15} />
              <span>All Tools</span>
            </Link>
          )}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
