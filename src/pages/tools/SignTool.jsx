import { useEffect, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import { Download, Eraser, PenTool } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  getFriendlyErrorMessage,
  normalizeImageToBytes,
  readFileAsUint8Array,
  stripExtension,
} from '../../utils/file';
import { destroyPdfDocument, loadPdfDocument, renderPageToDataUrl } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

const STROKE_COLORS = [
  { id: '#0f172a', label: 'Black' },
  { id: '#1d4ed8', label: 'Blue' },
  { id: '#dc2626', label: 'Red' },
];

export default function SignTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [thumbs, setThumbs] = useState([]);
  const [selectedPage, setSelectedPage] = useState(1);
  const [stagePreview, setStagePreview] = useState(null); // { dataUrl, width, height }
  const [loading, setLoading] = useState(false);

  const [sigMode, setSigMode] = useState('draw'); // draw | upload
  const [strokeColor, setStrokeColor] = useState('#0f172a');
  const [hasDrawing, setHasDrawing] = useState(false);
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [uploadedSigBytes, setUploadedSigBytes] = useState(null);
  const [uploadedSigFormat, setUploadedSigFormat] = useState('png');

  // Normalized signature box position & size (0..1 relative to stagePreview)
  const [box, setBox] = useState({ x: 0.62, y: 0.76, w: 0.26, h: 0.1 });
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const padCanvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const stageRef = useRef(null);
  const dragStateRef = useRef(null);
  const genRef = useRef(0);

  useEffect(() => {
    return () => {
      genRef.current += 1;
    };
  }, []);

  // Load high-res preview for the selected page
  useEffect(() => {
    let cancelled = false;
    let doc = null;

    async function loadStage() {
      if (!pdfBytes || !selectedPage) return;
      try {
        doc = await loadPdfDocument(pdfBytes);
        const rendered = await renderPageToDataUrl(doc, selectedPage, {
          targetWidth: 720,
          mimeType: 'image/png',
        });
        if (!cancelled) {
          setStagePreview(rendered);
        }
      } catch (err) {
        if (!cancelled) setError(getFriendlyErrorMessage(err));
      } finally {
        await destroyPdfDocument(doc);
      }
    }

    loadStage();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, selectedPage]);

  const handlePdfSelected = async (files) => {
    const file = files[0];
    if (!file) return;

    const gen = ++genRef.current;
    setError('');
    setSuccessMsg('');
    setThumbs([]);
    setStagePreview(null);
    setLoading(true);
    setProgress(0);

    let doc = null;
    try {
      const bytes = await readFileAsUint8Array(file);
      await PDFDocument.load(bytes);
      doc = await loadPdfDocument(bytes);
      if (gen !== genRef.current) return;

      setPdfBytes(bytes);
      setSelectedPage(1);
      setFileInfo({ name: file.name, size: file.size, pageCount: doc.numPages });

      const built = [];
      for (let p = 1; p <= doc.numPages; p++) {
        if (gen !== genRef.current) return;
        const { dataUrl } = await renderPageToDataUrl(doc, p, { targetWidth: 140 });
        built.push({ pageNumber: p, dataUrl });
        setThumbs([...built]);
        setProgress(Math.round((p / doc.numPages) * 100));
      }
    } catch (err) {
      if (gen === genRef.current) setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(doc);
      if (gen === genRef.current) setLoading(false);
    }
  };

  // Transparent drawing pad handlers
  const getPadCoords = (e) => {
    const canvas = padCanvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePadDown = (e) => {
    const canvas = padCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    const { x, y } = getPadCoords(e);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
  };

  const handlePadMove = (e) => {
    if (!isDrawingRef.current) return;
    const canvas = padCanvasRef.current;
    const ctx = canvas.getContext('2d');
    const { x, y } = getPadCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasDrawing(true);
  };

  const handlePadUp = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = padCanvasRef.current;
    if (canvas) {
      setSignatureDataUrl(canvas.toDataURL('image/png'));
    }
  };

  const clearPad = () => {
    const canvas = padCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasDrawing(false);
    if (sigMode === 'draw') setSignatureDataUrl('');
  };

  const handleUploadSig = async (files) => {
    const file = files[0];
    if (!file) return;
    setError('');
    try {
      const normalized = await normalizeImageToBytes(file);
      setUploadedSigBytes(normalized.bytes);
      setUploadedSigFormat(normalized.format);
      const blob = new Blob([normalized.bytes], {
        type: normalized.format === 'jpg' ? 'image/jpeg' : 'image/png',
      });
      const reader = new FileReader();
      reader.onload = () => {
        setSignatureDataUrl(String(reader.result));
      };
      reader.readAsDataURL(blob);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    }
  };

  // Drag and resize signature box over the rendered stage
  const startBoxInteraction = (type, e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    dragStateRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      startBox: { ...box },
      stageW: rect.width,
      stageH: rect.height,
    };

    const onMove = (ev) => {
      const st = dragStateRef.current;
      if (!st) return;
      const dx = (ev.clientX - st.startX) / st.stageW;
      const dy = (ev.clientY - st.startY) / st.stageH;

      if (st.type === 'move') {
        const nx = Math.max(0, Math.min(1 - st.startBox.w, st.startBox.x + dx));
        const ny = Math.max(0, Math.min(1 - st.startBox.h, st.startBox.y + dy));
        setBox({ ...st.startBox, x: nx, y: ny });
      } else {
        const nw = Math.max(0.08, Math.min(1 - st.startBox.x, st.startBox.w + dx));
        const nh = Math.max(0.04, Math.min(1 - st.startBox.y, st.startBox.h + dy));
        setBox({ ...st.startBox, w: nw, h: nh });
      }
    };

    const onUp = () => {
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStampAndDownload = async () => {
    if (!pdfBytes) return;
    setError('');
    setSuccessMsg('');

    let sigBytes;
    let sigFormat = 'png';

    if (sigMode === 'draw') {
      if (!hasDrawing || !padCanvasRef.current) {
        setError('Please draw your signature on the pad first.');
        return;
      }
      const blob = await new Promise((resolve) =>
        padCanvasRef.current.toBlob((b) => resolve(b), 'image/png')
      );
      sigBytes = new Uint8Array(await blob.arrayBuffer());
      sigFormat = 'png';
    } else {
      if (!uploadedSigBytes) {
        setError('Please upload a signature image first.');
        return;
      }
      sigBytes = uploadedSigBytes;
      sigFormat = uploadedSigFormat;
    }

    setSaving(true);
    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const page = pdfDoc.getPage(selectedPage - 1);
      const embedded =
        sigFormat === 'jpg'
          ? await pdfDoc.embedJpg(sigBytes)
          : await pdfDoc.embedPng(sigBytes);

      // Fit signature preserving aspect ratio inside the placed box
      const { width: mediaW, height: mediaH } = page.getSize();
      const rot = ((page.getRotation().angle % 360) + 360) % 360;

      // Visual dimensions in PDF points
      const visPageW = rot === 90 || rot === 270 ? mediaH : mediaW;
      const visPageH = rot === 90 || rot === 270 ? mediaW : mediaH;

      const boxPtsW = box.w * visPageW;
      const boxPtsH = box.h * visPageH;
      const fitScale = Math.min(boxPtsW / embedded.width, boxPtsH / embedded.height);
      const drawVisW = embedded.width * fitScale;
      const drawVisH = embedded.height * fitScale;

      // Center signature inside the dashed overlay box in visual normalized coords
      const centeredRelX = box.x + (box.w - drawVisW / visPageW) / 2;
      const centeredRelY = box.y + (box.h - drawVisH / visPageH) / 2;
      const centeredRelW = drawVisW / visPageW;
      const centeredRelH = drawVisH / visPageH;

      let drawOpts;
      if (rot === 90) {
        drawOpts = {
          x: (centeredRelY + centeredRelH) * mediaW,
          y: centeredRelX * mediaH,
          width: centeredRelW * mediaH,
          height: centeredRelH * mediaW,
          rotate: degrees(90),
        };
      } else if (rot === 180) {
        drawOpts = {
          x: (1 - centeredRelX) * mediaW,
          y: (centeredRelY + centeredRelH) * mediaH,
          width: centeredRelW * mediaW,
          height: centeredRelH * mediaH,
          rotate: degrees(180),
        };
      } else if (rot === 270) {
        drawOpts = {
          x: (1 - (centeredRelY + centeredRelH)) * mediaW,
          y: (1 - centeredRelX) * mediaH,
          width: centeredRelW * mediaH,
          height: centeredRelH * mediaW,
          rotate: degrees(270),
        };
      } else {
        drawOpts = {
          x: centeredRelX * mediaW,
          y: (1 - centeredRelY - centeredRelH) * mediaH,
          width: centeredRelW * mediaW,
          height: centeredRelH * mediaH,
          rotate: degrees(0),
        };
      }

      page.drawImage(embedded, drawOpts);
      const outBytes = await pdfDoc.save();
      const outName = `${stripExtension(fileInfo?.name || 'document')}-signed.pdf`;
      const res = await downloadBytes(outBytes, outName);
      if (res?.saved) {
        setSuccessMsg(`Stamped signature onto page ${selectedPage} and saved ${outName}.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handlePdfSelected([file]),
    onSave: pdfBytes && !saving ? handleStampAndDownload : null,
    onSaveAs: pdfBytes && !saving ? handleStampAndDownload : null,
  });

  return (
    <ToolLayout toolId="sign">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handlePdfSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to sign it locally"
        hint="Draw with mouse/touch or upload an image signature, then drag to place"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}
      {loading && <ProgressBar progress={progress} label="Loading page thumbnails..." />}

      {pdfBytes && (
        <div className="tool-split-layout">
          <div className="panel stack-md">
            <h2 style={{ margin: 0, fontSize: '1.05rem' }}>1. Create Signature</h2>

            <div className="segmented">
              <button
                type="button"
                className={`segmented-btn ${sigMode === 'draw' ? 'active' : ''}`}
                onClick={() => {
                  setSigMode('draw');
                  if (padCanvasRef.current && hasDrawing) {
                    setSignatureDataUrl(padCanvasRef.current.toDataURL('image/png'));
                  }
                }}
              >
                Draw Signature
              </button>
              <button
                type="button"
                className={`segmented-btn ${sigMode === 'upload' ? 'active' : ''}`}
                onClick={() => setSigMode('upload')}
              >
                Upload Image
              </button>
            </div>

            {sigMode === 'draw' ? (
              <div className="stack-sm">
                <div className="row-between">
                  <div className="row-wrap">
                    {STROKE_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`color-dot ${strokeColor === c.id ? 'active' : ''}`}
                        style={{ backgroundColor: c.id }}
                        onClick={() => setStrokeColor(c.id)}
                        aria-label={`${c.label} ink`}
                        title={c.label}
                      />
                    ))}
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={clearPad}>
                    <Eraser size={14} />
                    <span>Clear</span>
                  </button>
                </div>

                <canvas
                  ref={padCanvasRef}
                  width={560}
                  height={220}
                  className="signature-pad-canvas"
                  onPointerDown={handlePadDown}
                  onPointerMove={handlePadMove}
                  onPointerUp={handlePadUp}
                  onPointerCancel={handlePadUp}
                />
              </div>
            ) : (
              <FileDropzone
                compact
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                onFilesSelected={handleUploadSig}
                title="Click or drop signature image"
                hint="Transparent PNG looks cleanest"
              />
            )}

            <h2 style={{ margin: '0.25rem 0 0', fontSize: '1.05rem' }}>2. Select Target Page</h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.5rem',
                maxHeight: '220px',
                overflowY: 'auto',
              }}
            >
              {thumbs.map((t) => (
                <button
                  key={t.pageNumber}
                  type="button"
                  onClick={() => setSelectedPage(t.pageNumber)}
                  style={{
                    border:
                      selectedPage === t.pageNumber
                        ? '2px solid var(--accent)'
                        : '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '0.25rem',
                    background: 'var(--bg-elevated)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.2rem',
                  }}
                >
                  <img
                    src={t.dataUrl}
                    alt={`Page ${t.pageNumber}`}
                    style={{ width: '100%', height: 'auto', borderRadius: '4px' }}
                  />
                  <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>p.{t.pageNumber}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={saving}
              onClick={handleStampAndDownload}
            >
              <PenTool size={17} />
              <span>{saving ? 'Stamping...' : 'Sign & Download PDF'}</span>
            </button>
          </div>

          <div className="panel stack-md" style={{ alignItems: 'center' }}>
            <div className="row-between" style={{ width: '100%' }}>
              <strong>3. Drag & Resize on Page {selectedPage}</strong>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Drag box to move • Drag corner dot to resize
              </span>
            </div>

            {stagePreview ? (
              <div ref={stageRef} className="sign-stage">
                <img
                  src={stagePreview.dataUrl}
                  alt={`Page ${selectedPage} preview`}
                  draggable={false}
                  style={{ display: 'block', maxWidth: '100%', height: 'auto' }}
                />

                <div
                  className="sign-box"
                  onPointerDown={(e) => startBoxInteraction('move', e)}
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.w * 100}%`,
                    height: `${box.h * 100}%`,
                  }}
                >
                  {signatureDataUrl ? (
                    <img src={signatureDataUrl} alt="Your signature" />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        color: '#0284c7',
                      }}
                    >
                      Signature Here
                    </div>
                  )}
                  <div
                    className="sign-resize-handle"
                    onPointerDown={(e) => startBoxInteraction('resize', e)}
                    title="Drag to resize"
                  />
                </div>
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)' }}>Loading page preview...</p>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              disabled={saving}
              onClick={handleStampAndDownload}
            >
              <Download size={16} />
              <span>Download Signed PDF</span>
            </button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
