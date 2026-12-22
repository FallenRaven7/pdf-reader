export const isDesktop =
  typeof window !== 'undefined' && Boolean(window.dailyPdfDesktop);

const toastListeners = new Set();

export function subscribeDesktopToasts(listener) {
  toastListeners.add(listener);
  return () => toastListeners.delete(listener);
}

export function emitDesktopToast(toast) {
  const payload = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    variant: 'success',
    ...toast,
  };
  toastListeners.forEach((fn) => fn(payload));
}

export function getFiltersForFilename(filename = '') {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'pdf':
      return [{ name: 'PDF Document', extensions: ['pdf'] }];
    case 'docx':
      return [{ name: 'Word Document', extensions: ['docx'] }];
    case 'txt':
      return [{ name: 'Text Document', extensions: ['txt'] }];
    case 'zip':
      return [{ name: 'ZIP Archive', extensions: ['zip'] }];
    case 'png':
      return [{ name: 'PNG Image', extensions: ['png'] }];
    case 'jpg':
    case 'jpeg':
      return [{ name: 'JPEG Image', extensions: ['jpg', 'jpeg'] }];
    default:
      return [{ name: 'All Files', extensions: ['*'] }];
  }
}

export function desktopPayloadToFile(payload) {
  if (!payload || !payload.data) return null;
  const uint8 =
    payload.data instanceof Uint8Array ? payload.data : new Uint8Array(payload.data);
  const file = new File([uint8], payload.name || 'document.pdf', {
    type: 'application/pdf',
  });
  if (payload.path) {
    file.desktopPath = payload.path;
  }
  return file;
}

export async function saveBytesDesktop(bytes, filename, filters) {
  if (!isDesktop) return { saved: false, unsupported: true };
  const payload = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const res = await window.dailyPdfDesktop.saveFile({
    defaultName: filename,
    filters: filters || getFiltersForFilename(filename),
    data: payload,
  });
  if (res?.saved) {
    emitDesktopToast({
      title: `Saved ${filename}`,
      detail: res.path,
      filePath: res.path,
    });
  }
  return res;
}

export async function writePdfDirectDesktop(filePath, bytes, filename) {
  if (!isDesktop || !filePath) return { saved: false, unsupported: true };
  const payload = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const res = await window.dailyPdfDesktop.writeFile(filePath, payload);
  if (res?.saved) {
    emitDesktopToast({
      title: `Saved changes to ${filename || 'PDF'}`,
      detail: res.path,
      filePath: res.path,
    });
  }
  return res;
}

export async function revealInFolderDesktop(filePath) {
  if (!isDesktop || !filePath) return false;
  return window.dailyPdfDesktop.revealInFolder(filePath);
}
