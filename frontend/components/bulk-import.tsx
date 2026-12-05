'use client';

import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { posDownload, posUpload } from '@/lib/api-client';
import { Modal } from '@/components/ui';

export interface ImportIssue {
  row: number;
  message: string;
}

export interface ImportReport {
  totalRows: number;
  created: number;
  skipped: number;
  failed: number;
  brandsCreated: number;
  errors: ImportIssue[];
  skippedRows: ImportIssue[];
  issuesTruncated: boolean;
}

type Tone = 'ok' | 'error';

/** How many per-row issues are listed before collapsing into a count. */
const VISIBLE_ISSUES = 25;

function IssueList({ issues, tone }: { issues: ImportIssue[]; tone: 'error' | 'skip' }) {
  if (issues.length === 0) return null;
  const shown = issues.slice(0, VISIBLE_ISSUES);
  const hidden = issues.length - shown.length;

  return (
    <div className="mt-2 space-y-1">
      {shown.map((issue) => (
        <div
          key={`${tone}-${issue.row}-${issue.message}`}
          className={`flex gap-2 rounded border px-2.5 py-1.5 text-[11px] ${
            tone === 'error'
              ? 'border-danger/30 bg-danger-wash text-danger'
              : 'border-line bg-surface-2 text-fg-3'
          }`}
        >
          <span className="mono-num shrink-0 font-semibold">Row {issue.row}</span>
          <span className="min-w-0 flex-1 break-words">{issue.message}</span>
        </div>
      ))}
      {hidden > 0 ? (
        <div className="text-[11px] text-fg-3">…and {hidden} more.</div>
      ) : null}
    </div>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-md border border-line bg-surface-2 px-3 py-2">
      <div className="label mb-0">{label}</div>
      <div className={`mono-num text-lg font-semibold ${tone ?? ''}`}>{value}</div>
    </div>
  );
}

/**
 * Shows the per-row outcome of a bulk import: what was created, what was left
 * alone because it already existed, and what failed and why.
 */
export function ImportReportModal({
  report,
  entityLabel,
  onClose,
}: {
  report: ImportReport | null;
  entityLabel: string;
  onClose: () => void;
}) {
  if (!report) return null;

  const allSkipped = report.created === 0 && report.failed === 0 && report.skipped > 0;

  return (
    <Modal
      open={Boolean(report)}
      onClose={onClose}
      title={`${entityLabel} import summary`}
      subtitle={`${report.totalRows} data row${report.totalRows === 1 ? '' : 's'} read from the workbook.`}
      maxWidth="max-w-2xl"
    >
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <SummaryTile label="Created" value={report.created} tone="text-ok" />
        <SummaryTile label="Skipped" value={report.skipped} />
        <SummaryTile label="Failed" value={report.failed} tone={report.failed > 0 ? 'text-danger' : ''} />
        {report.brandsCreated > 0 ? (
          <SummaryTile label="New Brands" value={report.brandsCreated} />
        ) : null}
      </div>

      {allSkipped ? (
        <p className="mt-3 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-fg-2">
          Nothing was imported because every row already exists. Imports never overwrite existing
          records — edit them on this page instead.
        </p>
      ) : null}

      {report.errors.length > 0 ? (
        <div className="mt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-danger">
            <AlertCircle className="h-3.5 w-3.5" />
            Rows that could not be imported
          </div>
          <IssueList issues={report.errors} tone="error" />
        </div>
      ) : null}

      {report.skippedRows.length > 0 ? (
        <div className="mt-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-fg-2">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Rows skipped as already existing
          </div>
          <IssueList issues={report.skippedRows} tone="skip" />
        </div>
      ) : null}

      {report.issuesTruncated ? (
        <p className="mt-3 text-[11px] text-fg-3">
          Some rows are not listed above. Fix the workbook and import it again — already-imported
          rows will simply be skipped.
        </p>
      ) : null}

      <div className="mt-5 flex justify-end">
        <button type="button" className="btn-primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/** Downloads an .xlsx export for the given endpoint and reports the outcome. */
export function BulkExportButton({
  endpoint,
  fallbackFilename,
  label = 'Export',
  onMessage,
}: {
  endpoint: string;
  fallbackFilename: string;
  label?: string;
  onMessage: (message: string, tone: Tone) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    try {
      const filename = await posDownload(endpoint, fallbackFilename);
      onMessage(`Downloaded ${filename}.`, 'ok');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="btn" onClick={handleClick} disabled={busy}>
      <Download className="h-3.5 w-3.5" />
      {busy ? 'Preparing…' : label}
    </button>
  );
}

/**
 * File-picker button that uploads an .xlsx workbook to an import endpoint,
 * then shows the per-row report and refreshes the caller's list.
 */
export function BulkImportButton({
  endpoint,
  entityLabel,
  onImported,
  onMessage,
}: {
  endpoint: string;
  entityLabel: string;
  onImported: () => void;
  onMessage: (message: string, tone: Tone) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);

  async function handleFile(file: File) {
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const result = await posUpload<ImportReport>(endpoint, formData);
      setReport(result);

      const parts = [`${result.created} created`];
      if (result.skipped > 0) parts.push(`${result.skipped} skipped`);
      if (result.failed > 0) parts.push(`${result.failed} failed`);
      onMessage(
        `${entityLabel} import finished — ${parts.join(', ')}.`,
        result.failed > 0 ? 'error' : 'ok',
      );
      if (result.created > 0) onImported();
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
      >
        {busy ? (
          <FileSpreadsheet className="h-3.5 w-3.5 animate-pulse" />
        ) : (
          <Upload className="h-3.5 w-3.5" />
        )}
        {busy ? 'Importing…' : 'Import'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        disabled={busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Reset first so picking the same file twice still fires onChange.
          e.target.value = '';
          if (file) void handleFile(file);
        }}
      />
      <ImportReportModal
        report={report}
        entityLabel={entityLabel}
        onClose={() => setReport(null)}
      />
    </>
  );
}
