import { Loader2 } from 'lucide-react';

export default function ProgressBar({ progress = 0, label = 'Processing...' }) {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));
  return (
    <div className="progress-wrap" role="status" aria-live="polite">
      <div className="progress-header">
        <span className="row-wrap">
          <Loader2 size={16} className="spin" color="var(--accent)" />
          <span>{label}</span>
        </span>
        <span>{clamped}%</span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${clamped}%` }} />
      </div>
    </div>
  );
}
