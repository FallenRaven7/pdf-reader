import { useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Download, Hash } from 'lucide-react';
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
import { getPdfPageCount } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

const POSITIONS = [
  { id: 'top-left', label: 'Top Left' },
  { id: 'top-center', label: 'Top Center' },
  { id: 'top-right', label: 'Top Right' },
  { id: 'bottom-left', label: 'Bottom Left' },
  { id: 'bottom-center', label: 'Bottom Center' },
  { id: 'bottom-right', label: 'Bottom Right' },
];

export default function PageNumbersTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [position, setPosition] = useState('bottom-center');
  const [format, setFormat] = useState('number-total'); // number | number-total | page-of
  const [startNumber, setStartNumber] = useState(1);
  const [fontSize, setFontSize] = useState(12);
  const [margin, setMargin] = useState(28);
  const [skipFirst, setSkipFirst] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleFileSelected = async (files) => {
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

  const formatLabel = (num, total) => {
    if (format === 'number') return String(num);
    if (format === 'number-total') return `${num} / ${total}`;
    return `Page ${num} of ${total}`;
  };

  const handleApply = async () => {
    if (!pdfBytes) return;
    setProcessing(true);
    setProgress(10);
    setError('');
    setSuccessMsg('');

    try {
      const pdfDoc = await PDFDocument.load(pdfBytes);
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      const totalDisplay = pages.length - (skipFirst ? 1 : 0) + (Number(startNumber) - 1);

      for (let i = 0; i < pages.length; i++) {
        if (skipFirst && i === 0) continue;

        const page = pages[i];
        const { width, height } = page.getSize();
        const displayNum = Number(startNumber) + i - (skipFirst ? 1 : 0);
        const text = formatLabel(displayNum, Math.max(displayNum, totalDisplay));

        const textWidth = font.widthOfTextAtSize(text, fontSize);
        const [vPos, hPos] = position.split('-');

        let x = margin;
        if (hPos === 'center') x = (width - textWidth) / 2;
        else if (hPos === 'right') x = Math.max(margin, width - textWidth - margin);

        const y = vPos === 'top' ? Math.max(margin, height - margin - fontSize) : margin;

        page.drawText(text, {
          x,
          y,
          size: fontSize,
          font,
          color: rgb(0.15, 0.18, 0.24),
        });

        setProgress(10 + Math.round(((i + 1) / pages.length) * 85));
      }

      const outBytes = await pdfDoc.save();
      setProgress(100);
      const outName = `${stripExtension(fileInfo?.name || 'document')}-numbered.pdf`;
      const res = await downloadBytes(outBytes, outName);
      if (res?.saved) {
        setSuccessMsg(`Added page numbers to ${outName}.`);
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: pdfBytes && !processing ? handleApply : null,
    onSaveAs: pdfBytes && !processing ? handleApply : null,
  });

  const sampleText = formatLabel(
    Number(startNumber) || 1,
    Math.max(1, (fileInfo?.pageCount || 10) - (skipFirst ? 1 : 0) + ((Number(startNumber) || 1) - 1))
  );

  return (
    <ToolLayout toolId="page-numbers">
      <FileDropzone
        compact={Boolean(pdfBytes)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to add page numbers"
        hint="Customize placement, format, starting number, and cover-page skipping"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}

      {pdfBytes && (
        <div className="tool-split-layout">
          <div className="panel stack-md">
            <div className="field">
              <label className="field-label">Position</label>
              <div className="pos-grid">
                {POSITIONS.map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    className={`pos-btn ${position === pos.id ? 'active' : ''}`}
                    onClick={() => setPosition(pos.id)}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label className="field-label">Format</label>
              <select
                className="select"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
              >
                <option value="number">1, 2, 3</option>
                <option value="number-total">1 / N</option>
                <option value="page-of">Page 1 of N</option>
              </select>
            </div>

            <div className="row-wrap">
              <div className="field" style={{ flex: 1 }}>
                <label className="field-label" htmlFor="pn-start">
                  Start Number
                </label>
                <input
                  id="pn-start"
                  type="number"
                  min={1}
                  className="input"
                  value={startNumber}
                  onChange={(e) => setStartNumber(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>

              <div className="field" style={{ flex: 1 }}>
                <label className="field-label" htmlFor="pn-size">
                  Font Size ({fontSize}pt)
                </label>
                <input
                  id="pn-size"
                  type="range"
                  className="range-input"
                  min={8}
                  max={28}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="pn-margin">
                Edge Margin ({margin}pt)
              </label>
              <input
                id="pn-margin"
                type="range"
                className="range-input"
                min={12}
                max={72}
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
              />
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={skipFirst}
                onChange={(e) => setSkipFirst(e.target.checked)}
              />
              <span>Skip first page (cover page)</span>
            </label>

            {processing && <ProgressBar progress={progress} label="Adding page numbers..." />}

            <button
              type="button"
              className="btn btn-primary btn-full"
              disabled={processing}
              onClick={handleApply}
            >
              <Hash size={17} />
              <span>Add Page Numbers & Download</span>
            </button>
          </div>

          <div className="panel stack-md" style={{ alignItems: 'center' }}>
            <div className="row-between" style={{ width: '100%' }}>
              <strong>Layout Preview</strong>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Sample: &ldquo;{sampleText}&rdquo;
              </span>
            </div>

            <div
              style={{
                position: 'relative',
                width: '100%',
                maxWidth: '320px',
                aspectRatio: '3 / 4',
                background: '#ffffff',
                borderRadius: '10px',
                border: '1px solid var(--border-strong)',
                boxShadow: 'var(--shadow-md)',
                color: '#1e293b',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  opacity: 0.14,
                }}
              >
                <div style={{ height: '14px', width: '65%', background: '#334155', borderRadius: 4 }} />
                <div style={{ height: '10px', width: '92%', background: '#475569', borderRadius: 4 }} />
                <div style={{ height: '10px', width: '88%', background: '#475569', borderRadius: 4 }} />
                <div style={{ height: '10px', width: '76%', background: '#475569', borderRadius: 4 }} />
              </div>

              <div
                style={{
                  position: 'absolute',
                  fontSize: `${Math.max(10, fontSize * 0.85)}px`,
                  fontWeight: 600,
                  color: '#0f172a',
                  ...(position.startsWith('top')
                    ? { top: `${Math.max(8, margin * 0.45)}px` }
                    : { bottom: `${Math.max(8, margin * 0.45)}px` }),
                  ...(position.endsWith('left')
                    ? { left: `${Math.max(10, margin * 0.45)}px` }
                    : position.endsWith('right')
                    ? { right: `${Math.max(10, margin * 0.45)}px` }
                    : { left: '50%', transform: 'translateX(-50%)' }),
                }}
              >
                {sampleText}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={processing}
              onClick={handleApply}
            >
              <Download size={16} />
              <span>Export Numbered PDF</span>
            </button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
