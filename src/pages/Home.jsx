import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Clock,
  FileText,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { useDesktop } from '../context/desktopStore';
import { TOOLS, TOOL_CATEGORIES } from '../data/tools';
import { desktopPayloadToFile, emitDesktopToast } from '../utils/desktop';
import { formatBytes } from '../utils/file';
import {
  clearRecentFiles,
  formatRelativeTime,
  getRecentFiles,
  toggleStarRecentFile,
} from '../utils/recentFiles';

const RECOMMENDED_IDS = ['reader', 'sign', 'merge', 'split', 'pdf-to-word'];

export default function Home() {
  const navigate = useNavigate();
  const { isDesktop } = useDesktop();
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [sidebarView, setSidebarView] = useState('all'); // all | recent | starred
  const [recentFiles, setRecentFiles] = useState(() => getRecentFiles());
  const [recentLayout, setRecentLayout] = useState('list'); // list | grid

  const recommendedTools = useMemo(
    () => RECOMMENDED_IDS.map((id) => TOOLS.find((t) => t.id === id)).filter(Boolean),
    []
  );

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      const matchesCategory =
        activeCategory === 'All' || tool.category === activeCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q)
      );
    });
  }, [query, activeCategory]);

  const displayedRecent = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recentFiles.filter((item) => {
      if (sidebarView === 'starred' && !item.starred) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q);
    });
  }, [recentFiles, sidebarView, query]);

  const handleOpenRecent = async (item) => {
    if (isDesktop && item.desktopPath) {
      try {
        const payload = await window.dailyPdfDesktop.readPdf(item.desktopPath);
        const file = desktopPayloadToFile(payload);
        if (file) {
          // Open via reader by triggering external pdf flow or navigating
          navigate('/reader', { state: { desktopPath: item.desktopPath } });
          return;
        }
      } catch {
        emitDesktopToast({
          variant: 'error',
          title: 'File not found on disk',
          detail: item.desktopPath,
        });
      }
    }
    navigate('/reader');
  };

  const handleToggleStar = (e, id) => {
    e.stopPropagation();
    setRecentFiles(toggleStarRecentFile(id));
  };

  const handleClearRecent = () => {
    setRecentFiles(clearRecentFiles());
  };

  return (
    <div className="acrobat-home-shell">
      {/* Left Acrobat-style Sidebar */}
      <aside className="acrobat-home-sidebar" aria-label="Workspace navigation">
        <div className="stack-sm">
          <div className="home-nav-group">
            <button
              type="button"
              className={`home-nav-btn ${sidebarView === 'all' && activeCategory === 'All' ? 'active' : ''}`}
              onClick={() => {
                setSidebarView('all');
                setActiveCategory('All');
              }}
            >
              <span className="home-nav-label">
                <LayoutGrid size={16} />
                <span>Home & Tools</span>
              </span>
            </button>

            <button
              type="button"
              className={`home-nav-btn ${sidebarView === 'recent' ? 'active' : ''}`}
              onClick={() => setSidebarView('recent')}
            >
              <span className="home-nav-label">
                <Clock size={16} />
                <span>Recent</span>
              </span>
              {recentFiles.length > 0 && (
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  {recentFiles.length}
                </span>
              )}
            </button>

            <button
              type="button"
              className={`home-nav-btn ${sidebarView === 'starred' ? 'active' : ''}`}
              onClick={() => setSidebarView('starred')}
            >
              <span className="home-nav-label">
                <Star size={16} />
                <span>Starred</span>
              </span>
            </button>
          </div>

          <div className="home-nav-heading">Tool Categories</div>
          <div className="home-nav-group">
            {TOOL_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
              <button
                key={cat}
                type="button"
                className={`home-nav-btn ${
                  sidebarView === 'all' && activeCategory === cat ? 'active' : ''
                }`}
                onClick={() => {
                  setSidebarView('all');
                  setActiveCategory(cat);
                }}
              >
                <span>{cat}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="home-sidebar-card">
          <div className="row-wrap" style={{ gap: '0.4rem' }}>
            <ShieldCheck size={16} color="var(--accent)" />
            <h3>100% Free & Private</h3>
          </div>
          <p>
            Every tool runs locally on your device. No account, no cloud uploads, and no limits.
          </p>
          <button
            type="button"
            className="pill-cta"
            style={{ width: 'fit-content' }}
            onClick={() => navigate('/reader')}
          >
            <BookOpen size={14} />
            <span>Open Reader</span>
          </button>
        </div>
      </aside>

      {/* Main Acrobat Home Dashboard */}
      <div className="acrobat-home-main">
        {sidebarView === 'all' && (
          <div className="home-top-row">
            <section className="recommended-panel" aria-label="Recommended tools">
              <div className="row-between">
                <strong style={{ fontSize: '0.96rem' }}>Recommended tools for you</strong>
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent-link)',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                  }}
                  onClick={() => {
                    setActiveCategory('All');
                    setQuery('');
                  }}
                >
                  See all tools
                </button>
              </div>

              <div className="recommended-grid">
                {recommendedTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <Link key={tool.id} to={tool.path} className="recommended-item">
                      <div className="recommended-item-head">
                        <Icon size={17} color={tool.accent} />
                        <span>{tool.title}</span>
                      </div>
                      <div className="recommended-item-desc">{tool.description}</div>
                      <span className="recommended-link">Use now</span>
                    </Link>
                  );
                })}
              </div>
            </section>

            <section className="quick-action-panel">
              <div className="stack-sm">
                <strong style={{ fontSize: '0.95rem' }}>Convert Images to PDF</strong>
                <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Combine JPG, PNG, and WebP photos into a clean A4 or Letter PDF in seconds.
                </p>
              </div>
              <Link
                to="/images-to-pdf"
                className="btn btn-secondary btn-sm"
                style={{ width: 'fit-content', borderRadius: '999px', padding: '0.4rem 1rem' }}
              >
                Get started
              </Link>
            </section>
          </div>
        )}

        {/* Search & Filter Row */}
        <div className="home-toolbar-row">
          {sidebarView === 'all' ? (
            <div className="home-pill-filters" role="tablist" aria-label="Tool categories">
              {TOOL_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === category}
                  className={`category-pill ${activeCategory === category ? 'active' : ''}`}
                  onClick={() => setActiveCategory(category)}
                >
                  {category}
                </button>
              ))}
            </div>
          ) : (
            <strong style={{ fontSize: '1.05rem' }}>
              {sidebarView === 'starred' ? 'Starred Files' : 'Recent Files'}
            </strong>
          )}

          <div className="search-box" style={{ margin: 0, width: '100%', maxWidth: '340px' }}>
            <Search size={16} className="search-icon" />
            <input
              type="search"
              className="search-input"
              style={{ padding: '0.52rem 2.2rem 0.52rem 2.4rem', fontSize: '0.86rem' }}
              placeholder={
                sidebarView === 'all' ? 'Search PDF tools...' : 'Filter recent files...'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search"
            />
            {query && (
              <button
                type="button"
                className="search-clear"
                onClick={() => setQuery('')}
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* All 12 Tools Grid */}
        {sidebarView === 'all' && (
          filteredTools.length === 0 ? (
            <div className="panel" style={{ textAlign: 'center', padding: '2rem 1rem' }}>
              <p style={{ margin: '0 0 0.75rem', fontWeight: 600 }}>
                No tools match &ldquo;{query}&rdquo;
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('All');
                }}
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="tools-grid">
              {filteredTools.map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.id}
                    to={tool.path}
                    className="tool-card"
                    style={{ '--tool-accent': tool.accent }}
                  >
                    <div className="tool-card-top">
                      <div className="tool-icon-wrap">
                        <Icon size={21} />
                      </div>
                      <span className="tool-category-tag">{tool.category}</span>
                    </div>
                    <h2 className="tool-card-title">{tool.title}</h2>
                    <p className="tool-card-desc">{tool.description}</p>
                  </Link>
                );
              })}
            </div>
          )
        )}

        {/* Recent Files Section */}
        <section className="recent-section" aria-label="Recent PDF files">
          <div className="row-between">
            <strong style={{ fontSize: '0.98rem' }}>
              {sidebarView === 'starred' ? 'Starred' : 'Recent'}
            </strong>
            <div className="row-wrap" style={{ gap: '0.45rem' }}>
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: '32px', minHeight: '32px', padding: '0.25rem' }}
                onClick={() => setRecentLayout('list')}
                title="List view"
              >
                <List size={15} color={recentLayout === 'list' ? 'var(--accent)' : undefined} />
              </button>
              <button
                type="button"
                className="icon-btn"
                style={{ minWidth: '32px', minHeight: '32px', padding: '0.25rem' }}
                onClick={() => setRecentLayout('grid')}
                title="Grid view"
              >
                <LayoutGrid
                  size={15}
                  color={recentLayout === 'grid' ? 'var(--accent)' : undefined}
                />
              </button>
              {recentFiles.length > 0 && (
                <button
                  type="button"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent-link)',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                  }}
                  onClick={handleClearRecent}
                >
                  Clear recent
                </button>
              )}
            </div>
          </div>

          {displayedRecent.length === 0 ? (
            <div className="panel row-between" style={{ padding: '1rem 1.25rem' }}>
              <span style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
                {sidebarView === 'starred'
                  ? 'No starred files yet. Star any recent PDF to pin it here.'
                  : 'No recent PDFs yet. Open a document in DailyPDF Reader to see it here.'}
              </span>
              <button type="button" className="pill-cta" onClick={() => navigate('/reader')}>
                <FolderOpen size={14} />
                <span>Open PDF</span>
              </button>
            </div>
          ) : recentLayout === 'list' ? (
            <table className="recent-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Storage</th>
                  <th>Opened</th>
                  <th>Size</th>
                  <th style={{ width: '48px' }} />
                </tr>
              </thead>
              <tbody>
                {displayedRecent.map((item) => (
                  <tr
                    key={item.id}
                    className="recent-row"
                    onClick={() => handleOpenRecent(item)}
                  >
                    <td>
                      <div className="row-wrap" style={{ gap: '0.7rem' }}>
                        <div className="recent-file-badge">
                          <FileText size={16} />
                        </div>
                        <div>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            PDF{item.pageCount ? ` • ${item.pageCount} pages` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {item.desktopPath ? 'Local PC' : 'Browser'}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {formatRelativeTime(item.openedAt)}
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{formatBytes(item.size)}</td>
                    <td>
                      <button
                        type="button"
                        className="acrobat-tab-close"
                        onClick={(e) => handleToggleStar(e, item.id)}
                        title={item.starred ? 'Unstar' : 'Star file'}
                        aria-label={item.starred ? 'Unstar file' : 'Star file'}
                      >
                        <Star
                          size={15}
                          fill={item.starred ? '#f59e0b' : 'none'}
                          color={item.starred ? '#f59e0b' : 'var(--text-muted)'}
                        />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="tools-grid">
              {displayedRecent.map((item) => (
                <div
                  key={item.id}
                  className="tool-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleOpenRecent(item)}
                >
                  <div className="tool-card-top">
                    <div className="recent-file-badge">
                      <FileText size={17} />
                    </div>
                    <button
                      type="button"
                      className="acrobat-tab-close"
                      onClick={(e) => handleToggleStar(e, item.id)}
                    >
                      <Star
                        size={15}
                        fill={item.starred ? '#f59e0b' : 'none'}
                        color={item.starred ? '#f59e0b' : 'var(--text-muted)'}
                      />
                    </button>
                  </div>
                  <div className="tool-card-title" style={{ wordBreak: 'break-word' }}>
                    {item.name}
                  </div>
                  <div className="tool-card-desc">
                    {formatRelativeTime(item.openedAt)} • {formatBytes(item.size)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
