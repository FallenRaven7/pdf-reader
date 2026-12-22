import { getFiltersForFilename, isDesktop, saveBytesDesktop } from './desktop';

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** idx;
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[idx]}`;
}

export async function downloadBlob(blob, filename) {
  if (isDesktop) {
    const buffer = await blob.arrayBuffer();
    return saveBytesDesktop(new Uint8Array(buffer), filename, getFiltersForFilename(filename));
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
  return { saved: true };
}

export async function downloadBytes(bytes, filename, mimeType = 'application/pdf') {
  if (isDesktop) {
    return saveBytesDesktop(bytes, filename, getFiltersForFilename(filename));
  }

  const blob = new Blob([bytes], { type: mimeType });
  return downloadBlob(blob, filename);
}

export async function readFileAsUint8Array(file) {
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}

export function stripExtension(filename) {
  return filename.replace(/\.[^/.]+$/, '') || 'document';
}

export function parsePageRange(input, totalPages) {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { pages: [], error: 'Please enter a page range (for example: 1-3, 5, 7-9).' };
  }

  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) {
    return { pages: [], error: 'Page range cannot be empty.' };
  }

  const seen = new Set();
  const pages = [];

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const pageNum = Number(token);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          pages: [],
          error: `Page ${pageNum} is out of bounds (document has ${totalPages} pages).`,
        };
      }
      if (!seen.has(pageNum)) {
        seen.add(pageNum);
        pages.push(pageNum);
      }
    } else if (/^(\d+)\s*-\s*(\d+)$/.test(token)) {
      const match = token.match(/^(\d+)\s*-\s*(\d+)$/);
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          pages: [],
          error: `Range "${token}" is out of bounds (1-${totalPages}).`,
        };
      }
      const step = start <= end ? 1 : -1;
      for (let p = start; step > 0 ? p <= end : p >= end; p += step) {
        if (!seen.has(p)) {
          seen.add(p);
          pages.push(p);
        }
      }
    } else {
      return {
        pages: [],
        error: `Invalid token "${token}". Use numbers or ranges like 1-3, 5.`,
      };
    }
  }

  return { pages, error: null };
}

function hasPngSignature(bytes) {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  );
}

function hasJpegSignature(bytes) {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export async function normalizeImageToBytes(file, { forcePng = false } = {}) {
  const rawBytes = await readFileAsUint8Array(file);

  if (!forcePng && hasPngSignature(rawBytes)) {
    return { bytes: rawBytes, format: 'png' };
  }
  if (!forcePng && hasJpegSignature(rawBytes)) {
    return { bytes: rawBytes, format: 'jpg' };
  }

  // Normalize WebP, AVIF, GIF, BMP, or mismatched image formats via offscreen Canvas
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
      image.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      throw new Error(`Image "${file.name}" has invalid dimensions.`);
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas context is unavailable.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error(`Failed to convert "${file.name}" to PNG.`));
        },
        'image/png'
      );
    });

    const pngBytes = new Uint8Array(await blob.arrayBuffer());
    return { bytes: pngBytes, format: 'png', width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function getFriendlyErrorMessage(err, fallback = 'Something went wrong while processing your file.') {
  const msg = String(err?.message || err || '');
  const name = String(err?.name || '');
  const lower = msg.toLowerCase();

  if (
    name === 'PasswordException' ||
    lower.includes('password') ||
    lower.includes('encrypted')
  ) {
    return 'This PDF is password-protected or encrypted. Please unlock it before using this tool.';
  }
  if (
    name === 'InvalidPDFException' ||
    lower.includes('invalid pdf') ||
    lower.includes('no pdf header') ||
    lower.includes('failed to parse')
  ) {
    return 'This file does not appear to be a valid or readable PDF document.';
  }
  if (lower.includes('corrupt') || lower.includes('stream')) {
    return 'The file seems corrupted or uses an unsupported PDF structure.';
  }
  return msg || fallback;
}
