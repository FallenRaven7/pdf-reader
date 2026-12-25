import { useEffect, useRef, useState } from 'react';
import { MessageSquare, Trash2 } from 'lucide-react';
import { pdfjsLib } from '../../utils/pdfjs';

export default function ReaderPage({
  pdfDoc,
  pageMeta,
  displayIndex,
  scale,
  activeTool,
  activeColor,
  annotations,
  searchQuery,
  isActiveSearchPage,
  onAddAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  registerRef,
}) {
  const frameRef = useRef(null);
  const canvasRef = useRef(null);
  const textLayerRef = useRef(null);
  const [visible, setVisible] = useState(displayIndex <= 3);
  const [dims, setDims] = useState({ width: 612 * scale, height: 792 * scale });

  // Draft states for interactive tools
  const [draftRect, setDraftRect] = useState(null);
  const [draftStroke, setDraftStroke] = useState(null);
  const [pendingEditor, setPendingEditor] = useState(null); // { id?, type: 'text'|'note', x, y, text }
  const dragOriginRef = useRef(null);

  useEffect(() => {
    registerRef(pageMeta.id, frameRef.current);
    return () => registerRef(pageMeta.id, null);
  }, [pageMeta.id, registerRef]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '550px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Render Canvas + PDF.js TextLayer
  useEffect(() => {
    let cancelled = false;
    let renderTask = null;
    let textLayerInstance = null;

    async function draw() {
      if (!pdfDoc || !visible) return;
      try {
        const page = await pdfDoc.getPage(pageMeta.originalIndex + 1);
        if (cancelled) return;

        const rot = (page.rotate + (pageMeta.rotationDelta || 0) + 360) % 360;
        const viewport = page.getViewport({ scale, rotation: rot });
        setDims({ width: viewport.width, height: viewport.height });

        const canvas = canvasRef.current;
        if (!canvas) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, viewport.width, viewport.height);

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (cancelled) return;

        const textContainer = textLayerRef.current;
        if (textContainer) {
          textContainer.innerHTML = '';
          textContainer.style.setProperty('--total-scale-factor', String(viewport.scale));
          pdfjsLib.setLayerDimensions(textContainer, viewport);

          const textContent = await page.getTextContent();
          if (cancelled) return;

          textLayerInstance = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textContainer,
            viewport,
          });
          await textLayerInstance.render();
          if (cancelled) return;

          // Highlight matching text spans
          const q = (searchQuery || '').trim().toLowerCase();
          if (q) {
            textContainer.querySelectorAll('span').forEach((span) => {
              if (span.textContent && span.textContent.toLowerCase().includes(q)) {
                span.classList.add('pdf-search-hit');
                if (isActiveSearchPage) span.classList.add('active-hit');
              }
            });
          }
        }
      } catch (err) {
        if (err?.name !== 'RenderingCancelledException') {
          // Ignore cancelled renders
        }
      }
    }

    draw();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
      if (textLayerInstance) {
        try {
          textLayerInstance.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageMeta.originalIndex, pageMeta.rotationDelta, scale, visible, searchQuery, isActiveSearchPage]);

  // Update search highlight classes smoothly without full canvas re-render
  useEffect(() => {
    const textContainer = textLayerRef.current;
    if (!textContainer) return;
    const q = (searchQuery || '').trim().toLowerCase();
    textContainer.querySelectorAll('span').forEach((span) => {
      span.classList.remove('pdf-search-hit', 'active-hit');
      if (q && span.textContent && span.textContent.toLowerCase().includes(q)) {
        span.classList.add('pdf-search-hit');
        if (isActiveSearchPage) span.classList.add('active-hit');
      }
    });
  }, [searchQuery, isActiveSearchPage]);

  const getNormPoint = (e) => {
    const rect = frameRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const isAnnotationInteractive =
    activeTool === 'highlight' ||
    activeTool === 'draw' ||
    activeTool === 'text' ||
    activeTool === 'note';

  const handleLayerPointerDown = (e) => {
    if (!isAnnotationInteractive || e.button !== 0) return;
    if (e.target.closest('.acrobat-inline-editor, .acrobat-note-pin, .acrobat-text-ann')) {
      return;
    }

    const pt = getNormPoint(e);
    if (activeTool === 'text' || activeTool === 'note') {
      setPendingEditor({ type: activeTool, x: pt.x, y: pt.y, text: '' });
      return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);
    if (activeTool === 'highlight') {
      dragOriginRef.current = pt;
      setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    } else if (activeTool === 'draw') {
      setDraftStroke([pt]);
    }
  };

  const handleLayerPointerMove = (e) => {
    if (activeTool === 'highlight' && dragOriginRef.current) {
      const pt = getNormPoint(e);
      const o = dragOriginRef.current;
      setDraftRect({
        x: Math.min(o.x, pt.x),
        y: Math.min(o.y, pt.y),
        w: Math.abs(pt.x - o.x),
        h: Math.abs(pt.y - o.y),
      });
    } else if (activeTool === 'draw' && draftStroke) {
      const pt = getNormPoint(e);
      setDraftStroke((prev) => (prev ? [...prev, pt] : [pt]));
    }
  };

  const handleLayerPointerUp = () => {
    if (activeTool === 'highlight' && dragOriginRef.current) {
      if (draftRect && draftRect.w > 0.01 && draftRect.h > 0.008) {
        onAddAnnotation(pageMeta.id, {
          type: 'highlight',
          color: activeColor,
          ...draftRect,
        });
      }
      dragOriginRef.current = null;
      setDraftRect(null);
    } else if (activeTool === 'draw' && draftStroke) {
      if (draftStroke.length > 1) {
        onAddAnnotation(pageMeta.id, {
          type: 'stroke',
          color: activeColor,
          strokeWidth: 2.5,
          points: draftStroke,
        });
      }
      setDraftStroke(null);
    }
  };

  const savePendingEditor = () => {
    if (!pendingEditor) return;
    const trimmed = pendingEditor.text.trim();
    if (pendingEditor.id) {
      if (trimmed) {
        onUpdateAnnotation(pageMeta.id, pendingEditor.id, { text: trimmed });
      } else {
        onDeleteAnnotation(pageMeta.id, pendingEditor.id);
      }
    } else if (trimmed) {
      onAddAnnotation(pageMeta.id, {
        type: pendingEditor.type,
        x: pendingEditor.x,
        y: pendingEditor.y,
        text: trimmed,
        color: pendingEditor.type === 'text' ? activeColor : '#f59e0b',
        fontSize: 15,
      });
    }
    setPendingEditor(null);
  };

  return (
    <div
      ref={frameRef}
      data-page-id={pageMeta.id}
      data-display-page={displayIndex}
      className="acrobat-page-frame"
      style={{
        width: `${Math.floor(dims.width)}px`,
        height: `${Math.floor(dims.height)}px`,
        cursor:
          activeTool === 'hand'
            ? 'grab'
            : activeTool === 'draw' || activeTool === 'highlight'
            ? 'crosshair'
            : activeTool === 'text' || activeTool === 'note'
            ? 'copy'
            : 'auto',
      }}
    >
      <canvas ref={canvasRef} />
      <div
        ref={textLayerRef}
        className="textLayer"
        style={{
          pointerEvents: activeTool === 'select' ? 'auto' : 'none',
        }}
      />

      <div
        className={`acrobat-annotation-layer ${isAnnotationInteractive ? 'interactive' : ''}`}
        onPointerDown={handleLayerPointerDown}
        onPointerMove={handleLayerPointerMove}
        onPointerUp={handleLayerPointerUp}
      >
        {/* SVG Layer for highlights and ink strokes */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          {annotations
            .filter((a) => a.type === 'highlight')
            .map((a) => (
              <rect
                key={a.id}
                x={a.x * 100}
                y={a.y * 100}
                width={a.w * 100}
                height={a.h * 100}
                fill={a.color || '#fde047'}
                fillOpacity={0.38}
                rx={0.4}
              />
            ))}

          {annotations
            .filter((a) => a.type === 'stroke' && a.points?.length > 1)
            .map((a) => (
              <polyline
                key={a.id}
                fill="none"
                stroke={a.color || '#ef4444'}
                strokeWidth="0.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={a.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
              />
            ))}

          {draftRect && (
            <rect
              x={draftRect.x * 100}
              y={draftRect.y * 100}
              width={draftRect.w * 100}
              height={draftRect.h * 100}
              fill={activeColor}
              fillOpacity={0.38}
            />
          )}

          {draftStroke && draftStroke.length > 1 && (
            <polyline
              fill="none"
              stroke={activeColor}
              strokeWidth="0.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={draftStroke.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
            />
          )}
        </svg>

        {/* Text Annotations */}
        {annotations
          .filter((a) => a.type === 'text')
          .map((a) => (
            <div
              key={a.id}
              className="acrobat-text-ann"
              onClick={(e) => {
                e.stopPropagation();
                setPendingEditor({
                  id: a.id,
                  type: 'text',
                  x: a.x,
                  y: a.y,
                  text: a.text,
                });
              }}
              style={{
                left: `${a.x * 100}%`,
                top: `${a.y * 100}%`,
                color: a.color || '#dc2626',
                fontSize: `${Math.max(10, (a.fontSize || 15) * scale)}px`,
              }}
              title="Click to edit or delete text"
            >
              {a.text}
            </div>
          ))}

        {/* Sticky Note Pins */}
        {annotations
          .filter((a) => a.type === 'note')
          .map((a) => (
            <button
              key={a.id}
              type="button"
              className="acrobat-note-pin"
              style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
              title={a.text}
              onClick={(e) => {
                e.stopPropagation();
                setPendingEditor({
                  id: a.id,
                  type: 'note',
                  x: a.x,
                  y: a.y,
                  text: a.text,
                });
              }}
            >
              <MessageSquare size={12} />
            </button>
          ))}

        {/* Inline Editor Popover */}
        {pendingEditor && (
          <div
            className="acrobat-inline-editor"
            style={{
              left: `${Math.min(72, pendingEditor.x * 100)}%`,
              top: `${Math.min(78, pendingEditor.y * 100)}%`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <span style={{ fontSize: '0.75rem', fontWeight: 700 }}>
              {pendingEditor.type === 'note' ? 'Sticky Note' : 'Text Annotation'}
            </span>
            <textarea
              autoFocus
              rows={2}
              className="textarea"
              style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem' }}
              placeholder={pendingEditor.type === 'note' ? 'Write a comment...' : 'Type text...'}
              value={pendingEditor.text}
              onChange={(e) =>
                setPendingEditor((prev) => (prev ? { ...prev, text: e.target.value } : null))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  savePendingEditor();
                } else if (e.key === 'Escape') {
                  setPendingEditor(null);
                }
              }}
            />
            <div className="row-between">
              {pendingEditor.id ? (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    onDeleteAnnotation(pageMeta.id, pendingEditor.id);
                    setPendingEditor(null);
                  }}
                >
                  <Trash2 size={13} />
                </button>
              ) : (
                <span />
              )}
              <div className="row-wrap" style={{ gap: '0.3rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setPendingEditor(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={savePendingEditor}
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
