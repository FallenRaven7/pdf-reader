import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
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
import { destroyPdfDocument, loadPdfDocument } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

function extractReadablePageText(items) {
  const sorted = items
    .filter((i) => i.str && i.str.length > 0)
    .map((i) => ({
      str: i.str,
      x: i.transform?.[4] ?? 0,
      y: i.transform?.[5] ?? 0,
      width: i.width || 0,
    }))
    .sort((a, b) => {
      if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
      return a.x - b.x;
    });

  if (sorted.length === 0) return '';

  const lines = [];
  let curLine = [];
  let curY = sorted[0].y;

  for (const item of sorted) {
    if (Math.abs(item.y - curY) > 4) {
      lines.push(curLine);
      curLine = [item];
      curY = item.y;
    } else {
      curLine.push(item);
    }
  }
  if (curLine.length > 0) lines.push(curLine);

  return lines
    .map((line) => {
      line.sort((a, b) => a.x - b.x);
      let out = '';
      let prevEnd = null;
      for (const seg of line) {
        if (prevEnd !== null && seg.x - prevEnd > 3 && !out.endsWith(' ') && !seg.str.startsWith(' ')) {
          out += ' ';
        }
        out += seg.str;
        prevEnd = seg.x + seg.width;
      }
      return out.trimEnd();
    })
    .join('\n')
    .trim();
}

export default function PdfToTextTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [extractedText, setExtractedText] = useState('');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const handleFileSelected = async (files) => {
    const file = files[0];
    if (!file) return;

    setError('');
    setExtractedText('');
    setCopied(false);
    setProcessing(true);
    setProgress(5);

    let pdfDoc = null;
    try {
      const bytes = await readFileAsUint8Array(file);
      pdfDoc = await loadPdfDocument(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount: pdfDoc.numPages });

      const chunks = [];
      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const content = await page.getTextContent();
        const pageText = extractReadablePageText(content.items);
        chunks.push(`===== Page ${p} =====\n${pageText || '[No selectable text on this page]'}`);
        setProgress(Math.round((p / pdfDoc.numPages) * 100));
      }

      setExtractedText(chunks.join('\n\n'));
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(pdfDoc);
      setProcessing(false);
    }
  };

  const handleCopy = async () => {
    if (!extractedText) return;
    try {
      await navigator.clipboard.writeText(extractedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not access clipboard. You can select and copy the text manually below.');
    }
  };

  const handleDownload = async () => {
    if (!extractedText) return;
    const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
    const outName = `${stripExtension(fileInfo?.name || 'document')}.txt`;
    await downloadBlob(blob, outName);
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: extractedText ? handleDownload : null,
    onSaveAs: extractedText ? handleDownload : null,
  });

  return (
    <ToolLayout toolId="pdf-to-text">
      <FileDropzone
        compact={Boolean(extractedText)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to extract plain text"
        hint="Preview page-by-page text, copy to clipboard, or download as .txt"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {processing && <ProgressBar progress={progress} label="Extracting text from PDF..." />}

      {extractedText && (
        <div className="panel stack-md">
          <div className="row-between">
            <strong>
              Extracted {extractedText.length.toLocaleString()} characters
            </strong>
            <div className="row-wrap">
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy}>
                {copied ? <Check size={15} color="var(--success)" /> : <Copy size={15} />}
                <span>{copied ? 'Copied!' : 'Copy Text'}</span>
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownload}>
                <Download size={15} />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <textarea
            className="text-preview-box"
            readOnly
            value={extractedText}
            aria-label="Extracted PDF text"
          />
        </div>
      )}
    </ToolLayout>
  );
}
