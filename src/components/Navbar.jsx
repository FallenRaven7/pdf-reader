import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FileText, HardDrive, Home as HomeIcon, LayoutGrid, Plus } from 'lucide-react';
import { useDesktop } from '../context/desktopStore';
import ThemeToggle from './ThemeToggle';

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';
  const { isDesktop, appInfo } = useDesktop();

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="row-wrap" style={{ gap: '0.65rem' }}>
          <Link to="/" className="brand-link">
            <span className="brand-badge" aria-hidden="true">
              <FileText size={17} strokeWidth={2.3} />
            </span>
            <span>DailyPDF</span>
          </Link>

          <Link
            to="/"
            className="icon-btn"
            style={{ minWidth: '34px', minHeight: '34px', padding: '0.3rem 0.5rem' }}
            title="Home"
            aria-label="Home"
          >
            <HomeIcon size={15} />
          </Link>

          <button
            type="button"
            className="nav-pill-link"
            style={{ padding: '0.34rem 0.72rem' }}
            onClick={() => navigate('/reader')}
          >
            <Plus size={14} />
            <span>Open PDF</span>
          </button>

          <span className="brand-tagline">
            {isDesktop ? 'Welcome to DailyPDF Desktop' : 'Welcome to DailyPDF'}
          </span>

          {isDesktop && (
            <span className="desktop-badge" title="Running offline on Windows">
              <HardDrive size={12} />
              <span>Offline{appInfo?.version ? ` v${appInfo.version}` : ''}</span>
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
