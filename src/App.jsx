import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DesktopProvider } from './context/DesktopContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import ReaderTool from './pages/tools/ReaderTool';
import MergeTool from './pages/tools/MergeTool';
import SplitTool from './pages/tools/SplitTool';
import RotateTool from './pages/tools/RotateTool';
import ImagesToPdfTool from './pages/tools/ImagesToPdfTool';
import PdfToImagesTool from './pages/tools/PdfToImagesTool';
import CompressTool from './pages/tools/CompressTool';
import WatermarkTool from './pages/tools/WatermarkTool';
import PageNumbersTool from './pages/tools/PageNumbersTool';
import SignTool from './pages/tools/SignTool';
import PdfToWordTool from './pages/tools/PdfToWordTool';
import PdfToTextTool from './pages/tools/PdfToTextTool';

const Router =
  typeof window !== 'undefined' && window.location.protocol === 'file:'
    ? HashRouter
    : BrowserRouter;

export default function App() {
  return (
    <Router>
      <DesktopProvider>
        <Navbar />
        <main className="app-main">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/reader" element={<ReaderTool />} />
            <Route path="/merge" element={<MergeTool />} />
            <Route path="/split" element={<SplitTool />} />
            <Route path="/rotate" element={<RotateTool />} />
            <Route path="/images-to-pdf" element={<ImagesToPdfTool />} />
            <Route path="/pdf-to-images" element={<PdfToImagesTool />} />
            <Route path="/compress" element={<CompressTool />} />
            <Route path="/watermark" element={<WatermarkTool />} />
            <Route path="/page-numbers" element={<PageNumbersTool />} />
            <Route path="/sign" element={<SignTool />} />
            <Route path="/pdf-to-word" element={<PdfToWordTool />} />
            <Route path="/pdf-to-text" element={<PdfToTextTool />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer />
      </DesktopProvider>
    </Router>
  );
}
