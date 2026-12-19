import React, { useMemo, useState } from 'react';
import { Copy, Check, Download, FileCode2 } from 'lucide-react';

// Only eager-load source/text files; exclude Cargo build artifacts in `target`
// (huge, binary, and rewritten on every build) or Vite will run out of memory.
const rawModules = import.meta.glob(
  [
    '/avro-layout-studio/**/*.{rs,slint,toml,json,md,txt,lock}',
    '!/avro-layout-studio/target/**',
    '!/avro-layout-studio/**/target/**',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>;

export const RustSourceExplorer: React.FC = () => {
  const files = useMemo(() => {
    return Object.entries(rawModules)
      .map(([path, content]) => ({
        path: path.replace(/^\/avro-layout-studio\//, ''),
        content,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, []);

  const [selectedPath, setSelectedPath] = useState<string>(
    files.find((f) => f.path.endsWith('main_window.slint'))?.path ?? files[0]?.path ?? ''
  );
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.path.split('/').pop() ?? 'source.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
      <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-neutral-800">
          <h2 className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
            avro-layout-studio Workspace
          </h2>
          <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-neutral-400">
            {files.length} files
          </span>
        </div>
        <div className="max-h-[420px] space-y-0.5 overflow-y-auto lg:max-h-[640px]">
          {files.map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => setSelectedPath(f.path)}
              className={`font-mono-tabular flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[11px] transition-colors ${
                activeFile?.path === f.path
                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-neutral-300 dark:hover:bg-neutral-800'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span className="truncate">{f.path}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-neutral-800">
          <span className="font-mono-tabular truncate text-xs font-semibold text-slate-800 dark:text-neutral-200">
            {activeFile?.path ?? 'No file selected'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={handleDownloadFile}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
          </div>
        </div>
        <pre className="font-mono-tabular max-h-[640px] flex-1 overflow-auto p-4 text-xs leading-relaxed text-slate-800 dark:text-neutral-200">
          <code>{activeFile?.content ?? ''}</code>
        </pre>
      </div>
    </div>
  );
};
