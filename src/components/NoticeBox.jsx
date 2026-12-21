import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

const ICONS = {
  info: Info,
  warning: AlertTriangle,
  error: AlertCircle,
  success: CheckCircle2,
};

export default function NoticeBox({ variant = 'info', children }) {
  const Icon = ICONS[variant] || Info;
  return (
    <div className={`notice notice-${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      <Icon size={18} className="notice-icon" />
      <div>{children}</div>
    </div>
  );
}
