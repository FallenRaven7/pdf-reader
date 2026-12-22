import { useEffect, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import { Download, Stamp } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  getFriendlyErrorMessage,
  normalizeImageToBytes,
  parsePageRange,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import { getPdfPageCount } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

/**
 * Renders text (including Bengali, emojis, and full Unicode) onto a transparent
 * offscreen HTML5 Canvas so pdf-lib never crashes on WinAnsi font encoding.
 */
async function renderWatermarkTextToPng(text, { fontSize = 42, color = '#ef4444' }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const scaleFactor = 2; // HiDPI crispness
  const pxSize = fontSize * scaleFactor;
  const fontSpec = `700 ${pxSize}px "Noto Sans Bengali", "Hind Siliguri", Inter, system-ui, sans-serif`;

  ctx.font = fontSpec;
  const metrics = ctx.measureText(text);
  const textW = Math.ceil(metrics.width);
  const textH = Math.ceil(pxSize * 1.45);
  const pad = Math.ceil(pxSize * 0.35);

  canvas.width = Math.max(10, textW + pad * 2);
  canvas.height = Math.max(10, textH + pad * 2);

  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to render watermark text.'))), 'image/png');
  });

  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  const logicalW = canvas.width / scaleFactor;
  const logicalH = canvas.height / scaleFactor;
  canvas.width = 0;
  canvas.height = 0;

  return { pngBytes, width: logicalW, height: logicalH };
}

export default function WatermarkTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [mode, setMode] = useState('text'); // text | image
  const [text, setText] = useState('CONFIDENTIAL / গোপনীয়');
  const [fontSize, setFontSize] = useState(40);
  const [color, setColor] = useState('#ef4444');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState('');
  const [imageScalePct, setImageScalePct] = useState(32);
  const [opacity, setOpacity] = useState(0.3);
  const [rotation, setRotation] = useState(-35);
  const [layout, setLayout] = useState('diagonal'); // diagonal | tiled | corner
  const [pageScope, setPageScope] = useState('all'); // all | custom
  const [customRange, setCustomRange] = useState('1');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  const handlePdfSelected = async (files) => {
    const file = files[0];
    if (!file) return;
    setError('');
    setSuccessMsg('');
    try {
      const bytes = await readFileAsUint8Array(file);
      const pageCount = await getPdfPageCount(bytes);
      await PDFDocument.load(bytes);
      setPdfBytes(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  const handleWatermarkImage = (files) => {
    const file = files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid PNG, JPG, or WebP image for the watermark.');
      return;
    }
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setError('');
  };

  const handleApplyWatermark = async () => {
    if (!pdfBytes) return;
    setError('');
    setSuccessMsg('');

    if (mode === 'text' && !text.trim()) {
      setError('Please enter watermark text.');
      return;
    }
    if (mode === 'image' && !imageFile) {
      setError('Please upload a watermark image.');
      return;
    }

    let targetPagesSet = null;
    if (pageScope === 'custom') {
      const { pages, error: rangeErr } = parsePageRange(customRange, fileInfo.pageCount);
      if (rangeErr) {
        setError(rangeErr);
        return;
      }
      targetPagesSet = new Set(pages);
    }

    setProcessing(true);
    setProgress(10);

    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      let embeddedImg;
      let stampBaseW;
      let stampBaseH;

      if (mode === 'text') {
        const rendered = await renderWatermarkTextToPng(text.trim(), {
          fontSize,
          color,
        });
        embeddedImg = await pdfDoc.embedPng(rendered.pngBytes);
        stampBaseW = rendered.width;
        stampBaseH = rendered.height;
      } else {
        const normalized = await normalizeImageToBytes(imageFile);
        embeddedImg =
          normalized.format === 'jpg'
            ? await pdfDoc.embedJpg(normalized.bytes)
            : await pdfDoc.embedPng(normalized.bytes);
        stampBaseW = embeddedImg.width;
        stampBaseH = embeddedImg.height;
      }

      const pages = pdfDoc.getPages();
      const angleRad = (rotation * Math.PI) / 180;

      for (let i = 0; i < pages.length; i++) {
        const pageNum = i + 1;
        if (targetPagesSet && !targetPagesSet.has(pageNum)) continue;

        const page = pages[i];
        const { width: pageW, height: pageH } = page.getSize();

        let drawW = stampBaseW;
        let drawH = stampBaseH;
        if (mode === 'image') {
          drawW = pageW * (imageScalePct / 100);
          drawH = (stampBaseH / stampBaseW) * drawW;
        } else if (drawW > pageW * 0.85 && layout !== 'tiled') {
          const clampScale = (pageW * 0.85) / drawW;
          drawW *= clampScale;
          drawH *= clampScale;
        }

        const drawRotatedCentered = (cx, cy, w, h) => {
          // Rotate rectangle around its center (cx, cy)
          const cos = Math.cos(angleRad);
          const sin = Math.sin(angleRad);
          const dx = -w / 2;
          const dy = -h / 2;
          const x = cx + dx * cos - dy * sin;
          const y = cy + dx * sin + dy * cos;

          page.drawImage(embeddedImg, {
            x,
            y,
            width: w,
            height: h,
            opacity,
            rotate: degrees(rotation),
          });
        };

        if (layout === 'diagonal') {
          drawRotatedCentered(pageW / 2, pageH / 2, drawW, drawH);
        } else if (layout === 'corner') {
          const margin = 28;
          const w = mode === 'text' ? drawW * 0.65 : Math.min(drawW, pageW * 0.25);
          const h = mode === 'text' ? drawH * 0.65 : (drawH / drawW) * w;
          drawRotatedCentered(pageW - w / 2 - margin, h / 2 + margin, w, h);
        } else if (layout === 'tiled') {
          const tileW = mode === 'text' ? Math.min(drawW * 0.8, pageW * 0.38) : Math.min(drawW, pageW * 0.25);
          const tileH = (drawH / drawW) * tileW;
          const cols = 3;
          const rows = 4;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const cx = ((c + 0.5) / cols) * pageW;
              const cy = ((r + 0.5) / rows) * pageH;
              drawRotatedCentered(cx, cy, tileW, tileH);
            }
          }
        }

        setProgress(15 + Math.round(((i + 1) / pages.length) * 80));
      }

      const outBytes = await pdfDoc.save();
      setProgress(100);
      const outName = `${stripExtension(fileInfo?.name || 'document')}-watermarked.pdf`;
      const res = await downloadBytes(outBytes, outName);
      if (res?.saved) {
        setSuccessMsg(`Watermark applied and saved as ${outName}.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handlePdfSelected([file]),
    onSave: pdfBytes && !processing ? handleApplyWatermark : null,
    onSaveAs: pdfBytes && !processing ? handleApplyWatermark : null,
  });

  return (
    <ToolLayout toolId="watermark">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handlePdfSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to add a watermark"
        hint="Supports English, Bengali, Unicode text (via Canvas PNG) and image watermarks"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}

      {pdfBytes && (
        <div className="tool-split-layout">
          <div className="panel stack-md">
            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${mode === 'text' ? 'active' : ''}`}
                onClick={() => setMode('text')}
              >
                Text Watermark
              </button>
              <button
                type="button"
                className={`segmented-btn ${mode === 'image' ? 'active' : ''}`}
                onClick={() => setMode('image')}
              >
                Image Watermark
              </button>
            </div>

            {mode === 'text' ? (
              <>
                <div className="field">
                  <label className="field-label" htmlFor="wm-text">
                    Watermark Text (English / বাংলা / Unicode)
                  </label>
                  <input
                    id="wm-text"
                    type="text"
                    className="input"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </div>

                <div className="row-wrap">
                  <div className="field" style={{ flex: 1 }}>
                    <label className="field-label" htmlFor="wm-size">
                      Font Size ({fontSize}px)
                    </label>
                    <input
                      id="wm-size"
                      type="range"
                      className="range-input"
                      min={16}
                      max={96}
                      value={fontSize}
                      onChange={(e) => setFontSize(Number(e.target.value))}
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="wm-color">
                      Color
                    </label>
                    <input
                      id="wm-color"
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      style={{ width: '46px', height: '36px', border: 'none', background: 'transparent' }}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <FileDropzone
                  compact
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  onFilesSelected={handleWatermarkImage}
                  title={imageFile ? imageFile.name : 'Select watermark image'}
                  hint="PNG with transparent background works best"
                />

                <div className="field">
                  <label className="field-label" htmlFor="wm-img-scale">
                    Image Width ({imageScalePct}% of page)
                  </label>
                  <input
                    id="wm-img-scale"
                    type="range"
                    className="range-input"
                    min={10}
                    max={80}
                    value={imageScalePct}
                    onChange={(e) => setImageScalePct(Number(e.target.value))}
                  />
                </div>
              </>
            )}

            <div className="field">
              <label className="field-label" htmlFor="wm-opacity">
                Opacity ({Math.round(opacity * 100)}%)
              </label>
              <input
                id="wm-opacity"
                type="range"
                className="range-input"
                min={0.05}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="wm-rot">
                Rotation ({rotation}°)
              </label>
              <input
                id="wm-rot"
                type="range"
                className="range-input"
                min={-90}
                max={90}
                step={5}
                value={rotation}
                onChange={(e) => setRotation(Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label className="field-label">Placement Layout</label>
              <div className="segmented">
                {[
                  { id: 'diagonal', label: 'Center' },
                  { id: 'tiled', label: 'Tiled' },
                  { id: 'corner', label: 'Corner' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`segmented-btn ${layout === opt.id ? 'active' : ''}`}
                    onClick={() => setLayout(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label">Apply to Pages</label>
              <div className="segmented">
                <button
                  type="button"
                  className={`segmented-btn ${pageScope === 'all' ? 'active' : ''}`}
                  onClick={() => setPageScope('all')}
                >
                  All ({fileInfo?.pageCount})
                </button>
                <button
                  type="button"
                  className={`segmented-btn ${pageScope === 'custom' ? 'active' : ''}`}
                  onClick={() => setPageScope('custom')}
                >
                  Custom Range
                </button>
              </div>
              {pageScope === 'custom' && (
                <input
                  type="text"
                  className="input"
                  placeholder="e.g. 1-3, 5"
                  value={customRange}
                  onChange={(e) => setCustomRange(e.target.value)}
                />
              )}
            </div>

            {processing && <ProgressBar progress={progress} label="Stamping watermark..." />}

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={processing}
              onClick={handleApplyWatermark}
            >
              <Stamp size={17} />
              <span>Apply Watermark & Download</span>
            </button>
          </div>

          <div className="panel stack-md" style={{ alignItems: 'center' }}>
            <div className="row-between" style={{ width: '100%' }}>
              <strong>Placement Preview</strong>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Approximate page layout
              </span>
            </div>

            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '340px',
                aspectRatio: '3 / 4',
                background: '#ffffff',
                borderRadius: '10px',
                border: '1px solid var(--border-strong)',
                overflow: 'hidden',
                display: 'grid',
                placeItems: 'center',
                boxShadow: 'var(--shadow-md)',
              }}
            >
              {layout === 'tiled' ? (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gridTemplateRows: 'repeat(4, 1fr)',
                    width: '100%',
                    height: '100%',
                    placeItems: 'center',
                  }}
                >
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <div
                      key={idx}
                      style={{
                        opacity,
                        transform: `rotate(${rotation}deg)`,
                        color,
                        fontWeight: 700,
                        fontSize: `${Math.max(10, fontSize * 0.28)}px`,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {mode === 'text' ? (
                        text || 'Watermark'
                      ) : imagePreviewUrl ? (
                        <img src={imagePreviewUrl} alt="" style={{ width: '48px', height: 'auto' }} />
                      ) : (
                        'Image'
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    position: 'absolute',
                    ...(layout === 'corner'
                      ? { right: '16px', bottom: '16px' }
                      : { left: '50%', top: '50%', transform: `translate(-50%, -50%) rotate(${rotation}deg)` }),
                    ...(layout === 'corner' ? { transform: `rotate(${rotation}deg)` } : {}),
                    opacity,
                    color,
                    fontWeight: 700,
                    fontSize: `${Math.max(12, fontSize * (layout === 'corner' ? 0.38 : 0.55))}px`,
                    whiteSpace: 'nowrap',
                    pointerEvents: 'none',
                  }}
                >
                  {mode === 'text' ? (
                    text || 'Watermark'
                  ) : imagePreviewUrl ? (
                    <img
                      src={imagePreviewUrl}
                      alt="Watermark preview"
                      style={{ width: `${imageScalePct * 2.4}px`, height: 'auto' }}
                    />
                  ) : (
                    <span style={{ color: '#64748b', fontSize: '0.9rem' }}>Upload image</span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={processing}
              onClick={handleApplyWatermark}
            >
              <Download size={16} />
              <span>Export Watermarked PDF</span>
            </button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
