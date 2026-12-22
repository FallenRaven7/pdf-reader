import { useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { Download, Minimize2 } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  formatBytes,
  getFriendlyErrorMessage,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import {
  destroyPdfDocument,
  getPdfPageCount,
  loadPdfDocument,
  renderPageToBlob,
} from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

const PRESETS = {
  high: { label: 'High Quality', scale: 1.5, quality: 0.85 },
  balanced: { label: 'Balanced', scale: 1.2, quality: 0.65 },
  max: { label: 'Max Compression', scale: 0.9, quality: 0.45 },
};

export default function CompressTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [preset, setPreset] = useState('balanced');
  const [scale, setScale] = useState(PRESETS.balanced.scale);
  const [quality, setQuality] = useState(PRESETS.balanced.quality);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null); // { originalSize, compressedSize, bytes, filename }
  const [error, setError] = useState('');

  const handleFileSelected = async (files) => {
    const file = files[0];
    if (!file) return;
    setError('');
    setResult(null);

    try {
      const bytes = await readFileAsUint8Array(file);
      const pageCount = await getPdfPageCount(bytes);
      setPdfBytes(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  const applyPreset = (key) => {
    setPreset(key);
    setScale(PRESETS[key].scale);
    setQuality(PRESETS[key].quality);
  };

  const handleCompress = async () => {
    if (!pdfBytes) return;
    setProcessing(true);
    setProgress(0);
    setError('');
    setResult(null);

    let srcDoc = null;
    try {
      srcDoc = await loadPdfDocument(pdfBytes);
      const outDoc = await PDFDocument.create();

      for (let p = 1; p <= srcDoc.numPages; p++) {
        const page = await srcDoc.getPage(p);
        const unscaledVp = page.getViewport({ scale: 1 });
        const { blob } = await renderPageToBlob(srcDoc, p, {
          scale,
          mimeType: 'image/jpeg',
          quality,
        });
        const jpgBytes = new Uint8Array(await blob.arrayBuffer());
        const jpgImg = await outDoc.embedJpg(jpgBytes);

        const outPage = outDoc.addPage([unscaledVp.width, unscaledVp.height]);
        outPage.drawImage(jpgImg, {
          x: 0,
          y: 0,
          width: unscaledVp.width,
          height: unscaledVp.height,
        });

        setProgress(Math.round((p / srcDoc.numPages) * 92));
      }

      const compressedBytes = await outDoc.save();
      setProgress(100);
      const outName = `${stripExtension(fileInfo?.name || 'document')}-compressed.pdf`;
      setResult({
        originalSize: fileInfo.size,
        compressedSize: compressedBytes.byteLength,
        bytes: compressedBytes,
        filename: outName,
      });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(srcDoc);
      setProcessing(false);
    }
  };

  const reductionPct = result
    ? Math.round(((result.originalSize - result.compressedSize) / result.originalSize) * 100)
    : 0;

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: result ? () => downloadBytes(result.bytes, result.filename) : null,
    onSaveAs: result ? () => downloadBytes(result.bytes, result.filename) : null,
  });

  return (
    <ToolLayout toolId="compress">
      <NoticeBox variant="warning">
        Compression converts pages to optimized images — best for scanned or image-heavy PDFs;
        selectable text becomes image-based.
      </NoticeBox>

      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to compress its file size"
        hint="Choose a preset or fine-tune resolution scale and JPEG quality"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}

      {pdfBytes && (
        <div className="panel stack-md">
          <div className="field">
            <label className="field-label">Compression Preset</label>
            <div className="segmented">
              {Object.entries(PRESETS).map(([key, cfg]) => (
                <button
                  key={key}
                  type="button"
                  className={`segmented-btn ${preset === key ? 'active' : ''}`}
                  onClick={() => applyPreset(key)}
                >
                  {cfg.label}
                </button>
              ))}
            </div>
          </div>

          <div className="row-wrap" style={{ gap: '1.25rem' }}>
            <div className="field" style={{ flex: '1 1 220px' }}>
              <label className="field-label" htmlFor="comp-scale">
                Render Scale ({scale}x)
              </label>
              <input
                id="comp-scale"
                type="range"
                className="range-input"
                min={0.6}
                max={2}
                step={0.1}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
              />
            </div>

            <div className="field" style={{ flex: '1 1 220px' }}>
              <label className="field-label" htmlFor="comp-quality">
                JPEG Quality ({Math.round(quality * 100)}%)
              </label>
              <input
                id="comp-quality"
                type="range"
                className="range-input"
                min={0.25}
                max={0.95}
                step={0.05}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </div>
          </div>

          {processing && (
            <ProgressBar progress={progress} label="Compressing pages locally..." />
          )}

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              disabled={processing}
              onClick={handleCompress}
            >
              <Minimize2 size={17} />
              <span>{processing ? 'Compressing...' : 'Compress PDF'}</span>
            </button>
          </div>

          {result && (
            <div className="stack-md" style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
              <div className="stat-grid">
                <div className="stat-card">
                  <div className="stat-label">Original Size</div>
                  <div className="stat-value">{formatBytes(result.originalSize)}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Compressed Size</div>
                  <div className="stat-value">{formatBytes(result.compressedSize)}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-label">Size Change</div>
                  <div
                    className="stat-value"
                    style={{
                      color: reductionPct > 0 ? 'var(--success)' : 'var(--warning)',
                    }}
                  >
                    {reductionPct >= 0
                      ? `${reductionPct}% smaller`
                      : `${Math.abs(reductionPct)}% larger`}
                  </div>
                </div>
              </div>

              {reductionPct <= 0 && (
                <NoticeBox variant="info">
                  This PDF is already compact (likely text/vector-only). Lower the scale or JPEG
                  quality if you still want an image-flattened version.
                </NoticeBox>
              )}

              <div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => downloadBytes(result.bytes, result.filename)}
                >
                  <Download size={17} />
                  <span>Download {result.filename}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </ToolLayout>
  );
}
