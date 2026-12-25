import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

function hexToRgbTuple(hex = '#fde047') {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

function isWinAnsiSafe(text) {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 255) return false;
  }
  return true;
}

async function renderTextToPng(text, { fontSize = 16, color = '#ef4444' }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const scale = 2;
  const px = fontSize * scale;
  const lines = String(text || '').split('\n');
  ctx.font = `600 ${px}px Inter, "Noto Sans Bengali", system-ui, sans-serif`;
  const maxW = Math.max(
    40,
    ...lines.map((line) => Math.ceil(ctx.measureText(line || ' ').width))
  );
  const lineH = Math.ceil(px * 1.3);
  canvas.width = maxW + 16;
  canvas.height = Math.max(24, lines.length * lineH + 12);

  ctx.font = `600 ${px}px Inter, "Noto Sans Bengali", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.fillText(line, 8, 6 + idx * lineH);
  });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const w = canvas.width / scale;
  const h = canvas.height / scale;
  canvas.width = 0;
  canvas.height = 0;
  return { bytes, width: w, height: h };
}

/**
 * Maps visual normalized coordinates (vx: 0..1 left->right, vy: 0..1 top->bottom)
 * onto unrotated PDF MediaBox coordinates for page rotations 0, 90, 180, 270.
 */
function visualPointToPdf(vx, vy, mediaW, mediaH, rot) {
  if (rot === 90) {
    return { x: vy * mediaW, y: vx * mediaH };
  }
  if (rot === 180) {
    return { x: (1 - vx) * mediaW, y: vy * mediaH };
  }
  if (rot === 270) {
    return { x: (1 - vy) * mediaW, y: (1 - vx) * mediaH };
  }
  return { x: vx * mediaW, y: (1 - vy) * mediaH };
}

function visualRectToPdf(rx, ry, rw, rh, mediaW, mediaH, rot) {
  if (rot === 90) {
    return {
      x: (ry + rh) * mediaW,
      y: rx * mediaH,
      width: rw * mediaH,
      height: rh * mediaW,
      rotate: degrees(90),
    };
  }
  if (rot === 180) {
    return {
      x: (1 - rx) * mediaW,
      y: (ry + rh) * mediaH,
      width: rw * mediaW,
      height: rh * mediaH,
      rotate: degrees(180),
    };
  }
  if (rot === 270) {
    return {
      x: (1 - (ry + rh)) * mediaW,
      y: (1 - rx) * mediaH,
      width: rw * mediaH,
      height: rh * mediaW,
      rotate: degrees(270),
    };
  }
  return {
    x: rx * mediaW,
    y: (1 - ry - rh) * mediaH,
    width: rw * mediaW,
    height: rh * mediaH,
    rotate: degrees(0),
  };
}

/**
 * Applies page order/deletions, per-page rotations, and reader annotations
 * (highlights, freehand ink strokes, text boxes, sticky notes) into a fresh PDF byte array.
 */
export async function applyReaderEditsToPdf({
  sourceBytes,
  pages,
  annotationsByPageId,
}) {
  const srcDoc = await PDFDocument.load(sourceBytes);
  const outDoc = await PDFDocument.create();
  const helvetica = await outDoc.embedFont(StandardFonts.Helvetica);

  const indices = pages.map((p) => p.originalIndex);
  const copiedPages = await outDoc.copyPages(srcDoc, indices);

  for (let i = 0; i < copiedPages.length; i++) {
    const pdfPage = copiedPages[i];
    const pageMeta = pages[i];
    if (pageMeta.rotationDelta) {
      const existing = pdfPage.getRotation().angle;
      pdfPage.setRotation(degrees((existing + pageMeta.rotationDelta + 360) % 360));
    }
    outDoc.addPage(pdfPage);

    const anns = annotationsByPageId[pageMeta.id] || [];
    if (anns.length === 0) continue;

    const { width: mediaW, height: mediaH } = pdfPage.getSize();
    const rot = ((pdfPage.getRotation().angle % 360) + 360) % 360;
    const visW = rot === 90 || rot === 270 ? mediaH : mediaW;

    for (const ann of anns) {
      if (ann.type === 'highlight') {
        const rect = visualRectToPdf(ann.x, ann.y, ann.w, ann.h, mediaW, mediaH, rot);
        pdfPage.drawRectangle({
          ...rect,
          color: hexToRgbTuple(ann.color || '#fde047'),
          opacity: 0.35,
        });
      } else if (ann.type === 'stroke' && Array.isArray(ann.points) && ann.points.length > 1) {
        const color = hexToRgbTuple(ann.color || '#ef4444');
        const thickness = Math.max(1, (ann.strokeWidth || 2.5) * (visW / 700));
        for (let j = 1; j < ann.points.length; j++) {
          const p0 = visualPointToPdf(ann.points[j - 1].x, ann.points[j - 1].y, mediaW, mediaH, rot);
          const p1 = visualPointToPdf(ann.points[j].x, ann.points[j].y, mediaW, mediaH, rot);
          pdfPage.drawLine({
            start: p0,
            end: p1,
            thickness,
            color,
            opacity: 0.92,
          });
        }
      } else if (ann.type === 'text' && ann.text?.trim()) {
        const fontSize = Math.max(10, ann.fontSize || 15);
        const colorHex = ann.color || '#dc2626';
        if (isWinAnsiSafe(ann.text) && rot === 0) {
          const pt = visualPointToPdf(ann.x, ann.y, mediaW, mediaH, rot);
          pdfPage.drawText(ann.text, {
            x: pt.x,
            y: Math.max(8, pt.y - fontSize),
            size: fontSize,
            font: helvetica,
            color: hexToRgbTuple(colorHex),
          });
        } else {
          const rendered = await renderTextToPng(ann.text, { fontSize, color: colorHex });
          const png = await outDoc.embedPng(rendered.bytes);
          const rw = Math.min(0.85, rendered.width / visW);
          const visH = rot === 90 || rot === 270 ? mediaW : mediaH;
          const rh = Math.min(0.5, rendered.height / visH);
          const rect = visualRectToPdf(ann.x, ann.y, rw, rh, mediaW, mediaH, rot);
          pdfPage.drawImage(png, rect);
        }
      } else if (ann.type === 'note' && ann.text?.trim()) {
        const sizeNorm = 20 / visW;
        const visH = rot === 90 || rot === 270 ? mediaW : mediaH;
        const sizeHNorm = 20 / visH;
        const rect = visualRectToPdf(ann.x, ann.y, sizeNorm, sizeHNorm, mediaW, mediaH, rot);
        pdfPage.drawRectangle({
          ...rect,
          color: hexToRgbTuple('#f59e0b'),
          opacity: 0.9,
        });
      }
    }
  }

  return outDoc.save();
}
