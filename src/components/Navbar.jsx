import { Link, useLocation } from 'react-router-dom';
import { FileText, LayoutGrid } from 'lucide-react';
import ThemeToggle from './ThemeToggle';

export default function Navbar() {
  const location = useLocation();
  const isHome = location.pathname === '/';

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
          <span className="brand-tagline">Free Private Browser PDF Tools</span>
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
