import { createContext, useContext } from 'react';

export const DesktopContext = createContext({
  isDesktop: false,
  appInfo: null,
  externalPdf: null,
  consumeExternalPdf: () => null,
  registerOpenHandler: () => () => {},
  registerSaveHandler: () => () => {},
});

export function useDesktop() {
  return useContext(DesktopContext);
}
