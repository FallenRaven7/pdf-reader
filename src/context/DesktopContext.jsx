import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderOpen, X } from 'lucide-react';
import { DesktopContext } from './desktopStore';
import {
  desktopPayloadToFile,
  emitDesktopToast,
  isDesktop,
  revealInFolderDesktop,
  subscribeDesktopToasts,
} from '../utils/desktop';

export function DesktopProvider({ children }) {
  const navigate = useNavigate();
  const [appInfo, setAppInfo] = useState(null);
  const [externalPdf, setExternalPdf] = useState(null);
  const [toasts, setToasts] = useState([]);

  const openHandlerRef = useRef(null);
  const saveHandlersRef = useRef({ onSave: null, onSaveAs: null });

  const registerOpenHandler = useCallback((fn) => {
    openHandlerRef.current = fn;
    return () => {
      if (openHandlerRef.current === fn) openHandlerRef.current = null;
    };
  }, []);

  const registerSaveHandler = useCallback((handlers) => {
    saveHandlersRef.current = handlers || { onSave: null, onSaveAs: null };
    return () => {
      saveHandlersRef.current = { onSave: null, onSaveAs: null };
    };
  }, []);

  const consumeExternalPdf = useCallback(() => {
    const current = externalPdf;
    setExternalPdf(null);
    return current;
  }, [externalPdf]);

  // Toast subscription
  useEffect(() => {
    return subscribeDesktopToasts((toast) => {
      setToasts((prev) => [...prev.slice(-2), toast]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== toast.id));
      }, 6000);
    });
  }, []);

  // Desktop initialization, cold-start external PDF, IPC events, and window title
  useEffect(() => {
    if (!isDesktop) return undefined;

    document.title = 'DailyPDF — Desktop PDF Reader & Toolkit';
    window.dailyPdfDesktop
      .getInfo()
      .then((info) => setAppInfo(info))
      .catch(() => {});

    const openExternalPath = async (filePath) => {
      if (!filePath) return;
      try {
        const payload = await window.dailyPdfDesktop.readPdf(filePath);
        const file = desktopPayloadToFile(payload);
        if (file) {
          setExternalPdf({ file, path: payload.path, token: Date.now() });
          navigate('/reader');
        }
      } catch (err) {
        emitDesktopToast({
          variant: 'error',
          title: 'Could not open PDF',
          detail: err?.message || 'Unable to read the selected PDF file.',
        });
      }
    };

    window.dailyPdfDesktop
      .getPendingPdfPath()
      .then((pending) => {
        if (pending) openExternalPath(pending);
      })
      .catch(() => {});

    const unsubExternal = window.dailyPdfDesktop.onOpenExternalPdf(openExternalPath);

    const unsubMenu = window.dailyPdfDesktop.onMenuCommand(async (cmd) => {
      if (cmd === 'open') {
        if (openHandlerRef.current) {
          await openHandlerRef.current();
          return;
        }
        try {
          const res = await window.dailyPdfDesktop.openPdf();
          if (!res?.canceled) {
            const file = desktopPayloadToFile(res);
            if (file) {
              setExternalPdf({ file, path: res.path, token: Date.now() });
              navigate('/reader');
            }
          }
        } catch (err) {
          emitDesktopToast({
            variant: 'error',
            title: 'Open failed',
            detail: err?.message || 'Could not open PDF.',
          });
        }
      } else if (cmd === 'save') {
        if (saveHandlersRef.current?.onSave) {
          await saveHandlersRef.current.onSave();
        } else if (saveHandlersRef.current?.onSaveAs) {
          await saveHandlersRef.current.onSaveAs();
        }
      } else if (cmd === 'save-as') {
        if (saveHandlersRef.current?.onSaveAs) {
          await saveHandlersRef.current.onSaveAs();
        } else if (saveHandlersRef.current?.onSave) {
          await saveHandlersRef.current.onSave();
        }
      }
    });

    return () => {
      unsubExternal();
      unsubMenu();
    };
  }, [navigate]);

  return (
    <DesktopContext.Provider
      value={{
        isDesktop,
        appInfo,
        externalPdf,
        consumeExternalPdf,
        registerOpenHandler,
        registerSaveHandler,
      }}
    >
      {children}

      {toasts.length > 0 && (
        <div className="desktop-toast-stack" role="region" aria-label="Notifications">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`desktop-toast ${t.variant === 'error' ? 'desktop-toast-error' : ''}`}
            >
              <div className="desktop-toast-body">
                <div className="desktop-toast-title">{t.title}</div>
                {t.detail && <div className="desktop-toast-detail">{t.detail}</div>}
                {t.filePath && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ marginTop: '0.45rem' }}
                    onClick={() => revealInFolderDesktop(t.filePath)}
                  >
                    <FolderOpen size={14} />
                    <span>Show in Folder</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                className="desktop-toast-close"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
    </DesktopContext.Provider>
  );
}
