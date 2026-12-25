import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  ChevronRight,
  LayoutGrid,
  MessageSquare,
  Trash2,
  X,
} from 'lucide-react';
import { TOOLS } from '../../data/tools';

function SidebarThumb({ pdfDoc, pageMeta, displayIndex, active, onSelect }) {
  const canvasRef = useRef(null);
  const btnRef = useRef(null);
  const [visible, setVisible] = useState(displayIndex <= 8);

  useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setVisible(true);
      },
      { rootMargin: '250px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function drawThumb() {
      if (!pdfDoc || !visible) return;
      try {
        const page = await pdfDoc.getPage(pageMeta.originalIndex + 1);
        if (cancelled) return;
        const rot = (page.rotate + (pageMeta.rotationDelta || 0) + 360) % 360;
        const base = page.getViewport({ scale: 1, rotation: rot });
        const thumbScale = 155 / base.width;
        const viewport = page.getViewport({ scale: thumbScale, rotation: rot });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // ignore cancel
      }
    }

    drawThumb();
    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageMeta.originalIndex, pageMeta.rotationDelta, visible]);

  return (
    <button
      ref={btnRef}
      type="button"
      className={`reader-thumb-btn ${active ? 'active' : ''}`}
      onClick={() => onSelect(displayIndex)}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: 'auto', borderRadius: '6px', background: '#fff' }}
      />
      <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>Page {displayIndex}</span>
    </button>
  );
}

export function LeftAllToolsPanel({ open, onClose }) {
  if (!open) return null;
  const sidebarTools = TOOLS.filter((t) => t.id !== 'reader');

  return (
    <aside className="acrobat-left-panel" aria-label="All PDF tools">
      <div className="acrobat-panel-header">
        <span>All tools</span>
        <button
          type="button"
          className="acrobat-tab-close"
          onClick={onClose}
          aria-label="Close tools panel"
        >
          <X size={16} />
        </button>
      </div>

      <div className="acrobat-tools-list">
        {sidebarTools.map((tool) => {
          const Icon = tool.icon;
          return (
            <Link key={tool.id} to={tool.path} className="acrobat-tool-link">
              <Icon size={16} color={tool.accent} style={{ flexShrink: 0 }} />
              <span>{tool.title}</span>
            </Link>
          );
        })}
      </div>
    </aside>
  );
}

export function RightInspector({
  rightTab,
  onToggleTab,
  activeTabData,
  currentPage,
  onJumpToPage,
  onDeleteAnnotation,
}) {
  const pages = activeTabData?.pages || [];
  const outline = activeTabData?.outline || [];
  const annotationsByPageId = activeTabData?.annotationsByPageId || {};

  const flatAnnotations = [];
  pages.forEach((p, idx) => {
    const list = annotationsByPageId[p.id] || [];
    list.forEach((ann) => {
      flatAnnotations.push({ ...ann, pageId: p.id, displayPage: idx + 1 });
    });
  });

  return (
    <>
      {rightTab && (
        <aside className="acrobat-right-drawer" aria-label="Document inspector">
          <div className="acrobat-panel-header">
            <span>
              {rightTab === 'thumbnails'
                ? 'Page Thumbnails'
                : rightTab === 'bookmarks'
                ? 'Bookmarks'
                : `Annotations (${flatAnnotations.length})`}
            </span>
            <button
              type="button"
              className="acrobat-tab-close"
              onClick={() => onToggleTab(rightTab)}
              aria-label="Close panel"
            >
              <X size={16} />
            </button>
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '0.6rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            {rightTab === 'thumbnails' &&
              (activeTabData?.pdfDoc ? (
                pages.map((p, idx) => (
                  <SidebarThumb
                    key={p.id}
                    pdfDoc={activeTabData.pdfDoc}
                    pageMeta={p}
                    displayIndex={idx + 1}
                    active={currentPage === idx + 1}
                    onSelect={onJumpToPage}
                  />
                ))
              ) : (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.5rem' }}>
                  Open a PDF to view page thumbnails.
                </p>
              ))}

            {rightTab === 'bookmarks' &&
              (outline.length > 0 ? (
                outline.map((item, i) => (
                  <button
                    key={`${item.title}-${i}`}
                    type="button"
                    className="outline-item-btn"
                    style={{ paddingLeft: `${0.55 + item.level * 0.75}rem` }}
                    onClick={() => item.pageNumber && onJumpToPage(item.pageNumber)}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </span>
                    {item.pageNumber ? (
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        p.{item.pageNumber}
                      </span>
                    ) : (
                      <ChevronRight size={13} />
                    )}
                  </button>
                ))
              ) : (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.5rem' }}>
                  No embedded bookmarks found in this PDF.
                </p>
              ))}

            {rightTab === 'annotations' &&
              (flatAnnotations.length > 0 ? (
                flatAnnotations.map((ann) => (
                  <div
                    key={ann.id}
                    style={{
                      padding: '0.5rem 0.6rem',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-elevated)',
                      fontSize: '0.8rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    <div className="row-between">
                      <button
                        type="button"
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--accent)',
                          fontWeight: 700,
                          padding: 0,
                          fontSize: '0.76rem',
                        }}
                        onClick={() => onJumpToPage(ann.displayPage)}
                      >
                        Page {ann.displayPage} • {ann.type.toUpperCase()}
                      </button>
                      <button
                        type="button"
                        className="acrobat-tab-close"
                        onClick={() => onDeleteAnnotation(ann.pageId, ann.id)}
                        title="Delete annotation"
                      >
                        <Trash2 size={13} color="var(--danger)" />
                      </button>
                    </div>
                    {ann.text && <div style={{ wordBreak: 'break-word' }}>{ann.text}</div>}
                  </div>
                ))
              ) : (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', padding: '0.5rem' }}>
                  Use Highlight, Note, Draw, or Text on the left toolbar to annotate this PDF.
                </p>
              ))}
          </div>
        </aside>
      )}

      <div className="acrobat-right-rail" aria-label="Inspector toggles">
        <button
          type="button"
          className={`acrobat-rail-btn ${rightTab === 'thumbnails' ? 'active' : ''}`}
          onClick={() => onToggleTab('thumbnails')}
          title="Page thumbnails"
        >
          <LayoutGrid size={17} />
        </button>
        <button
          type="button"
          className={`acrobat-rail-btn ${rightTab === 'bookmarks' ? 'active' : ''}`}
          onClick={() => onToggleTab('bookmarks')}
          title="Bookmarks / Outline"
        >
          <Bookmark size={17} />
        </button>
        <button
          type="button"
          className={`acrobat-rail-btn ${rightTab === 'annotations' ? 'active' : ''}`}
          onClick={() => onToggleTab('annotations')}
          title="Comments & Annotations"
        >
          <MessageSquare size={17} />
        </button>
      </div>
    </>
  );
}
