import { useState } from 'react';
import { PDFDocument } from 'pdf-lib';
import { ArrowDown, ArrowUp, Download, FileText, GripVertical, Trash2 } from 'lucide-react';
import ToolLayout from '../../components/ToolLayout';
import FileDropzone from '../../components/FileDropzone';
import ProgressBar from '../../components/ProgressBar';
import NoticeBox from '../../components/NoticeBox';
import {
  downloadBytes,
  formatBytes,
  getFriendlyErrorMessage,
  readFileAsUint8Array,
} from '../../utils/file';
import { getPdfPageCount } from '../../utils/pdfjs';
import { useDesktopPdfTool } from '../../utils/useDesktopPdfTool';

export default function MergeTool() {
  const [items, setItems] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);
  const [outputName, setOutputName] = useState('merged.pdf');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleFilesSelected = async (files) => {
    setError('');
    setSuccessMsg('');
    const added = [];

    for (const file of files) {
      try {
        const bytes = await readFileAsUint8Array(file);
        // Validate readable PDF & count pages
        const pageCount = await getPdfPageCount(bytes);
        await PDFDocument.load(bytes);
        added.push({
          id: `${file.name}-${file.size}-${crypto.randomUUID()}`,
          name: file.name,
          size: file.size,
          pageCount,
          bytes,
        });
      } catch (err) {
        setError(`"${file.name}": ${getFriendlyErrorMessage(err)}`);
      }
    }

    if (added.length > 0) {
      setItems((prev) => [...prev, ...added]);
    }
  };

  const moveItem = (from, to) => {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  };

  const removeItem = (id) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleMerge = async () => {
    if (items.length < 2) {
      setError('Please add at least 2 PDF files to merge.');
      return;
    }

    setProcessing(true);
    setProgress(5);
    setError('');
    setSuccessMsg('');

    try {
      const mergedPdf = await PDFDocument.create();

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const srcDoc = await PDFDocument.load(item.bytes);
        const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copiedPages) {
          mergedPdf.addPage(page);
        }
        setProgress(Math.round(((i + 1) / items.length) * 90));
      }

      const mergedBytes = await mergedPdf.save();
      setProgress(100);
      const safeName = (outputName.trim() || 'merged.pdf').replace(/\.pdf$/i, '') + '.pdf';
      const res = await downloadBytes(mergedBytes, safeName);
      if (res?.saved) {
        setSuccessMsg(
          `Merged ${items.length} files (${mergedPdf.getPageCount()} total pages) into ${safeName}.`
        );
      }
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onMultipleFiles: handleFilesSelected,
    onSave: items.length >= 2 && !processing ? handleMerge : null,
    onSaveAs: items.length >= 2 && !processing ? handleMerge : null,
  });

  const totalPages = items.reduce((sum, item) => sum + item.pageCount, 0);

  return (
    <ToolLayout toolId="merge">
      <FileDropzone
        multiple
        compact={items.length > 0}
        onFilesSelected={handleFilesSelected}
        title="Drop multiple PDFs here, or click to add files"
        hint="Drag items or use Up/Down buttons to set the exact merge order"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {successMsg && <NoticeBox variant="success">{successMsg}</NoticeBox>}

      {items.length > 0 && (
        <div className="panel stack-md">
          <div className="row-between">
            <div>
              <strong>{items.length}</strong> PDFs selected • <strong>{totalPages}</strong> total pages
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setItems([]);
                setSuccessMsg('');
              }}
              disabled={processing}
            >
              Clear All
            </button>
          </div>

          <div className="file-list">
            {items.map((item, idx) => (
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
                  <GripVertical size={18} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                  <FileText size={20} color="var(--accent)" style={{ flexShrink: 0 }} />
                  <div className="file-item-meta">
                    <div className="file-item-name">{item.name}</div>
                    <div className="file-item-sub">
                      {formatBytes(item.size)} • {item.pageCount} {item.pageCount === 1 ? 'page' : 'pages'}
                    </div>
                  </div>
                </div>

                <div className="row-wrap" style={{ gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === 0 || processing}
                    onClick={() => moveItem(idx, idx - 1)}
                    aria-label={`Move ${item.name} up`}
                    title="Move up"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === items.length - 1 || processing}
                    onClick={() => moveItem(idx, idx + 1)}
                    aria-label={`Move ${item.name} down`}
                    title="Move down"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={processing}
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                    title="Remove"
                  >
                    <Trash2 size={15} color="var(--danger)" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {processing && <ProgressBar progress={progress} label="Merging PDF documents..." />}

          <div className="row-between">
            <div className="field" style={{ flex: '1 1 220px', maxWidth: '320px' }}>
              <label className="field-label" htmlFor="merge-filename">
                Output filename
              </label>
              <input
                id="merge-filename"
                type="text"
                className="input"
                value={outputName}
                onChange={(e) => setOutputName(e.target.value)}
                disabled={processing}
              />
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={handleMerge}
              disabled={processing || items.length < 2}
            >
              <Download size={17} />
              <span>Merge & Download PDF</span>
            </button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
