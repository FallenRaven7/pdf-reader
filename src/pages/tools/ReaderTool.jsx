import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileOutput,
  FolderOpen,
  Hand,
  Highlighter,
  Home,
  LayoutGrid,
  Maximize2,
  MessageSquarePlus,
  MousePointer2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import FileDropzone from '../../components/FileDropzone';
import NoticeBox from '../../components/NoticeBox';
import ReaderPage from '../../components/reader/ReaderPage';
import { LeftAllToolsPanel, RightInspector } from '../../components/reader/ReaderSidebars';
import { useDesktop } from '../../context/desktopStore';
import {
  desktopPayloadToFile,
  saveBytesDesktop,
  writePdfDirectDesktop,
} from '../../utils/desktop';
import {
  downloadBytes,
  getFriendlyErrorMessage,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import { applyReaderEditsToPdf } from '../../utils/pdfAnnotations';
import { addRecentFile } from '../../utils/recentFiles';
import { destroyPdfDocument, loadPdfDocument } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

const TOOL_COLORS = ['#fde047', '#ef4444', '#38bdf8', '#22c55e', '#0f172a'];

async function extractOutlineItems(pdfDoc) {
  try {
    const raw = await pdfDoc.getOutline();
    if (!Array.isArray(raw) || raw.length === 0) return [];
    const flat = [];

    const walk = async (nodes, level) => {
      for (const node of nodes) {
        let pageNumber = null;
        try {
          let dest = node.dest;
          if (typeof dest === 'string') {
            dest = await pdfDoc.getDestination(dest);
          }
          if (Array.isArray(dest) && dest[0]) {
            const idx = await pdfDoc.getPageIndex(dest[0]);
            pageNumber = idx + 1;
          }
        } catch {
          pageNumber = null;
        }
        flat.push({ title: node.title || 'Section', pageNumber, level });
        if (Array.isArray(node.items) && node.items.length > 0 && flat.length < 300) {
          await walk(node.items, Math.min(level + 1, 3));
        }
      }
    };

    await walk(raw, 0);
    return flat;
  } catch {
    return [];
  }
}

export default function ReaderTool() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDesktop, externalPdf, consumeExternalPdf } = useDesktop();
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [showAllTools, setShowAllTools] = useState(true);
  const [rightTab, setRightTab] = useState('thumbnails'); // thumbnails | bookmarks | annotations | null
  const [activeTool, setActiveTool] = useState('select'); // select | hand | highlight | note | draw | text
  const [activeColor, setActiveColor] = useState('#fde047');
  const [readingMode, setReadingMode] = useState('normal'); // normal | invert | sepia

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]); // [{ pageId, displayPage, count }]
  const [totalMatches, setTotalMatches] = useState(0);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);

  const [pageInput, setPageInput] = useState('1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const scrollAreaRef = useRef(null);
  const pageFrameRefs = useRef(new Map());
  const tabsRef = useRef([]);
  const panStateRef = useRef(null);

  useEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);

  // Cleanup all PDF.js documents on unmount
  useEffect(() => {
    return () => {
      tabsRef.current.forEach((t) => {
        destroyPdfDocument(t.pdfDoc);
      });
    };
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) || null;

  const updateTab = useCallback((tabId, updater) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === tabId ? (typeof updater === 'function' ? updater(t) : { ...t, ...updater }) : t))
    );
  }, []);

  const registerPageRef = useCallback((pageId, node) => {
    if (node) pageFrameRefs.current.set(pageId, node);
    else pageFrameRefs.current.delete(pageId);
  }, []);

  const openFileAsTab = useCallback(async (file) => {
    if (!file) return;
    setError('');
    try {
      const bytes = await readFileAsUint8Array(file);
      const pdfDoc = await loadPdfDocument(bytes);
      const outline = await extractOutlineItems(pdfDoc);

      const firstPage = await pdfDoc.getPage(1);
      const baseVp = firstPage.getViewport({ scale: 1 });
      const availWidth = (scrollAreaRef.current?.clientWidth || window.innerWidth - 340) - 110;
      const initialScale =
        availWidth > 260 && baseVp.width > availWidth
          ? Number(Math.max(0.55, Math.min(1.6, availWidth / baseVp.width)).toFixed(2))
          : 1.15;

      const pages = Array.from({ length: pdfDoc.numPages }, (_, i) => ({
        id: `${crypto.randomUUID()}`,
        originalIndex: i,
        rotationDelta: 0,
      }));

      const newTab = {
        id: crypto.randomUUID(),
        name: file.name,
        desktopPath: file.desktopPath || null,
        bytes,
        pdfDoc,
        pages,
        outline,
        annotationsByPageId: {},
        history: [],
        dirty: false,
        currentPage: 1,
        scale: initialScale,
      };

      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.id);
      setPageInput('1');
      setSearchMatches([]);
      setTotalMatches(0);

      addRecentFile({
        name: file.name,
        size: file.size,
        pageCount: pdfDoc.numPages,
        desktopPath: file.desktopPath || null,
      });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  }, []);

  const handleOpenPicker = async () => {
    if (isDesktop) {
      const res = await window.dailyPdfDesktop.openPdf();
      if (!res?.canceled) {
        const file = desktopPayloadToFile(res);
        if (file) await openFileAsTab(file);
      }
      return;
    }
    fileInputRef.current?.click();
  };

  useEffect(() => {
    if (externalPdf?.file) {
      const item = consumeExternalPdf();
      if (item?.file) {
        queueMicrotask(() => {
          openFileAsTab(item.file);
        });
      }
    }
  }, [externalPdf, consumeExternalPdf, openFileAsTab]);

  useEffect(() => {
    const requestedPath = location.state?.desktopPath;
    if (!isDesktop || !requestedPath) return;
    let cancelled = false;
    window.dailyPdfDesktop
      .readPdf(requestedPath)
      .then((payload) => {
        if (cancelled) return;
        const file = desktopPayloadToFile(payload);
        if (file) openFileAsTab(file);
        navigate('/reader', { replace: true, state: null });
      })
      .catch((err) => {
        if (!cancelled) setError(getFriendlyErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [isDesktop, location.state, navigate, openFileAsTab]);

  const closeTab = async (tabId, e) => {
    e?.stopPropagation();
    const target = tabs.find((t) => t.id === tabId);
    if (target?.pdfDoc) {
      await destroyPdfDocument(target.pdfDoc);
    }
    setTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        const next = remaining[remaining.length - 1] || null;
        setActiveTabId(next ? next.id : null);
        setPageInput(next ? String(next.currentPage) : '1');
      }
      return remaining;
    });
  };

  const jumpToPage = useCallback(
    (targetPageNum) => {
      if (!activeTab || activeTab.pages.length === 0) return;
      const clamped = Math.max(1, Math.min(activeTab.pages.length, targetPageNum));
      const targetMeta = activeTab.pages[clamped - 1];
      updateTab(activeTab.id, { currentPage: clamped });
      setPageInput(String(clamped));
      const node = targetMeta ? pageFrameRefs.current.get(targetMeta.id) : null;
      if (node) {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [activeTab, updateTab]
  );

  const handleScrollViewport = () => {
    const container = scrollAreaRef.current;
    if (!container || !activeTab || activeTab.pages.length === 0) return;
    const containerTop = container.getBoundingClientRect().top;
    let closest = 1;
    let bestDist = Infinity;

    activeTab.pages.forEach((p, idx) => {
      const el = pageFrameRefs.current.get(p.id);
      if (!el) return;
      const dist = Math.abs(el.getBoundingClientRect().top - containerTop - 20);
      if (dist < bestDist) {
        bestDist = dist;
        closest = idx + 1;
      }
    });

    if (closest !== activeTab.currentPage) {
      updateTab(activeTab.id, { currentPage: closest });
      setPageInput(String(closest));
    }
  };

  const setZoom = (nextScale) => {
    if (!activeTab) return;
    const clamped = Number(Math.max(0.4, Math.min(3, nextScale)).toFixed(2));
    updateTab(activeTab.id, { scale: clamped });
  };

  const fitToWidth = async () => {
    if (!activeTab?.pdfDoc || !scrollAreaRef.current) return;
    const curMeta = activeTab.pages[activeTab.currentPage - 1] || activeTab.pages[0];
    if (!curMeta) return;
    const page = await activeTab.pdfDoc.getPage(curMeta.originalIndex + 1);
    const rot = (page.rotate + (curMeta.rotationDelta || 0) + 360) % 360;
    const base = page.getViewport({ scale: 1, rotation: rot });
    const avail = Math.max(260, scrollAreaRef.current.clientWidth - 110);
    setZoom(avail / base.width);
  };

  // Annotations & Page edits
  const addAnnotation = useCallback(
    (pageId, payload) => {
      if (!activeTab) return;
      const ann = { ...payload, id: crypto.randomUUID() };
      updateTab(activeTab.id, (tab) => {
        const list = tab.annotationsByPageId[pageId] || [];
        return {
          ...tab,
          dirty: true,
          annotationsByPageId: {
            ...tab.annotationsByPageId,
            [pageId]: [...list, ann],
          },
          history: [...tab.history, { kind: 'add-ann', pageId, annId: ann.id }],
        };
      });
    },
    [activeTab, updateTab]
  );

  const updateAnnotation = useCallback(
    (pageId, annId, patch) => {
      if (!activeTab) return;
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        dirty: true,
        annotationsByPageId: {
          ...tab.annotationsByPageId,
          [pageId]: (tab.annotationsByPageId[pageId] || []).map((a) =>
            a.id === annId ? { ...a, ...patch } : a
          ),
        },
      }));
    },
    [activeTab, updateTab]
  );

  const deleteAnnotation = useCallback(
    (pageId, annId) => {
      if (!activeTab) return;
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        dirty: true,
        annotationsByPageId: {
          ...tab.annotationsByPageId,
          [pageId]: (tab.annotationsByPageId[pageId] || []).filter((a) => a.id !== annId),
        },
      }));
    },
    [activeTab, updateTab]
  );

  const undoLastAnnotation = () => {
    if (!activeTab || activeTab.history.length === 0) return;
    const last = activeTab.history[activeTab.history.length - 1];
    if (last.kind === 'add-ann') {
      updateTab(activeTab.id, (tab) => ({
        ...tab,
        annotationsByPageId: {
          ...tab.annotationsByPageId,
          [last.pageId]: (tab.annotationsByPageId[last.pageId] || []).filter(
            (a) => a.id !== last.annId
          ),
        },
        history: tab.history.slice(0, -1),
      }));
    }
  };

  const rotateCurrentPage = (delta) => {
    if (!activeTab) return;
    const target = activeTab.pages[activeTab.currentPage - 1];
    if (!target) return;
    updateTab(activeTab.id, (tab) => ({
      ...tab,
      dirty: true,
      pages: tab.pages.map((p) =>
        p.id === target.id
          ? { ...p, rotationDelta: (p.rotationDelta + delta + 360) % 360 }
          : p
      ),
    }));
  };

  const deleteCurrentPage = () => {
    if (!activeTab || activeTab.pages.length <= 1) {
      setError('A PDF must keep at least 1 page.');
      return;
    }
    const target = activeTab.pages[activeTab.currentPage - 1];
    if (!target) return;
    const nextIdx = Math.min(activeTab.currentPage, activeTab.pages.length - 1);
    updateTab(activeTab.id, (tab) => ({
      ...tab,
      dirty: true,
      pages: tab.pages.filter((p) => p.id !== target.id),
      currentPage: nextIdx,
    }));
    setPageInput(String(nextIdx));
  };

  const extractCurrentPage = async () => {
    if (!activeTab) return;
    const target = activeTab.pages[activeTab.currentPage - 1];
    if (!target) return;
    setError('');
    try {
      const srcDoc = await PDFDocument.load(activeTab.bytes);
      const outDoc = await PDFDocument.create();
      const [copied] = await outDoc.copyPages(srcDoc, [target.originalIndex]);
      if (target.rotationDelta) {
        const existing = copied.getRotation().angle;
        copied.setRotation(degrees((existing + target.rotationDelta) % 360));
      }
      outDoc.addPage(copied);
      const bytes = await outDoc.save();
      const name = `${stripExtension(activeTab.name)}-page-${activeTab.currentPage}.pdf`;
      await downloadBytes(bytes, name);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  const buildEditedPdfBytes = async (tab) => {
    const hasChanges =
      tab.dirty ||
      tab.pages.some((p) => p.rotationDelta !== 0) ||
      tab.pages.length !== tab.pdfDoc.numPages ||
      Object.values(tab.annotationsByPageId).some((arr) => arr.length > 0);
    if (!hasChanges) return tab.bytes;

    return applyReaderEditsToPdf({
      sourceBytes: tab.bytes,
      pages: tab.pages,
      annotationsByPageId: tab.annotationsByPageId,
    });
  };

  const handleSave = async (forceSaveAs = false) => {
    if (!activeTab) return;
    setSaving(true);
    setError('');
    try {
      const outBytes = await buildEditedPdfBytes(activeTab);

      if (isDesktop) {
        const res =
          !forceSaveAs && activeTab.desktopPath
            ? await writePdfDirectDesktop(activeTab.desktopPath, outBytes, activeTab.name)
            : await saveBytesDesktop(outBytes, activeTab.name);
        if (res?.saved) {
          updateTab(activeTab.id, {
            dirty: false,
            desktopPath: res.path || activeTab.desktopPath,
          });
        }
      } else {
        await downloadBytes(outBytes, activeTab.name);
        updateTab(activeTab.id, { dirty: false });
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => openFileAsTab(file),
    onSave: activeTab ? () => handleSave(false) : null,
    onSaveAs: activeTab ? () => handleSave(true) : null,
  });

  // Ctrl+F shortcut inside Reader
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        setActiveTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runSearch = async (e) => {
    e?.preventDefault();
    if (!activeTab?.pdfDoc) return;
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

      for (let i = 0; i < activeTab.pages.length; i++) {
        const pageMeta = activeTab.pages[i];
        const page = await activeTab.pdfDoc.getPage(pageMeta.originalIndex + 1);
        const content = await page.getTextContent();
        const text = content.items.map((item) => item.str).join(' ').toLowerCase();
        let count = 0;
        let idx = text.indexOf(q);
        while (idx !== -1) {
          count += 1;
          idx = text.indexOf(q, idx + q.length);
        }
        if (count > 0) {
          matches.push({ pageId: pageMeta.id, displayPage: i + 1, count });
          total += count;
        }
      }

      setSearchMatches(matches);
      setTotalMatches(total);
      setActiveMatchIdx(0);
      if (matches.length > 0) {
        jumpToPage(matches[0].displayPage);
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
    jumpToPage(searchMatches[nextIdx].displayPage);
  };

  // Hand tool panning
  const handleStageMouseDown = (e) => {
    if (activeTool !== 'hand' || !scrollAreaRef.current) return;
    panStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollAreaRef.current.scrollLeft,
      scrollTop: scrollAreaRef.current.scrollTop,
    };
  };

  const handleStageMouseMove = (e) => {
    if (activeTool !== 'hand' || !panStateRef.current || !scrollAreaRef.current) return;
    const dx = e.clientX - panStateRef.current.startX;
    const dy = e.clientY - panStateRef.current.startY;
    scrollAreaRef.current.scrollLeft = panStateRef.current.scrollLeft - dx;
    scrollAreaRef.current.scrollTop = panStateRef.current.scrollTop - dy;
  };

  const handleStageMouseUp = () => {
    panStateRef.current = null;
  };

  const activeSearchPageId = searchMatches[activeMatchIdx]?.pageId || null;
  const modeClass =
    readingMode === 'invert'
      ? 'reader-mode-invert'
      : readingMode === 'sepia'
      ? 'reader-mode-sepia'
      : '';

  return (
    <div className="acrobat-workspace">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        hidden
        onChange={async (e) => {
          const files = Array.from(e.target.files || []);
          for (const f of files) {
            await openFileAsTab(f);
          }
          e.target.value = '';
        }}
      />

      {/* Top Document Tabs Bar */}
      <div className="acrobat-tabbar">
        <Link to="/" className="acrobat-rail-btn" title="Home — All Tools">
          <Home size={16} />
        </Link>

        {tabs.map((tab) => (
          <div
            key={tab.id}
            role="tab"
            tabIndex={0}
            aria-selected={tab.id === activeTabId}
            className={`acrobat-tab ${tab.id === activeTabId ? 'active' : ''}`}
            onClick={() => {
              setActiveTabId(tab.id);
              setPageInput(String(tab.currentPage));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setActiveTabId(tab.id);
                setPageInput(String(tab.currentPage));
              }
            }}
          >
            {tab.dirty && <span className="acrobat-dirty-dot" title="Unsaved edits" />}
            <span className="acrobat-tab-name">{tab.name}</span>
            <button
              type="button"
              className="acrobat-tab-close"
              onClick={(e) => closeTab(tab.id, e)}
              aria-label={`Close ${tab.name}`}
            >
              <X size={13} />
            </button>
          </div>
        ))}

        <button
          type="button"
          className="acrobat-rail-btn"
          onClick={handleOpenPicker}
          title="Open PDF in new tab (Ctrl+O)"
        >
          <Plus size={16} />
        </button>
      </div>

      {/* Acrobat Global Action Bar */}
      <div className="acrobat-menubar">
        <div className="acrobat-menu-group">
          <button
            type="button"
            className={`acrobat-menu-pill ${showAllTools ? 'active' : ''}`}
            onClick={() => setShowAllTools((s) => !s)}
          >
            <LayoutGrid size={14} />
            <span>All tools</span>
          </button>

          <button
            type="button"
            className={`acrobat-menu-pill ${
              activeTool !== 'select' && activeTool !== 'hand' ? 'active' : ''
            }`}
            onClick={() => setActiveTool((t) => (t === 'highlight' ? 'select' : 'highlight'))}
          >
            <Highlighter size={14} />
            <span>Annotate</span>
          </button>

          <Link to="/pdf-to-word" className="acrobat-menu-pill">
            <span>Convert</span>
          </Link>
          <Link to="/sign" className="acrobat-menu-pill">
            <span>E-Sign</span>
          </Link>
        </div>

        <div className="acrobat-menu-group">
          <form onSubmit={runSearch} className="acrobat-search-wrap">
            <button
              type="submit"
              className="acrobat-tab-close"
              title="Search text (Enter)"
              aria-label="Search text"
            >
              <Search size={14} color="var(--text-muted)" />
            </button>
            <input
              ref={searchInputRef}
              type="search"
              className="acrobat-search-input"
              placeholder="Find text (Ctrl+F)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery.trim() && searchMatches.length > 0 && (
              <>
                <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  {activeMatchIdx + 1}/{searchMatches.length} ({totalMatches})
                </span>
                <button
                  type="button"
                  className="acrobat-tab-close"
                  onClick={() => stepMatch(-1)}
                  title="Previous match"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="acrobat-tab-close"
                  onClick={() => stepMatch(1)}
                  title="Next match"
                >
                  <ChevronRight size={14} />
                </button>
              </>
            )}
            {searchQuery.trim() && !searching && searchMatches.length === 0 && (
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>0 hits</span>
            )}
          </form>

          <select
            className="select"
            value={readingMode}
            onChange={(e) => setReadingMode(e.target.value)}
            aria-label="Reading mode"
            style={{ width: 'auto', padding: '0.28rem 0.55rem', fontSize: '0.8rem' }}
          >
            <option value="normal">Normal</option>
            <option value="invert">Dark Invert</option>
            <option value="sepia">Sepia</option>
          </select>

          <button
            type="button"
            className="icon-btn"
            style={{ minHeight: '32px', padding: '0.25rem 0.55rem', fontSize: '0.8rem' }}
            onClick={handleOpenPicker}
            title="Open PDF (Ctrl+O)"
          >
            <FolderOpen size={15} />
            <span>Open</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            style={{ minHeight: '32px', padding: '0.25rem 0.55rem', fontSize: '0.8rem' }}
            disabled={!activeTab || saving}
            onClick={() => handleSave(false)}
            title="Save (Ctrl+S)"
          >
            <Save size={15} />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            style={{ minHeight: '32px', padding: '0.25rem 0.55rem' }}
            disabled={!activeTab}
            onClick={() => window.print()}
            title="Print PDF"
          >
            <Printer size={15} />
          </button>
        </div>
      </div>

      {/* Main 3-Zone Acrobat Workspace */}
      <div className="acrobat-body">
        <LeftAllToolsPanel open={showAllTools} onClose={() => setShowAllTools(false)} />

        <div className="acrobat-stage">
          {/* Floating Left Vertical Annotation Toolbar */}
          {activeTab && (
            <>
              <div className="acrobat-float-rail" role="toolbar" aria-label="Annotation tools">
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'select' ? 'active' : ''}`}
                  onClick={() => setActiveTool('select')}
                  title="Select & Copy Text (Esc)"
                >
                  <MousePointer2 size={17} />
                </button>
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'hand' ? 'active' : ''}`}
                  onClick={() => setActiveTool('hand')}
                  title="Hand / Pan Tool"
                >
                  <Hand size={17} />
                </button>
                <div className="acrobat-rail-divider" />
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'note' ? 'active' : ''}`}
                  onClick={() => setActiveTool('note')}
                  title="Add Sticky Note Comment"
                >
                  <MessageSquarePlus size={17} />
                </button>
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'highlight' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTool('highlight');
                    if (activeColor === '#0f172a') setActiveColor('#fde047');
                  }}
                  title="Highlight Area"
                >
                  <Highlighter size={17} />
                </button>
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'draw' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTool('draw');
                    if (activeColor === '#fde047') setActiveColor('#ef4444');
                  }}
                  title="Freehand Draw"
                >
                  <Pencil size={17} />
                </button>
                <button
                  type="button"
                  className={`acrobat-rail-btn ${activeTool === 'text' ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTool('text');
                    if (activeColor === '#fde047') setActiveColor('#ef4444');
                  }}
                  title="Add Text Box"
                >
                  <Type size={17} />
                </button>
                <div className="acrobat-rail-divider" />
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  disabled={!activeTab.history?.length}
                  onClick={undoLastAnnotation}
                  title="Undo last annotation"
                >
                  <Undo2 size={16} />
                </button>
              </div>

              {(activeTool === 'highlight' || activeTool === 'draw' || activeTool === 'text') && (
                <div className="acrobat-color-popover">
                  <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Color:</span>
                  {TOOL_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`color-dot ${activeColor === c ? 'active' : ''}`}
                      style={{ width: '20px', height: '20px', backgroundColor: c }}
                      onClick={() => setActiveColor(c)}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
              )}

              {/* Quick Page Actions Strip */}
              <div className="acrobat-quick-actions" aria-label="Quick page actions">
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={() => rotateCurrentPage(90)}
                  title="Rotate current page clockwise"
                >
                  <RotateCw size={16} />
                </button>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={() => rotateCurrentPage(-90)}
                  title="Rotate current page counter-clockwise"
                >
                  <RotateCcw size={16} />
                </button>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={extractCurrentPage}
                  title="Extract current page as PDF"
                >
                  <FileOutput size={16} />
                </button>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={deleteCurrentPage}
                  title="Delete current page"
                >
                  <Trash2 size={16} color="var(--danger)" />
                </button>
              </div>

              {/* Bottom-Right Floating Page & Zoom Pill */}
              <div className="acrobat-bottom-pill">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(pageInput);
                    if (Number.isFinite(parsed)) jumpToPage(parsed);
                  }}
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    className="acrobat-page-pill-input"
                    value={pageInput}
                    onChange={(e) => setPageInput(e.target.value)}
                    aria-label="Current page"
                  />
                </form>
                <span className="acrobat-page-total">{activeTab.pages.length}</span>

                <button
                  type="button"
                  className="acrobat-rail-btn"
                  disabled={activeTab.currentPage <= 1}
                  onClick={() => jumpToPage(activeTab.currentPage - 1)}
                  title="Previous page"
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  disabled={activeTab.currentPage >= activeTab.pages.length}
                  onClick={() => jumpToPage(activeTab.currentPage + 1)}
                  title="Next page"
                >
                  <ChevronDown size={16} />
                </button>

                <div className="acrobat-rail-divider" />

                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={fitToWidth}
                  title="Fit to width"
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={() => setZoom(activeTab.scale + 0.15)}
                  title="Zoom in"
                >
                  <ZoomIn size={16} />
                </button>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  {Math.round(activeTab.scale * 100)}%
                </span>
                <button
                  type="button"
                  className="acrobat-rail-btn"
                  onClick={() => setZoom(activeTab.scale - 0.15)}
                  title="Zoom out"
                >
                  <ZoomOut size={16} />
                </button>
              </div>
            </>
          )}

          {/* Document Viewport */}
          <div
            ref={scrollAreaRef}
            className={`acrobat-scroll-area ${modeClass}`}
            onScroll={handleScrollViewport}
            onMouseDown={handleStageMouseDown}
            onMouseMove={handleStageMouseMove}
            onMouseUp={handleStageMouseUp}
            onMouseLeave={handleStageMouseUp}
          >
            {error && (
              <div style={{ width: '100%', maxWidth: '640px' }}>
                <NoticeBox variant="error">{error}</NoticeBox>
              </div>
            )}

            {!activeTab ? (
              <div style={{ width: '100%', maxWidth: '620px', marginTop: '3rem' }}>
                <FileDropzone
                  multiple
                  onFilesSelected={async (files) => {
                    for (const f of files) {
                      await openFileAsTab(f);
                    }
                  }}
                  title="Open a PDF in DailyPDF Reader"
                  hint="Supports multi-document tabs, selectable text, search, bookmarks, highlights, notes, drawings & instant save"
                />
              </div>
            ) : (
              activeTab.pages.map((pageMeta, idx) => (
                <ReaderPage
                  key={pageMeta.id}
                  pdfDoc={activeTab.pdfDoc}
                  pageMeta={pageMeta}
                  displayIndex={idx + 1}
                  scale={activeTab.scale}
                  activeTool={activeTool}
                  activeColor={activeColor}
                  annotations={activeTab.annotationsByPageId[pageMeta.id] || []}
                  searchQuery={searchQuery}
                  isActiveSearchPage={activeSearchPageId === pageMeta.id}
                  onAddAnnotation={addAnnotation}
                  onUpdateAnnotation={updateAnnotation}
                  onDeleteAnnotation={deleteAnnotation}
                  registerRef={registerPageRef}
                />
              ))
            )}
          </div>
        </div>

        <RightInspector
          rightTab={rightTab}
          onToggleTab={(tabKey) => setRightTab((cur) => (cur === tabKey ? null : tabKey))}
          activeTabData={activeTab}
          currentPage={activeTab?.currentPage || 1}
          onJumpToPage={jumpToPage}
          onDeleteAnnotation={deleteAnnotation}
        />
      </div>
    </div>
  );
}
