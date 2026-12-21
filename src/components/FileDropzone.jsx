import { useRef, useState } from 'react';
import { UploadCloud, FileCheck2 } from 'lucide-react';
import { formatBytes } from '../utils/file';

export default function FileDropzone({
  accept = 'application/pdf,.pdf',
  multiple = false,
  onFilesSelected,
  title = 'Drop your PDF here, or click to browse',
  hint = 'Processed 100% locally in your browser',
  fileInfo = null,
  compact = false,
  disabled = false,
}) {
  const inputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFiles = (fileList) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    const files = Array.from(fileList);
    onFilesSelected(files);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      className={`dropzone ${compact ? 'dropzone-compact' : ''} ${dragOver ? 'drag-over' : ''}`}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        disabled={disabled}
        onChange={(e) => handleFiles(e.target.files)}
      />

      <div className="dropzone-icon">
        <UploadCloud size={26} />
      </div>
      <p className="dropzone-title">{title}</p>
      <p className="dropzone-hint">{hint}</p>

      {fileInfo && (
        <div className="file-summary-pill">
          <FileCheck2 size={16} color="var(--success)" />
          <span>{fileInfo.name}</span>
          <span>• {formatBytes(fileInfo.size)}</span>
          {typeof fileInfo.pageCount === 'number' && (
            <span>• {fileInfo.pageCount} {fileInfo.pageCount === 1 ? 'page' : 'pages'}</span>
          )}
        </div>
      )}
    </div>
  );
}
