import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjsLib };

/**
 * Safely loads a PDF document with PDF.js by cloning the underlying byte array
 * so PDF.js worker transfers never detach the caller's buffer.
 */
export async function loadPdfDocument(bytes) {
  const cloned = bytes instanceof Uint8Array ? bytes.slice() : new Uint8Array(bytes).slice();
  const loadingTask = pdfjsLib.getDocument({ data: cloned });
  return loadingTask.promise;
}

export async function destroyPdfDocument(pdfDoc) {
  if (!pdfDoc) return;
  try {
    if (typeof pdfDoc.destroy === 'function') {
      await pdfDoc.destroy();
    } else if (typeof pdfDoc.loadingTask?.destroy === 'function') {
      await pdfDoc.loadingTask.destroy();
    } else if (typeof pdfDoc.cleanup === 'function') {
      await pdfDoc.cleanup();
    }
  } catch {
    // Ignore errors during PDF.js teardown
  }
}

export async function getPdfPageCount(bytes) {
  let pdf = null;
  try {
    pdf = await loadPdfDocument(bytes);
    return pdf.numPages;
  } finally {
    await destroyPdfDocument(pdf);
  }
}

export async function renderPageToDataUrl(
  pdfDoc,
  pageNumber,
  { targetWidth = 220, scale = null, rotationOffset = 0, mimeType = 'image/jpeg', quality = 0.85 } = {}
) {
  const page = await pdfDoc.getPage(pageNumber);
  const baseRotation = (page.rotate + rotationOffset + 360) % 360;
  const unscaledViewport = page.getViewport({ scale: 1, rotation: baseRotation });

  const resolvedScale =
    scale !== null ? scale : Math.max(0.1, targetWidth / unscaledViewport.width);

  const viewport = page.getViewport({ scale: resolvedScale, rotation: baseRotation });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
  });

  await renderTask.promise;
  const dataUrl = canvas.toDataURL(mimeType, quality);

  // Release canvas backing memory promptly
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    width: viewport.width,
    height: viewport.height,
    pointWidth: unscaledViewport.width,
    pointHeight: unscaledViewport.height,
    rotation: baseRotation,
  };
}

export async function renderPageToBlob(
  pdfDoc,
  pageNumber,
  { scale = 1.5, rotationOffset = 0, mimeType = 'image/png', quality = 0.92 } = {}
) {
  const page = await pdfDoc.getPage(pageNumber);
  const baseRotation = (page.rotate + rotationOffset + 360) % 360;
  const viewport = page.getViewport({ scale, rotation: baseRotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const renderTask = page.render({
    canvasContext: ctx,
    viewport,
  });

  await renderTask.promise;

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error(`Failed to render page ${pageNumber}.`));
      },
      mimeType,
      quality
    );
  });

  canvas.width = 0;
  canvas.height = 0;

  return {
    blob,
    width: viewport.width,
    height: viewport.height,
  };
}
