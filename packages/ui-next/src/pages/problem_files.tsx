import { useState } from 'react';
import { DownloadIcon } from '../components/icons';
import { Link } from '../components/link';
import { AttachmentName } from '../components/problem-attachments';
import { Empty } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type { Pdoc, ProblemAttachment, Tdoc } from '../types/hydro';

interface FilesArgs {
  pdoc: Pdoc;
  tdoc?: Tdoc;
  additional_file: ProblemAttachment[];
}

async function downloadArchive(url: string, names: string[], pid: string) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ operation: 'get_links', type: 'additional_file', files: names }),
    redirect: 'error',
  });
  const { links } = await response.json();
  if (!response.ok || !links) throw new Error('Missing download links');

  const { BlobWriter, ZipWriter } = await import('@zip.js/zip.js');
  const archive = new ZipWriter(new BlobWriter('application/zip'), { level: 0, useWebWorkers: false });
  for (const name of names) {
    if (!Object.hasOwn(links, name) || /[/\\]/.test(name)) throw new Error('Invalid attachment');
    // Stream each file in sequence so only one source is open at a time.
    const file = await fetch(links[name]);
    if (!file.ok || !file.body) throw new Error('Attachment unavailable');
    await archive.add(name, file.body);
  }
  const href = URL.createObjectURL(await archive.close());
  const link = document.createElement('a');
  link.href = href;
  link.download = `${pid}-attachments.zip`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 60000);
}

function AttachmentList({ pdoc, tdoc, additional_file: files = [] }: FilesArgs) {
  const buildUrl = useBuildUrl();
  const pid = String(pdoc.pid || pdoc.docId);
  const query: Record<string, string> = tdoc ? { tid: tdoc.docId } : {};
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    if (!selected.length || busy) return;
    if (selected.length === 1) {
      window.location.assign(buildUrl('problem_file_download', { pid, filename: selected[0] }, { ...query, type: 'additional_file' }));
      return;
    }
    setError('');
    setBusy(true);
    try {
      await downloadArchive(buildUrl('problem_files', { pid }, query), selected, pid);
    } catch {
      setError(t('Download failed. Please try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hx-page hx-edit-page">
      <section className="hx-card hx-edit-head">
        <div>
          <h1 className="hx-page-title">{t('Download Files')}</h1>
          <p className="hx-page-subtitle">{pid} · {pdoc.title}</p>
        </div>
        <Link to="problem_detail" params={{ pid }} query={query} className="hx-btn hx-btn--ghost hx-btn--sm">{t('Back to problem')}</Link>
      </section>
      <section className="hx-card hx-edit-section">
        <div className="hx-edit-section-head">
          <h3 className="hx-block-title">{t('Additional Files')} ({files.length})</h3>
          <button type="button" className="hx-btn hx-btn--primary hx-btn--sm" disabled={!selected.length || busy} onClick={download}>
            <DownloadIcon className="hx-icon-sm" />
            {busy ? t('Preparing download...') : `${t('Download Selected')} (${selected.length})`}
          </button>
        </div>
        {error && <p className="hx-edit-error" role="alert">{error}</p>}
        {files.length ? (
          <>
            <label className="hx-checkbox hx-attachment-row">
              <input
                type="checkbox"
                disabled={busy}
                checked={selected.length === files.length}
                ref={(node) => {
                  if (node) node.indeterminate = selected.length > 0 && selected.length < files.length;
                }}
                onChange={(event) => setSelected(event.target.checked ? files.map((file) => file.name) : [])}
              />
              {t('Select all')}
            </label>
            {files.map((file) => (
              <label key={file.name} className="hx-checkbox hx-attachment-row">
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={selected.includes(file.name)}
                  onChange={(event) => setSelected(event.target.checked
                    ? [...selected, file.name] : selected.filter((name) => name !== file.name))}
                />
                <AttachmentName file={file} />
              </label>
            ))}
          </>
        ) : <Empty>{t('No attachments.')}</Empty>}
      </section>
    </div>
  );
}

export default function ProblemFiles() {
  const args = usePageData().args as unknown as FilesArgs;
  useDocumentTitle(`${t('Download Files')} - ${args.pdoc.title}`);
  return <AttachmentList key={args.pdoc.docId} {...args} />;
}
