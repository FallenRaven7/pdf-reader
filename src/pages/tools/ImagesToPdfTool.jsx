import { useEffect, useRef, useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { ArrowDown, ArrowUp, Download, GripVertical, Trash2 } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  formatBytes,
  getFriendlyErrorMessage,
  normalizeImageToBytes,
} from '../../utils/file';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

const PAGE_SIZES = {
  fit: null,
  a4: [595.28, 841.89],
  letter: [612, 792],
};

const MARGINS = {
  none: 0,
  small: 24,
  large: 54,
};

export default function ImagesToPdfTool() {
  const [images, setImages] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);
  const [pageSize, setPageSize] = useState('a4'); // fit | a4 | letter
  const [orientation, setOrientation] = useState('auto'); // auto | portrait | landscape
  const [margin, setMargin] = useState('small'); // none | small | large
  const [outputName, setOutputName] = useState('images.pdf');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const urlsRef = useRef(new Set());

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  const handleFilesSelected = (files) => {
    setError('');
    setSuccessMsg('');
    const accepted = [];
    const rejected = [];

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        rejected.push(file.name);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      urlsRef.current.add(previewUrl);
      accepted.push({
        id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
        file,
        name: file.name,
        size: file.size,
        previewUrl,
      });
    }

    if (rejected.length > 0) {
      setError(`Skipped non-image file(s): ${rejected.join(', ')}`);
    }
    if (accepted.length > 0) {
      setImages((prev) => [...prev, ...accepted]);
    }
  };

  const moveItem = (from, to) => {
    if (to < 0 || to >= images.length || from === to) return;
    setImages((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  const removeItem = (id) => {
    setImages((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        urlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  const clearAll = () => {
    images.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      urlsRef.current.delete(item.previewUrl);
    });
    setImages([]);
    setSuccessMsg('');
  };

  const handleExport = async () => {
    if (images.length === 0) {
      setError('Please add at least one image.');
      return;
    }

    setProcessing(true);
    setProgress(5);
    setError('');
    setSuccessMsg('');

    try {
      const pdfDoc = await PDFDocument.create();
      const pad = MARGINS[margin] ?? 0;

      for (let i = 0; i < images.length; i++) {
        const { file } = images[i];
        const normalized = await normalizeImageToBytes(file);
        const embedded =
          normalized.format === 'jpg'
            ? await pdfDoc.embedJpg(normalized.bytes)
            : await pdfDoc.embedPng(normalized.bytes);

        const imgW = embedded.width;
        const imgH = embedded.height;

        let pageW;
        let pageH;

        if (pageSize === 'fit') {
          pageW = imgW + pad * 2;
          pageH = imgH + pad * 2;
        } else {
          const [baseShort, baseLong] = PAGE_SIZES[pageSize];
          const useLandscape =
            orientation === 'landscape' ||
            (orientation === 'auto' && imgW > imgH);
          pageW = useLandscape ? baseLong : baseShort;
          pageH = useLandscape ? baseShort : baseLong;
        }

        const page = pdfDoc.addPage([pageW, pageH]);
        const availW = Math.max(1, pageW - pad * 2);
        const availH = Math.max(1, pageH - pad * 2);
        const scale = Math.min(availW / imgW, availH / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        const x = (pageW - drawW) / 2;
        const y = (pageH - drawH) / 2;

        page.drawImage(embedded, { x, y, width: drawW, height: drawH });
        setProgress(Math.round(((i + 1) / images.length) * 92));
      }

      const outBytes = await pdfDoc.save();
      setProgress(100);
      const safeName = (outputName.trim() || 'images.pdf').replace(/\.pdf$/i, '') + '.pdf';
      const res = await downloadBytes(outBytes, safeName);
      if (res?.saved) {
        setSuccessMsg(`Converted ${images.length} image(s) into ${safeName}.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onSave: images.length > 0 && !processing ? handleExport : null,
    onSaveAs: images.length > 0 && !processing ? handleExport : null,
  });

  return (
    <ToolLayout toolId="images-to-pdf">
      <FileDropzone
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        multiple
        compact={images.length > 0}
        onFilesSelected={handleFilesSelected}
        title="Drop JPG, PNG, or WebP images here, or click to browse"
        hint="WebP and other formats are normalized automatically in your browser"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}

      {images.length > 0 && (
        <div className="tool-split-layout">
          <div className="panel stack-md">
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>PDF Page Settings</h2>

            <div className="field">
              <label className="field-label" htmlFor="img-page-size">
                Page Size
              </label>
              <select
                id="img-page-size"
                className="select"
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value)}
              >
                <option value="fit">Fit to Image</option>
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">US Letter (8.5 × 11 in)</option>
              </select>
            </div>

            {pageSize !== 'fit' && (
              <div className="field">
                <label className="field-label">Orientation</label>
                <div className="segmented">
                  {['auto', 'portrait', 'landscape'].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className={`segmented-btn ${orientation === opt ? 'active' : ''}`}
                      onClick={() => setOrientation(opt)}
                    >
                      {opt[0].toUpperCase() + opt.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field">
              <label className="field-label">Page Margin</label>
              <div className="segmented">
                {[
                  { id: 'none', label: 'None' },
                  { id: 'small', label: 'Small' },
                  { id: 'large', label: 'Large' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`segmented-btn ${margin === opt.id ? 'active' : ''}`}
                    onClick={() => setMargin(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="img-pdf-name">
                Output Filename
              </label>
              <input
                id="img-pdf-name"
                type="text"
                className="input"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
              />
            </div>

            {processing && <ProgressBar progress={progress} label="Creating PDF..." />}

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={processing}
              onClick={handleExport}
            >
              <Download size={17} />
              <span>Create & Download PDF ({images.length})</span>
            </button>
          </div>

          <div className="panel stack-md">
            <div className="row-between">
              <strong>{images.length} image(s) queued</strong>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={clearAll}
                disabled={processing}
              >
                Clear All
              </button>
            </div>

            <div className="file-list">
              {images.map((item, idx) => (
                <div
                  key={item.id}
                  draggable={!processing}
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx !== null) moveItem(dragIdx, idx);
                    setDragIdx(null);
                  }}
                  onDragEnd={() => setDragIdx(null)}
                  className={`file-item ${dragIdx === idx ? 'dragging' : ''}`}
                >
                  <div className="file-item-info">
                    <GripVertical size={17} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                    <img
                      src={item.previewUrl}
                      alt={item.name}
                      style={{
                        width: '44px',
                        height: '44px',
                        objectFit: 'cover',
                        borderRadius: '8px',
                        background: 'var(--canvas-bg)',
                        flexShrink: 0,
                      }}
                    />
                    <div className="file-item-meta">
                      <div className="file-item-name">
                        {idx + 1}. {item.name}
                      </div>
                      <div className="file-item-sub">{formatBytes(item.size)}</div>
                    </div>
                  </div>

                  <div className="row-wrap" style={{ gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0 || processing}
                      onClick={() => moveItem(idx, idx - 1)}
                      title="Move up"
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === images.length - 1 || processing}
                      onClick={() => moveItem(idx, idx + 1)}
                      title="Move down"
                    >
                      <ArrowDown size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={processing}
                      onClick={() => removeItem(item.id)}
                      title="Remove"
                    >
                      <Trash2 size={15} color="var(--danger)" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
