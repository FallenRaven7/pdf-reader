const STORAGE_KEY = 'dailypdf-recent-files';
const MAX_RECENT = 20;

export function getRecentFiles() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecentFiles(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECENT)));
  } catch {
    // Ignore storage quota errors
  }
}

export function addRecentFile({ name, size = 0, pageCount = null, desktopPath = null }) {
  if (!name) return getRecentFiles();
  const existing = getRecentFiles();
  const prevMatch = existing.find(
    (item) =>
      (desktopPath && item.desktopPath === desktopPath) ||
      (!desktopPath && item.name === name && item.size === size)
  );

  const entry = {
    id: prevMatch?.id || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    size,
    pageCount,
    desktopPath: desktopPath || prevMatch?.desktopPath || null,
    starred: Boolean(prevMatch?.starred),
    openedAt: new Date().toISOString(),
  };

  const filtered = existing.filter((item) => item.id !== entry.id);
  const next = [entry, ...filtered].slice(0, MAX_RECENT);
  saveRecentFiles(next);
  return next;
}

export function toggleStarRecentFile(id) {
  const next = getRecentFiles().map((item) =>
    item.id === id ? { ...item, starred: !item.starred } : item
  );
  saveRecentFiles(next);
  return next;
}

export function clearRecentFiles() {
  saveRecentFiles([]);
  return [];
}

export function formatRelativeTime(isoString) {
  if (!isoString) return 'Recently';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  if (isToday) {
    return `Today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
