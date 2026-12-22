import { useEffect, useRef } from 'react';
import { useDesktop } from '../context/desktopStore';
import { desktopPayloadToFile, isDesktop } from './desktop';

export function useDesktopPdfTool({ onFile, onMultipleFiles, onSave, onSaveAs }) {
  const { registerOpenHandler, registerSaveHandler } = useDesktop();
  const callbacksRef = useRef({ onFile, onMultipleFiles, onSave, onSaveAs });

  useEffect(() => {
    callbacksRef.current = { onFile, onMultipleFiles, onSave, onSaveAs };
  });

  useEffect(() => {
    if (!isDesktop) return undefined;

    const unsubOpen = registerOpenHandler(async () => {
      if (callbacksRef.current.onMultipleFiles) {
        const res = await window.dailyPdfDesktop.openPdfs();
        if (!res?.canceled && Array.isArray(res.files) && res.files.length > 0) {
          const files = res.files.map(desktopPayloadToFile).filter(Boolean);
          if (files.length > 0) await callbacksRef.current.onMultipleFiles(files);
        }
      } else if (callbacksRef.current.onFile) {
        const res = await window.dailyPdfDesktop.openPdf();
        if (!res?.canceled) {
          const file = desktopPayloadToFile(res);
          if (file) await callbacksRef.current.onFile(file);
        }
      }
    });

    const unsubSave = registerSaveHandler({
      onSave: async () => {
        if (callbacksRef.current.onSave) {
          await callbacksRef.current.onSave();
        } else if (callbacksRef.current.onSaveAs) {
          await callbacksRef.current.onSaveAs();
        }
      },
      onSaveAs: async () => {
        if (callbacksRef.current.onSaveAs) {
          await callbacksRef.current.onSaveAs();
        } else if (callbacksRef.current.onSave) {
          await callbacksRef.current.onSave();
        }
      },
    });

    return () => {
      unsubOpen();
      unsubSave();
    };
  }, [registerOpenHandler, registerSaveHandler]);
}
