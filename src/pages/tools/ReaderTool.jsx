import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Maximize2,
  PanelLeft,
  RotateCcw,
  Save,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import NoticeBox from '../../components/NoticeBox';
import { useDesktop } from '../../context/desktopStore';
import {
  desktopPayloadToFile,
  saveBytesDesktop,
  writePdfDirectDesktop,
} from '../../utils/desktop';
import { getFriendlyErrorMessage, readFileAsUint8Array } from '../../utils/file';
import { destroyPdfDocument, loadPdfDocument } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

function ReaderPageCanvas({ pdfDoc, pageNumber, scale, registerRef, isMatchPage }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [visible, setVisible] = useState(pageNumber <= 3);
  const [dims, setDims] = useState({ width: 612 * scale, height: 792 * scale });

  useEffect(() => {
    registerRef(pageNumber, wrapRef.current);
    return () => registerRef(pageNumber, null);
  }, [pageNumber, registerRef]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '500px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let renderTask = null;

    async function draw() {
      if (!pdfDoc || !visible) return;
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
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
    };
  }, [pdfDoc, pageNumber, scale, visible]);

  return (
    <div
      ref={wrapRef}
      data-page={pageNumber}
      className="reader-page-wrap"
      style={{
        minWidth: `${Math.floor(dims.width)}px`,
        minHeight: `${Math.floor(dims.height)}px`,
        outline: isMatchPage ? '3px solid var(--accent)' : 'none',
      }}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

function SidebarThumbnail({ pdfDoc, pageNumber, active, onSelect }) {
  const canvasRef = useRef(null);
  const btnRef = useRef(null);
  const [visible, setVisible] = useState(pageNumber <= 8);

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
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const thumbScale = 140 / base.width;
        const viewport = page.getViewport({ scale: thumbScale });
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
  }, [pdfDoc, pageNumber, visible]);

  return (
    <button
      ref={btnRef}
      type="button"
      className={`reader-thumb-btn ${active ? 'active' : ''}`}
      onClick={() => onSelect(pageNumber)}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: 'auto', borderRadius: '6px', background: '#fff' }}
      />
      <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>Page {pageNumber}</span>
    </button>
  );
}

export default function ReaderTool() {
  const { isDesktop, externalPdf, consumeExternalPdf } = useDesktop();
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [desktopPath, setDesktopPath] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState(1.15);
  const [showSidebar, setShowSidebar] = useState(true);
  const [readingMode, setReadingMode] = useState('normal'); // normal | invert | sepia
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]); // { page, count }
  const [totalMatches, setTotalMatches] = useState(0);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');

  const viewportRef = useRef(null);
  const pageRefs = useRef(new Map());
  const pdfDocRef = useRef(null);

  const registerRef = useCallback((pageNum, node) => {
    if (node) pageRefs.current.set(pageNum, node);
    else pageRefs.current.delete(pageNum);
  }, []);

  useEffect(() => {
    return () => {
      if (pdfDocRef.current) {
        destroyPdfDocument(pdfDocRef.current);
        pdfDocRef.current = null;
      }
    };
  }, []);

  const handleFile = useCallback(async (files) => {
    const file = files[0];
    if (!file) return;
    setError('');
    setSearchMatches([]);
    setTotalMatches(0);

    try {
      const bytes = await readFileAsUint8Array(file);
      const doc = await loadPdfDocument(bytes);

      if (pdfDocRef.current) {
        await destroyPdfDocument(pdfDocRef.current);
      }
      pdfDocRef.current = doc;
      setPdfDoc(doc);
      setPdfBytes(bytes);
      setDesktopPath(file.desktopPath || null);
      setNumPages(doc.numPages);
      setCurrentPage(1);
      setPageInput('1');
      setFileInfo({ name: file.name, size: file.size, pageCount: doc.numPages });

      // Auto fit-to-width on smaller screens
      const firstPage = await doc.getPage(1);
      const baseVp = firstPage.getViewport({ scale: 1 });
      const availWidth = (viewportRef.current?.clientWidth || window.innerWidth - 64) - 40;
      if (availWidth > 200 && baseVp.width > availWidth) {
        setScale(Number(Math.max(0.5, Math.min(2, availWidth / baseVp.width)).toFixed(2)));
      } else {
        setScale(1.15);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (externalPdf?.file) {
      const item = consumeExternalPdf();
      if (item?.file) {
        queueMicrotask(() => {
          handleFile([item.file]);
        });
      }
    }
  }, [externalPdf, consumeExternalPdf, handleFile]);

  const handleNativeOpen = async () => {
    if (!isDesktop) return;
    const res = await window.dailyPdfDesktop.openPdf();
    if (!res?.canceled) {
      const file = desktopPayloadToFile(res);
      if (file) await handleFile([file]);
    }
  };

  const handleSaveDirect = async () => {
    if (!pdfBytes || !fileInfo) return;
    if (desktopPath) {
      await writePdfDirectDesktop(desktopPath, pdfBytes, fileInfo.name);
    } else {
      await handleSaveAs();
    }
  };

  const handleSaveAs = async () => {
    if (!pdfBytes || !fileInfo) return;
    const res = await saveBytesDesktop(pdfBytes, fileInfo.name);
    if (res?.saved && res.path) {
      setDesktopPath(res.path);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFile([file]),
    onSave: pdfBytes ? handleSaveDirect : null,
    onSaveAs: pdfBytes ? handleSaveAs : null,
  });

  const jumpToPage = useCallback(
    (target) => {
      const pageNum = Math.max(1, Math.min(numPages, target));
      setCurrentPage(pageNum);
      setPageInput(String(pageNum));
      const el = pageRefs.current.get(pageNum);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [numPages]
  );

  const handleViewportScroll = () => {
    const container = viewportRef.current;
    if (!container || numPages === 0) return;
    const containerTop = container.getBoundingClientRect().top;
    let closest = 1;
    let bestDist = Infinity;

    for (let p = 1; p <= numPages; p++) {
      const el = pageRefs.current.get(p);
      if (!el) continue;
      const dist = Math.abs(el.getBoundingClientRect().top - containerTop - 16);
      if (dist < bestDist) {
        bestDist = dist;
        closest = p;
      }
    }

    if (closest !== currentPage) {
      setCurrentPage(closest);
      setPageInput(String(closest));
    }
  };

  const fitToWidth = async () => {
    if (!pdfDoc || !viewportRef.current) return;
    const page = await pdfDoc.getPage(currentPage || 1);
    const base = page.getViewport({ scale: 1 });
    const targetWidth = Math.max(240, viewportRef.current.clientWidth - 48);
    setScale(Number(Math.max(0.4, Math.min(3, targetWidth / base.width)).toFixed(2)));
  };

  const runSearch = async (e) => {
    e?.preventDefault();
    if (!pdfDoc) return;
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      setSearchMatches([]);
      setTotalMatches(0);
      return;
    }

    setSearching(true);
    try {
      const matches = [];
      let total = 0;

      for (let p = 1; p <= numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const content = await page.getTextContent();
        const text = content.items.map((item) => item.str).join(' ').toLowerCase();
        let count = 0;
        let idx = text.indexOf(q);
        while (idx !== -1) {
          count += 1;
          idx = text.indexOf(q, idx + q.length);
        }
        if (count > 0) {
          matches.push({ page: p, count });
          total += count;
        }
      }

      setSearchMatches(matches);
      setTotalMatches(total);
      setActiveMatchIdx(0);
      if (matches.length > 0) {
        jumpToPage(matches[0].page);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSearching(false);
    }
  };

  const stepMatch = (delta) => {
    if (searchMatches.length === 0) return;
    const nextIdx = (activeMatchIdx + delta + searchMatches.length) % searchMatches.length;
    setActiveMatchIdx(nextIdx);
    jumpToPage(searchMatches[nextIdx].page);
  };

  const matchedPageSet = new Set(searchMatches.map((m) => m.page));
  const modeClass =
    readingMode === 'invert'
      ? 'reader-mode-invert'
      : readingMode === 'sepia'
      ? 'reader-mode-sepia'
      : '';

  return (
    <ToolLayout toolId="reader">
      <FileDropzone
        compact={Boolean(pdfDoc)}
        onFilesSelected={handleFile}
        fileInfo={fileInfo}
        title={pdfDoc ? 'Open another PDF file' : 'Drop a PDF here to read it privately'}
        hint="Supports zoom, thumbnail navigation, text search, and dark/sepia reading modes"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}

      {pdfDoc && (
        <div className="reader-shell">
          <div className="reader-toolbar">
            <div className="row-wrap">
              {isDesktop && (
                <>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleNativeOpen}
                    title="Open PDF (Ctrl+O)"
                  >
                    <FolderOpen size={16} />
                    <span>Open</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={handleSaveAs}
                    title="Save As (Ctrl+Shift+S)"
                  >
                    <Save size={16} />
                    <span>Save As</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowSidebar((s) => !s)}
                title="Toggle thumbnails sidebar"
              >
                <PanelLeft size={16} />
                <span>Pages</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                disabled={currentPage <= 1}
                onClick={() => jumpToPage(currentPage - 1)}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} />
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number(pageInput);
                  if (Number.isFinite(parsed)) jumpToPage(parsed);
                }}
                className="row-wrap"
                style={{ gap: '0.35rem' }}
              >
                <input
                  type="text"
                  inputMode="numeric"
                  className="input"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  style={{ width: '56px', textAlign: 'center', padding: '0.35rem' }}
                  aria-label="Current page number"
                />
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  / {numPages}
                </span>
              </form>

              <button
                type="button"
                className="icon-btn"
                disabled={currentPage >= numPages}
                onClick={() => jumpToPage(currentPage + 1)}
                aria-label="Next page"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="row-wrap">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setScale((s) => Math.max(0.4, Number((s - 0.15).toFixed(2))))}
                title="Zoom out"
              >
                <ZoomOut size={16} />
              </button>
              <span style={{ fontSize: '0.84rem', fontWeight: 600, minWidth: '46px', textAlign: 'center' }}>
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setScale((s) => Math.min(3, Number((s + 0.15).toFixed(2))))}
                title="Zoom in"
              >
                <ZoomIn size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setScale(1)}
                title="Reset zoom to 100%"
              >
                <RotateCcw size={15} />
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={fitToWidth}
                title="Fit to width"
              >
                <Maximize2 size={15} />
                <span>Fit</span>
              </button>
            </div>

            <div className="row-wrap">
              <select
                className="select"
                value={readingMode}
                onChange={(e) => setReadingMode(e.target.value)}
                aria-label="Reading mode"
                style={{ width: 'auto', padding: '0.4rem 0.65rem' }}
              >
                <option value="normal">Normal Mode</option>
                <option value="invert">Dark Invert</option>
                <option value="sepia">Sepia Mode</option>
              </select>

              <form onSubmit={runSearch} className="row-wrap" style={{ gap: '0.35rem' }}>
                <input
                  type="search"
                  className="input"
                  placeholder="Find text..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ width: '150px', padding: '0.38rem 0.6rem' }}
                />
                <button type="submit" className="icon-btn" disabled={searching}>
                  <Search size={15} />
                </button>
              </form>

              {searchQuery.trim() && searchMatches.length > 0 && (
                <div className="row-wrap" style={{ gap: '0.25rem' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {totalMatches} hits ({activeMatchIdx + 1}/{searchMatches.length} pages)
                  </span>
                  <button type="button" className="icon-btn" onClick={() => stepMatch(-1)}>
                    <ChevronLeft size={14} />
                  </button>
                  <button type="button" className="icon-btn" onClick={() => stepMatch(1)}>
                    <ChevronRight size={14} />
                  </button>
                </div>
              )}
              {searchQuery.trim() && !searching && searchMatches.length === 0 && totalMatches === 0 && (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>0 matches</span>
              )}
            </div>
          </div>

          <div className={`reader-body ${showSidebar ? 'with-sidebar' : ''}`}>
            {showSidebar && (
              <aside className="reader-sidebar" aria-label="Page thumbnails">
                {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                  <SidebarThumbnail
                    key={pageNum}
                    pdfDoc={pdfDoc}
                    pageNumber={pageNum}
                    active={currentPage === pageNum}
                    onSelect={jumpToPage}
                  />
                ))}
              </aside>
            )}

            <div
              ref={viewportRef}
              onScroll={handleViewportScroll}
              className={`reader-viewport ${modeClass}`}
            >
              {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
                <ReaderPageCanvas
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  scale={scale}
                  registerRef={registerRef}
                  isMatchPage={matchedPageSet.has(pageNum)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
