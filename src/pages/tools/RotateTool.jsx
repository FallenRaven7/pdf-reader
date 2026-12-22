import { useEffect, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import { Download, RefreshCw, RotateCcw, RotateCw } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  getFriendlyErrorMessage,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import { destroyPdfDocument, loadPdfDocument, renderPageToDataUrl } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

export default function RotateTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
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
    setLoading(true);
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
        built.push({ pageNumber: p, thumb: dataUrl, rotation: 0 });
        setPages([...built]);
        setProgress(Math.round((p / pdfDoc.numPages) * 100));
      }
    } catch (err) {
      if (gen === loadGenRef.current) {
        setError(getFriendlyErrorMessage(err));
      }
    } finally {
      await destroyPdfDocument(pdfDoc);
      if (gen === loadGenRef.current) setLoading(false);
    }
  };

  const rotateAll = (delta) => {
    setPages((prev) =>
      prev.map((p) => ({ ...p, rotation: (p.rotation + delta + 360) % 360 }))
    );
  };

  const rotateSingle = (pageNumber, delta) => {
    setPages((prev) =>
      prev.map((p) =>
        p.pageNumber === pageNumber
          ? { ...p, rotation: (p.rotation + delta + 360) % 360 }
          : p
      )
    );
  };

  const handleExport = async () => {
    if (!pdfBytes) return;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const doc = await PDFDocument.load(pdfBytes);
      const docPages = doc.getPages();
      docPages.forEach((pdfPage, idx) => {
        const delta = pages[idx]?.rotation || 0;
        if (delta !== 0) {
          const current = pdfPage.getRotation().angle;
          pdfPage.setRotation(degrees((current + delta) % 360));
        }
      });

      const outBytes = await doc.save();
      const outName = `${stripExtension(fileInfo?.name || 'document')}-rotated.pdf`;
      const res = await downloadBytes(outBytes, outName);
      if (res?.saved) {
        setSuccessMsg(`Saved rotated PDF as ${outName}.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: pdfBytes && !saving ? handleExport : null,
    onSaveAs: pdfBytes && !saving ? handleExport : null,
  });

  return (
    <ToolLayout toolId="rotate">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to rotate pages"
        hint="Rotate all pages at once or adjust individual pages"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}
      {loading && <ProgressBar progress={progress} label="Generating page previews..." />}

      {pages.length > 0 && (
        <div className="panel stack-md">
          <div className="row-between">
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => rotateAll(-90)}
              >
                <RotateCcw size={15} />
                <span>Rotate All Left</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => rotateAll(90)}
              >
                <RotateCw size={15} />
                <span>Rotate All Right</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => rotateAll(180)}
              >
                <RefreshCw size={15} />
                <span>Rotate All 180°</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPages((p) => p.map((x) => ({ ...x, rotation: 0 })))}
              >
                Reset
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={handleExport}
            >
              <Download size={16} />
              <span>{saving ? 'Saving...' : 'Download Rotated PDF'}</span>
            </button>
          </div>

          <div className="thumb-grid">
            {pages.map((p) => (
              <div key={p.pageNumber} className="thumb-card">
                <div className="thumb-img-box" onClick={() => rotateSingle(p.pageNumber, 90)}>
                  <img
                    src={p.thumb}
                    alt={`Page ${p.pageNumber}`}
                    style={{ transform: `rotate(${p.rotation}deg)` }}
                  />
                  <span className="thumb-badge">
                    p.{p.pageNumber} {p.rotation ? `(${p.rotation}°)` : ''}
                  </span>
                </div>

                <div className="thumb-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => rotateSingle(p.pageNumber, -90)}
                    title="Rotate left 90°"
                  >
                    <RotateCcw size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => rotateSingle(p.pageNumber, 180)}
                    title="Rotate 180°"
                  >
                    180°
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => rotateSingle(p.pageNumber, 90)}
                    title="Rotate right 90°"
                  >
                    <RotateCw size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
