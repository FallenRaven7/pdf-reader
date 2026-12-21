import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShieldCheck, X } from 'lucide-react';
import { TOOLS, TOOL_CATEGORIES } from '../data/tools';

export default function Home() {
  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');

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

  return (
    <div>
      <section className="hero">
        <div className="hero-pill">
          <ShieldCheck size={15} />
          <span>100% Browser-Based • No Uploads • Free Forever</span>
        </div>
        <h1 className="hero-title">
          Free Private PDF Tools — Right in Your Browser
        </h1>
        <p className="hero-subtitle">
          Merge, split, compress, convert, rotate, watermark, sign, and read PDFs
          instantly. Your documents never leave your device.
        </p>

        <div className="search-box">
          <Search size={18} className="search-icon" />
          <input
            type="search"
            className="search-input"
            placeholder="Search tools (e.g., merge, compress, word, sign)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search PDF tools"
          />
          {query && (
            <button
              type="button"
              className="search-clear"
              onClick={() => setQuery('')}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </section>

      <div className="category-bar" role="tablist" aria-label="Tool categories">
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

      {filteredTools.length === 0 ? (
        <div className="panel" style={{ textAlign: 'center', padding: '2.5rem 1rem' }}>
          <p style={{ margin: '0 0 0.75rem', fontWeight: 600 }}>
            No tools match &ldquo;{query}&rdquo;
          </p>
          <button
            type="button"
            className="btn btn-secondary"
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
                    <Icon size={22} />
                  </div>
                  <span className="tool-category-tag">{tool.category}</span>
                </div>
                <h2 className="tool-card-title">{tool.title}</h2>
                <p className="tool-card-desc">{tool.description}</p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
