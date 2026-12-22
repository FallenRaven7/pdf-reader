import { useState } from 'react';
import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx';
import { Download, FileType } from 'lucide-react';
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

function groupPageItemsIntoBlocks(items) {
  const cleanItems = items
    .filter((item) => item.str && item.str.trim().length > 0)
    .map((item) => {
      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;
      const fontSize = Math.hypot(item.transform?.[0] ?? 12, item.transform?.[1] ?? 0) || 12;
      return {
        str: item.str,
        x,
        y,
        width: item.width || 0,
        fontSize,
        hasEOL: Boolean(item.hasEOL),
      };
    });

  if (cleanItems.length === 0) return { lines: [], medianSize: 12 };

  // Sort top-to-bottom (descending Y), then left-to-right (ascending X)
  cleanItems.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  // Compute median font size for heading detection
  const sizes = cleanItems.map((i) => i.fontSize).sort((a, b) => a - b);
  const medianSize = sizes[Math.floor(sizes.length / 2)] || 12;

  const lines = [];
  let currentLine = null;

  for (const item of cleanItems) {
    const yTol = Math.max(3, item.fontSize * 0.45);
    if (!currentLine || Math.abs(currentLine.y - item.y) > yTol) {
      if (currentLine) lines.push(currentLine);
      currentLine = {
        y: item.y,
        fontSize: item.fontSize,
        items: [item],
      };
    } else {
      currentLine.items.push(item);
      currentLine.fontSize = Math.max(currentLine.fontSize, item.fontSize);
    }
  }
  if (currentLine) lines.push(currentLine);

  // Sort items within each line left-to-right and join with smart spacing
  const formattedLines = lines.map((line) => {
    line.items.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd = null;
    for (const part of line.items) {
      if (prevEnd !== null) {
        const gap = part.x - prevEnd;
        if (gap > part.fontSize * 0.25 && !text.endsWith(' ') && !part.str.startsWith(' ')) {
          text += ' ';
        }
      }
      text += part.str;
      prevEnd = part.x + part.width;
    }
    return {
      y: line.y,
      fontSize: line.fontSize,
      text: text.trim(),
    };
  });

  // Merge consecutive lines into paragraphs based on vertical gap
  const paragraphs = [];
  let currentPara = null;

  for (const line of formattedLines) {
    if (!line.text) continue;
    const isHeading = line.fontSize >= medianSize * 1.25;

    if (!currentPara) {
      currentPara = {
        text: line.text,
        fontSize: line.fontSize,
        lastY: line.y,
        isHeading,
      };
      continue;
    }

    const verticalGap = currentPara.lastY - line.y;
    const lineHeight = Math.max(currentPara.fontSize, line.fontSize);
    const sameHeading = currentPara.isHeading === isHeading;

    if (sameHeading && verticalGap >= 0 && verticalGap <= lineHeight * 1.65) {
      currentPara.text += (currentPara.text.endsWith('-') ? '' : ' ') + line.text;
      currentPara.lastY = line.y;
    } else {
      paragraphs.push(currentPara);
      currentPara = {
        text: line.text,
        fontSize: line.fontSize,
        lastY: line.y,
        isHeading,
      };
    }
  }
  if (currentPara) paragraphs.push(currentPara);

  return { paragraphs, medianSize };
}

export default function PdfToWordTool() {
  const [fileInfo, setFileInfo] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stats, setStats] = useState(null);
  const [docxBlob, setDocxBlob] = useState(null);
  const [outputName, setOutputName] = useState('');
  const [error, setError] = useState('');

  const handleFileSelected = async (files) => {
    const file = files[0];
    if (!file) return;

    setError('');
    setDocxBlob(null);
    setStats(null);
    setProcessing(true);
    setProgress(5);

    let pdfDoc = null;
    try {
      const bytes = await readFileAsUint8Array(file);
      pdfDoc = await loadPdfDocument(bytes);
      setFileInfo({ name: file.name, size: file.size, pageCount: pdfDoc.numPages });

      const children = [];
      let totalParagraphs = 0;

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const content = await page.getTextContent();
        const { paragraphs = [], medianSize = 12 } = groupPageItemsIntoBlocks(content.items);

        if (paragraphs.length === 0) {
          children.push(
            new Paragraph({
              children: [new TextRun({ text: `[Page ${p}: No selectable text found]`, italics: true })],
            })
          );
        } else {
          for (const para of paragraphs) {
            totalParagraphs += 1;
            const heading =
              para.fontSize >= medianSize * 1.45
                ? HeadingLevel.HEADING_1
                : para.fontSize >= medianSize * 1.22
                ? HeadingLevel.HEADING_2
                : undefined;

            children.push(
              new Paragraph({
                heading,
                spacing: { after: 140 },
                children: [new TextRun(para.text)],
              })
            );
          }
        }

        if (p < pdfDoc.numPages) {
          children.push(new Paragraph({ children: [new PageBreak()] }));
        }

        setProgress(10 + Math.round((p / pdfDoc.numPages) * 80));
      }

      const doc = new Document({
        sections: [{ children }],
      });

      const blob = await Packer.toBlob(doc);
      const outName = `${stripExtension(file.name)}.docx`;
      setDocxBlob(blob);
      setOutputName(outName);
      setStats({ pages: pdfDoc.numPages, paragraphs: totalParagraphs });
      setProgress(100);
      await downloadBlob(blob, outName);
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      await destroyPdfDocument(pdfDoc);
      setProcessing(false);
    }
  };

  useDesktopPdfTool({
    onFile: (file) => handleFileSelected([file]),
    onSave: docxBlob ? () => downloadBlob(docxBlob, outputName) : null,
    onSaveAs: docxBlob ? () => downloadBlob(docxBlob, outputName) : null,
  });

  return (
    <ToolLayout toolId="pdf-to-word">
      <NoticeBox variant="warning">
        Best for text-heavy PDFs. Complex multi-column layouts, tables, or scanned PDFs may shift
        or lose formatting.
      </NoticeBox>

      <FileDropzone
        compact={Boolean(fileInfo)}
        onFilesSelected={handleFileSelected}
        fileInfo={fileInfo}
        title="Drop a PDF here to convert it to Word (.docx)"
        hint="Extracts lines, paragraphs, headings, and page breaks inside your browser"
      />

      {error && <NoticeBox variant="error">{error}</NoticeBox>}
      {processing && <ProgressBar progress={progress} label="Generating Word (.docx) file..." />}

      {docxBlob && stats && (
        <div className="panel stack-md">
          <NoticeBox variant="success">
            Converted {stats.pages} page(s) ({stats.paragraphs} detected text blocks) to{' '}
            <strong>{outputName}</strong>.
          </NoticeBox>

          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => downloadBlob(docxBlob, outputName)}
            >
              <Download size={17} />
              <span>Download {outputName}</span>
            </button>
            <span className="row-wrap" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              <FileType size={16} />
              Ready for Microsoft Word, Google Docs, and LibreOffice
            </span>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
