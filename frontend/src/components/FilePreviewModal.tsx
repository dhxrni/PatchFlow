import React, { useState, useEffect } from 'react';
import { X, Download, FileText, ExternalLink, Image as ImageIcon, FileCode, Loader2 } from 'lucide-react';

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  file: {
    fileName: string;
    fileUrl: string;
    fileType?: string;
    size?: number;
    createdAt?: string;
    uploaderName?: string;
  } | null;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({ isOpen, onClose, file }) => {
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loadingText, setLoadingText] = useState(false);
  const [textError, setTextError] = useState(false);

  const fileUrl = file?.fileUrl || '';
  const fileName = file?.fileName || 'Attachment';
  const ext = fileName.split('.').pop()?.toLowerCase() || '';

  const isImage = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext) || file?.fileType?.startsWith('image/');
  const isPdf = ext === 'pdf' || file?.fileType === 'application/pdf';
  const isText = ['txt', 'json', 'log', 'md', 'xml', 'csv', 'js', 'ts', 'html', 'css'].includes(ext) || file?.fileType?.startsWith('text/');

  // ALWAYS execute useEffect (React Rules of Hooks)
  useEffect(() => {
    if (isOpen && isText && fileUrl) {
      setLoadingText(true);
      setTextError(false);
      fetch(fileUrl)
        .then((res) => {
          if (!res.ok) throw new Error('Failed to load text');
          return res.text();
        })
        .then((text) => {
          setTextContent(text);
          setLoadingText(false);
        })
        .catch(() => {
          setTextError(true);
          setLoadingText(false);
        });
    } else {
      setTextContent(null);
      setLoadingText(false);
      setTextError(false);
    }
  }, [isOpen, fileUrl, isText]);

  // Robust download helper that triggers browser blob download
  const handleDownload = async () => {
    if (!fileUrl) return;
    try {
      const response = await fetch(fileUrl);
      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(fileUrl, '_blank');
    }
  };

  // Conditional return ONLY AFTER all hooks have executed
  if (!isOpen || !file) return null;

  const formattedSize = file.size
    ? (file.size > 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
      : `${(file.size / 1024).toFixed(1)} KB`)
    : null;

  const formattedDate = file.createdAt
    ? new Date(file.createdAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 transition-all animate-fadeIn">
      <div className="relative flex flex-col w-full max-w-5xl h-[85vh] bg-gray-900 border border-gray-700/70 rounded-3xl shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-800 bg-gray-900/90 shrink-0">
          <div className="flex items-center gap-3 min-w-0 pr-4">
            <div className="p-2.5 bg-gray-800 rounded-xl border border-gray-700/60 shrink-0">
              {isImage ? (
                <ImageIcon size={20} className="text-blue-400" />
              ) : isPdf ? (
                <FileText size={20} className="text-red-400" />
              ) : isText ? (
                <FileCode size={20} className="text-green-400" />
              ) : (
                <FileText size={20} className="text-amber-400" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-gray-100 truncate font-mono" title={fileName}>
                {fileName}
              </h3>
              <div className="flex items-center gap-2 text-xs text-gray-400 mt-0.5">
                {formattedSize && <span>{formattedSize}</span>}
                {formattedSize && formattedDate && <span>•</span>}
                {formattedDate && <span>Uploaded {formattedDate}</span>}
                {file.uploaderName && (
                  <>
                    <span>•</span>
                    <span className="text-primary-400">By {file.uploaderName}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-primary-600 hover:bg-primary-500 text-white transition-colors shadow-lg shadow-primary-900/20"
            >
              <Download size={14} />
              <span>Download</span>
            </button>
            <a
              href={fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 border border-gray-700/60 rounded-xl transition-colors"
              title="Open in new tab"
            >
              <ExternalLink size={16} />
            </a>
            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white bg-gray-800 hover:bg-gray-700 border border-gray-700/60 rounded-xl transition-colors"
              title="Close viewer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Viewer Body */}
        <div className="flex-1 bg-gray-950/70 p-6 overflow-auto flex items-center justify-center relative">
          {isImage ? (
            <div className="max-w-full max-h-full flex items-center justify-center">
              <img
                src={fileUrl}
                alt={fileName}
                className="max-w-full max-h-[70vh] object-contain rounded-2xl border border-gray-800 shadow-xl"
              />
            </div>
          ) : isPdf ? (
            <iframe
              src={fileUrl}
              title={fileName}
              className="w-full h-full rounded-2xl border border-gray-800 bg-white"
            />
          ) : isText ? (
            <div className="w-full h-full overflow-auto bg-gray-900/90 rounded-2xl border border-gray-800 p-4 font-mono text-xs text-gray-300">
              {loadingText ? (
                <div className="flex items-center justify-center h-full gap-2 text-gray-400">
                  <Loader2 size={18} className="animate-spin text-primary-400" />
                  <span>Loading file content...</span>
                </div>
              ) : textError ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
                  <p className="text-red-400 font-sans">Failed to load text preview.</p>
                  <button
                    onClick={handleDownload}
                    className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-xl text-xs font-sans"
                  >
                    Download File Instead
                  </button>
                </div>
              ) : (
                <pre className="whitespace-pre-wrap break-all">{textContent}</pre>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center p-8 max-w-md bg-gray-900/80 border border-gray-800 rounded-3xl shadow-xl">
              <div className="w-16 h-16 bg-gray-800 rounded-2xl border border-gray-700/60 flex items-center justify-center mb-4 text-primary-400">
                <FileText size={32} />
              </div>
              <h4 className="text-lg font-semibold text-gray-200 mb-1">{fileName}</h4>
              <p className="text-xs text-gray-400 mb-6">
                Preview is not directly supported in browser for this file type ({ext.toUpperCase() || 'document'}).
              </p>
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-2 px-6 py-3 bg-primary-600 hover:bg-primary-500 text-white text-sm font-semibold rounded-2xl shadow-lg transition-all"
              >
                <Download size={16} />
                <span>Download File to View</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
