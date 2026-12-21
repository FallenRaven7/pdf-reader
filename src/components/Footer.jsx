import { ShieldCheck } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <ShieldCheck size={16} />
        <span>
          DailyPDF — All files are processed locally inside your browser — nothing is uploaded to any server.
        </span>
      </div>
    </footer>
  );
}
