# DailyPDF — Desktop PDF Reader & Toolkit

DailyPDF is a 100% offline, privacy-first PDF Reader & Toolkit available both as a **Windows 11 Desktop App** (`.exe` installer and portable `.exe`) and as a **client-side web app** on Vercel. Every operation runs locally on your device—no files are ever uploaded to any server.

## Included Tools (12)

1. **PDF Reader & Viewer (`/reader`)** — Smooth vertical canvas viewer with zoom, fit-to-width, page jump, collapsible thumbnail sidebar, Dark Invert / Sepia reading modes, and in-PDF text search.
2. **Merge PDF (`/merge`)** — Combine multiple PDFs with drag-and-drop or Up/Down reordering.
3. **Split & Organize PDF (`/split`)** — Select, reorder, rotate, delete, or apply custom page ranges (`1-3, 5, 7-9`), then export selected pages, remaining pages, or split every page into a ZIP archive.
4. **Rotate PDF (`/rotate`)** — Rotate all pages or individual pages left, right, or 180°.
5. **Images to PDF (`/images-to-pdf`)** — Convert JPG, PNG, and WebP images into a PDF with configurable page size, orientation, and margins.
6. **PDF to Images (`/pdf-to-images`)** — Export pages as JPG or PNG at 1x, 1.5x, or 2x scale individually or bundled in a ZIP.
7. **Compress PDF (`/compress`)** — Reduce file size for image-heavy or scanned PDFs using presets or custom scale and JPEG quality.
8. **Watermark PDF (`/watermark`)** — Stamp English, Bengali/Unicode text (rendered via Canvas PNG) or image watermarks with opacity, rotation, layout, and page range controls.
9. **Add Page Numbers (`/page-numbers`)** — Insert page numbers with 6 positions, format options, starting number, margins, and cover-page skip.
10. **Sign PDF (`/sign`)** — Draw a signature on a touch/mouse pad or upload an image, then drag and resize it directly onto any page.
11. **PDF to Word (`/pdf-to-word`)** — Convert text-based PDFs into `.docx` documents with basic heading detection and page breaks.
12. **PDF to Text (`/pdf-to-text`)** — Extract readable plain text page-by-page with one-click copy or `.txt` download.

## Windows Desktop App (Electron)

### Desktop Features
- **100% Offline**: Runs locally via Electron with zero external network dependencies.
- **Native File Dialogs & Shortcuts**: `Ctrl+O` (Open PDF), `Ctrl+S` (Save directly to opened local PDF or Save As), `Ctrl+Shift+S` (Save As), plus status toast with **Show in Folder**.
- **Windows Explorer Integration**: Registered `.pdf` file association and single-instance handling so double-clicking a `.pdf` opens directly in the Reader.

### Run Desktop Dev Mode
```bash
npm install
npm run electron:dev
```
*(Note: If running from an IDE terminal that sets `ELECTRON_RUN_AS_NODE=1`, clear that variable before running Electron.)*

### Build Windows `.exe` Installers
```bash
npm run dist:win
```
Outputs inside `release/`:
- `DailyPDF Setup 1.0.0.exe` (NSIS installer with custom install directory, Desktop & Start Menu shortcuts)
- `DailyPDF 1.0.0.exe` (Standalone portable Windows executable)

## Web / Vercel Deployment

```bash
npm run dev      # Local Vite dev server
npm run build    # Production web build (dist/)
npm run lint     # Run oxlint checks
```

`vercel.json` is preconfigured with SPA rewrites so all routes refresh cleanly:
- **CLI**: `npx vercel --prod`
- **Git**: Push to GitHub and import on [Vercel](https://vercel.com/new) (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
