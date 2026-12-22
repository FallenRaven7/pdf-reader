import { useEffect, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileArchive,
  RotateCcw,
  RotateCw,
  Trash2,
} from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBlob,
  downloadBytes,
  getFriendlyErrorMessage,
  parsePageRange,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import { destroyPdfDocument, loadPdfDocument, renderPageToDataUrl } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

export default function SplitTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pages, setPages] = useState([]); // { originalIndex (0-based), pageNumber (1-based), thumb, rotation, selected }
  const [rangeInput, setRangeInput] = useState('');
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const initialPagesRef = useRef([]);
  const loadGenRef = useRef(0);

  useEffect(() => {
    return () => {
      loadGenRef.current += 1;
    };
  }, []);

  const handleFileSelected = async (files) => {
    const file = files[0];
    if (!file) return;

    const gen = ++loadGenRef.current;
    setError('');
    setSuccessMsg('');
    setPages([]);
    setRangeInput('');
    setLoadingThumbs(true);
    setProgress(0);

    let pdfDoc = null;
    try {
      const bytes = await readFileAsUint8Array(file);
      await PDFDocument.load(bytes);
      pdfDoc = await loadPdfDocument(bytes);

      if (gen !== loadGenRef.current) return;
      setPdfBytes(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount: pdfDoc.numPages });

      const built = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (gen !== loadGenRef.current) return;
        const { dataUrl } = await renderPageToDataUrl(pdfDoc, p, { targetWidth: 200 });
        built.push({
          id: `p-${p}`,
          originalIndex: p - 1,
          pageNumber: p,
          thumb: dataUrl,
          rotation: 0,
          selected: true,
        });
        setPages([...built]);
        setProgress(Math.round((p / pdfDoc.numPages) * 100));
      }
      initialPagesRef.current = built.map((item) => ({ ...item }));
    } catch (err) {
      if (gen === loadGenRef.current) {
        setError(getFriendlyErrorMessage(err));
      }
    } finally {
      await destroyPdfDocument(pdfDoc);
      if (gen === loadGenRef.current) {
        setLoadingThumbs(false);
      }
    }
  };

  const toggleSelect = (id) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, selected: !p.selected } : p))
    );
  };

  const movePage = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const rotatePage = (id, degDelta = 90) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: (p.rotation + degDelta + 360) % 360 } : p
      )
    );
  };

  const deletePage = (id) => {
    if (pages.length <= 1) {
      setError('A PDF must keep at least 1 page.');
      return;
    }
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const applyRangeSelection = (e) => {
    e.preventDefault();
    setError('');
    const { pages: parsed, error: rangeErr } = parsePageRange(rangeInput, pages.length);
    if (rangeErr) {
      setError(rangeErr);
      return;
    }
    const selectedPositions = new Set(parsed);
    setPages((prev) =>
      prev.map((p, idx) => ({
        ...p,
        selected: selectedPositions.has(idx + 1),
      }))
    );
    setSuccessMsg(`Selected ${parsed.length} page(s) matching range "${rangeInput}".`);
  };

  const buildPdfFromPageList = async (pageSubset) => {
    const srcDoc = await PDFDocument.load(pdfBytes);
    const outDoc = await PDFDocument.create();
    const indices = pageSubset.map((p) => p.originalIndex);
    const copied = await outDoc.copyPages(srcDoc, indices);

    copied.forEach((copiedPage, i) => {
      const delta = pageSubset[i].rotation;
      if (delta !== 0) {
        const existing = copiedPage.getRotation().angle;
        copiedPage.setRotation(degrees((existing + delta) % 360));
      }
      outDoc.addPage(copiedPage);
    });

    return outDoc.save();
  };

  const downloadSubset = async (mode) => {
    setError('');
    setSuccessMsg('');
    const subset =
      mode === 'selected'
        ? pages.filter((p) => p.selected)
        : pages.filter((p) => !p.selected);

    if (subset.length === 0) {
      setError(
        mode === 'selected'
          ? 'No pages are currently selected.'
          : 'No remaining unselected pages to export.'
      );
      return;
    }

    setProcessing(true);
    setProgress(35);
    try {
      const outBytes = await buildPdfFromPageList(subset);
      setProgress(100);
      const base = stripExtension(fileInfo?.name || 'document');
      const suffix = mode === 'selected' ? 'selected' : 'remaining';
      const res = await downloadBytes(outBytes, `${base}-${suffix}.pdf`);
      if (res?.saved) {
        setSuccessMsg(`Exported ${subset.length} page(s) to ${base}-${suffix}.pdf.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  const splitAllToZip = async () => {
    const targetPages = pages.filter((p) => p.selected);
    const listToSplit = targetPages.length > 0 ? targetPages : pages;
    if (listToSplit.length === 0) return;

    setProcessing(true);
    setProgress(0);
    setError('');
    setSuccessMsg('');

    try {
      const srcDoc = await PDFDocument.load(pdfBytes);
      const zip = new JSZip();
      const base = stripExtension(fileInfo?.name || 'document');

      for (let i = 0; i < listToSplit.length; i++) {
        const item = listToSplit[i];
        const singleDoc = await PDFDocument.create();
        const [copiedPage] = await singleDoc.copyPages(srcDoc, [item.originalIndex]);
        if (item.rotation !== 0) {
          const existing = copiedPage.getRotation().angle;
          copiedPage.setRotation(degrees((existing + item.rotation) % 360));
        }
        singleDoc.addPage(copiedPage);
        const bytes = await singleDoc.save();
        const pad = String(i + 1).padStart(3, '0');
        zip.file(`${base}-page-${pad}.pdf`, bytes);
        setProgress(Math.round(((i + 1) / listToSplit.length) * 90));
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      setProgress(100);
      const res = await downloadBlob(zipBlob, `${base}-split-pages.zip`);
      if (res?.saved) {
        setSuccessMsg(
          `Created ZIP archive with ${listToSplit.length} individual PDF file(s).`
        );
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: pdfBytes && !processing ? () => downloadSubset('selected') : null,
    onSaveAs: pdfBytes && !processing ? () => downloadSubset('selected') : null,
  });

  const selectedCount = pages.filter((p) => p.selected).length;

  return (
    <ToolLayout toolId="split">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to split, reorder, rotate, or delete pages"
        hint="Click thumbnails to toggle selection, or enter a custom page range"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}
      {(loadingThumbs || processing) && (
        <ProgressBar
          progress={progress}
          label={loadingThumbs ? 'Rendering page thumbnails...' : 'Building output PDF(s)...'}
        />
      )}

      {pages.length > 0 && (
        <div className="panel stack-md">
          <div className="row-between">
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPages((p) => p.map((x) => ({ ...x, selected: true })))}
              >
                Select All ({pages.length})
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPages((p) => p.map((x) => ({ ...x, selected: false })))}
              >
                Deselect All
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPages((p) => p.map((x) => ({ ...x, selected: !x.selected })))}
              >
                Invert
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPages(initialPagesRef.current.map((x) => ({ ...x })))}
              >
                <RotateCcw size={14} />
                <span>Reset Pages</span>
              </button>
            </div>

            <form onSubmit={applyRangeSelection} className="row-wrap">
              <input
                type="text"
                className="input"
                placeholder="Range: e.g. 1-3, 5, 7-9"
                value={rangeInput}
                onChange={(e) => setRangeInput(e.target.value)}
                style={{ width: '190px', padding: '0.4rem 0.65rem' }}
              />
              <button type="submit" className="btn btn-secondary btn-sm">
                Select Range
              </button>
            </form>
          </div>

          <div className="thumb-grid">
            {pages.map((page, idx) => (
              <div
                key={page.id}
                className={`thumb-card ${page.selected ? 'selected' : ''}`}
              >
                <div
                  className="thumb-img-box"
                  onClick={() => toggleSelect(page.id)}
                  title="Click to select/deselect"
                >
                  <img
                    src={page.thumb}
                    alt={`Page ${page.pageNumber}`}
                    style={{ transform: `rotate(${page.rotation}deg)` }}
                  />
                  <span className="thumb-badge">#{idx + 1} (p.{page.pageNumber})</span>
                  {page.selected && (
                    <span className="thumb-check" aria-label="Selected">
                      <Check size={13} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div className="thumb-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: '30px', minHeight: '30px', padding: '0.2rem' }}
                    disabled={idx === 0}
                    onClick={() => movePage(idx, -1)}
                    title="Move left"
                  >
                    <ArrowLeft size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: '30px', minHeight: '30px', padding: '0.2rem' }}
                    disabled={idx === pages.length - 1}
                    onClick={() => movePage(idx, 1)}
                    title="Move right"
                  >
                    <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: '30px', minHeight: '30px', padding: '0.2rem' }}
                    onClick={() => rotatePage(page.id, 90)}
                    title="Rotate 90° clockwise"
                  >
                    <RotateCw size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ minWidth: '30px', minHeight: '30px', padding: '0.2rem' }}
                    onClick={() => deletePage(page.id)}
                    title="Remove page"
                  >
                    <Trash2 size={14} color="var(--danger)" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="row-wrap" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={processing || selectedCount === 0}
              onClick={() => downloadSubset('selected')}
            >
              <Download size={16} />
              <span>Download Selected ({selectedCount})</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={processing || pages.length - selectedCount === 0}
              onClick={() => downloadSubset('remaining')}
            >
              <Download size={16} />
              <span>Download Remaining ({pages.length - selectedCount})</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={processing || pages.length === 0}
              onClick={splitAllToZip}
            >
              <FileArchive size={16} />
              <span>
                Split {selectedCount > 0 ? `Selected (${selectedCount})` : `All (${pages.length})`} to ZIP
              </span>
            </button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
