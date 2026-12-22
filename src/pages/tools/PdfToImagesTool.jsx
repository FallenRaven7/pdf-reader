import { useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Download, FileArchive } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBlob,
  getFriendlyErrorMessage,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import {
  destroyPdfDocument,
  loadPdfDocument,
  renderPageToBlob,
  renderPageToDataUrl,
} from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

export default function PdfToImagesTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [thumbs, setThumbs] = useState([]);
  const [format, setFormat] = useState('jpeg'); // jpeg | png
  const [scale, setScale] = useState(1.5); // 1 | 1.5 | 2
  const [jpgQuality, setJpgQuality] = useState(0.9);
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const genRef = useRef(0);

  useEffect(() => {
    return () => {
      genRef.current += 1;
    };
  }, []);

  const handleFileSelected = async (files) => {
    const file = files[0];
    if (!file) return;

    const gen = ++genRef.current;
    setError('');
    setSuccessMsg('');
    setThumbs([]);
    setLoadingThumbs(true);
    setProgress(0);

    let pdfDoc = null;
    try {
      const bytes = await readFileAsUint8Array(file);
      pdfDoc = await loadPdfDocument(bytes);
      if (gen !== genRef.current) return;

      setPdfBytes(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount: pdfDoc.numPages });

      const built = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        if (gen !== genRef.current) return;
        const { dataUrl } = await renderPageToDataUrl(pdfDoc, p, { targetWidth: 220 });
        built.push({ pageNumber: p, dataUrl });
        setThumbs([...built]);
        setProgress(Math.round((p / pdfDoc.numPages) * 100));
      }
    } catch (err) {
      if (gen === genRef.current) setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(pdfDoc);
      if (gen === genRef.current) setLoadingThumbs(false);
    }
  };

  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const ext = format === 'png' ? 'png' : 'jpg';

  const downloadSinglePage = async (pageNumber) => {
    if (!pdfBytes) return;
    setError('');
    setExporting(true);
    setProgress(40);
    let pdfDoc = null;
    try {
      pdfDoc = await loadPdfDocument(pdfBytes);
      const { blob } = await renderPageToBlob(pdfDoc, pageNumber, {
        scale,
        mimeType,
        quality: jpgQuality,
      });
      setProgress(100);
      const base = stripExtension(fileInfo?.name || 'page');
      downloadBlob(blob, `${base}-page-${pageNumber}.${ext}`);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(pdfDoc);
      setExporting(false);
    }
  };

  const downloadAllZip = async () => {
    if (!pdfBytes) return;
    setError('');
    setSuccessMsg('');
    setExporting(true);
    setProgress(0);
    let pdfDoc = null;

    try {
      pdfDoc = await loadPdfDocument(pdfBytes);
      const zip = new JSZip();
      const base = stripExtension(fileInfo?.name || 'document');

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const { blob } = await renderPageToBlob(pdfDoc, p, {
          scale,
          mimeType,
          quality: jpgQuality,
        });
        const pad = String(p).padStart(3, '0');
        zip.file(`${base}-page-${pad}.${ext}`, blob);
        setProgress(Math.round((p / pdfDoc.numPages) * 90));
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      setProgress(100);
      downloadBlob(zipBlob, `${base}-images.zip`);
      setSuccessMsg(
        `Exported ${pdfDoc.numPages} ${ext.toUpperCase()} image(s) in ${base}-images.zip.`
      );
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(pdfDoc);
      setExporting(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: thumbs.length > 0 && !exporting ? () => downloadAllZip() : null,
    onSaveAs: thumbs.length > 0 && !exporting ? () => downloadAllZip() : null,
  });

  return (
    <ToolLayout toolId="pdf-to-images">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to convert pages into images"
        hint="Export individual pages or download every page in one ZIP archive"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}
      {(loadingThumbs || exporting) && (
        <ProgressBar
          progress={progress}
          label={loadingThumbs ? 'Rendering previews...' : 'Rendering high-resolution images...'}
        />
      )}

      {thumbs.length > 0 && (
        <div className="tool-split-layout">
          <div className="panel stack-md">
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Export Settings</h2>

            <div className="field">
              <label className="field-label">Image Format</label>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${format === 'jpeg' ? 'active' : ''}`}
                  onClick={() => setFormat('jpeg')}
                >
                  JPG
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${format === 'png' ? 'active' : ''}`}
                  onClick={() => setFormat('png')}
                >
                  PNG
                </button>
              </div>
            </div>

            <div className="field">
              <label className="field-label">Resolution Scale</label>
              <div className="segmented">
                {[1, 1.5, 2].map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`segmented-btn ${scale === s ? 'active' : ''}`}
                    onClick={() => setScale(s)}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            {format === 'jpeg' && (
              <div className="field">
                <label className="field-label" htmlFor="jpg-quality">
                  JPG Quality ({Math.round(jpgQuality * 100)}%)
                </label>
                <input
                  id="jpg-quality"
                  type="range"
                  className="range-input"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={jpgQuality}
                  onChange={(e) => setJpgQuality(Number(e.target.value))}
                />
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={exporting}
              onClick={downloadAllZip}
            >
              <FileArchive size={17} />
              <span>Download All as ZIP ({thumbs.length})</span>
            </button>
          </div>

          <div className="panel stack-md">
            <strong>Page Previews (click download on any page)</strong>
            <div className="thumb-grid">
              {thumbs.map((t) => (
                <div key={t.pageNumber} className="thumb-card">
                  <div className="thumb-img-box">
                    <img src={t.dataUrl} alt={`Page ${t.pageNumber}`} />
                    <span className="thumb-badge">Page {t.pageNumber}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-full"
                    disabled={exporting}
                    onClick={() => downloadSinglePage(t.pageNumber)}
                  >
                    <Download size={14} />
                    <span>Save .{ext}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
