# DailyPDF — Free Private PDF Tools

DailyPDF is a 100% client-side, privacy-first PDF toolkit built with React and Vite. Every PDF operation runs locally in your browser—no files are ever uploaded to a server.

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

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Deploy to Vercel

`vercel.json` is preconfigured with SPA rewrites so all routes refresh cleanly.

- **Option 1 (CLI):** Run `npx vercel --prod` from the project root after logging in.
- **Option 2 (Git):** Push this repository to GitHub and import it on [Vercel](https://vercel.com/new) (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
