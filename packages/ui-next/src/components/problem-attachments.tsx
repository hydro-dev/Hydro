import { useRef, useState } from 'react';
import { useBuildUrl } from '../hooks/use-build-url';
import { t } from '../i18n';
import type { ProblemAttachment } from '../types/hydro';
import { DownloadIcon, FileIcon, PlusIcon } from './icons';

export function AttachmentName({ file }: { file: ProblemAttachment }) {
  const size = file.size;
  const unit = size && size >= 1048576 ? 2 : size && size >= 1024 ? 1 : 0;
  return (
    <span className="hx-attachment-name">
      <FileIcon className="hx-icon-sm" />
      <span>{file.name}</span>
      {size !== undefined && <small>{(size / 1024 ** unit).toFixed(unit ? 1 : 0)} {['B', 'KB', 'MB'][unit]}</small>}
    </span>
  );
}

async function fileRequest(url: string, body: FormData) {
  body.set('type', 'additional_file');
  const response = await fetch(url, { method: 'POST', headers: { Accept: 'application/json' }, body, redirect: 'error' });
  const result = await response.json();
  if (!response.ok || result.error) {
    const { message, params = [] } = result.error || {};
    throw new Error(message && response.status < 500 ? t(message, ...params) : t('Attachment operation failed.'));
  }
  return result;
}

interface EditorProps {
  pid: number;
  initial: ProblemAttachment[];
  statementFiles: string[];
  onBusy: (busy: boolean) => void;
}

export function AttachmentEditor({ pid, initial, statementFiles, onBusy }: EditorProps) {
  const buildUrl = useBuildUrl();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState(initial);
  const [renaming, setRenaming] = useState('');
  const [newName, setNewName] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');

  async function update(name: string, body: FormData, replacement?: ProblemAttachment) {
    setPending(name);
    onBusy(true);
    setError('');
    try {
      const result = await fileRequest(buildUrl('problem_files', { pid }), body);
      if (!result.url || result.pdoc?.docId !== pid) {
        throw new Error(t('Check your login and permissions before retrying.'));
      }
      setFiles((current) => {
        if (!replacement) return current.filter((item) => item.name !== name);
        if (!current.some((item) => item.name === name)) return [...current, replacement];
        return current.map((item) => (item.name === name ? replacement : item));
      });
      setRenaming('');
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Attachment operation failed.'));
      return false;
    } finally {
      setPending('');
      onBusy(false);
    }
  }

  async function upload(selected: File[]) {
    const existing = new Set(files.map((file) => file.name));
    for (const file of selected) {
      const name = file.name.trim();
      // eslint-disable-next-line no-alert
      if (existing.has(name) && !window.confirm(t('Replace attachment {0}?', name))) continue;
      const body = new FormData();
      body.set('operation', 'upload_file');
      body.set('filename', name);
      body.set('file', file);

      if (!await update(name, body, { name, size: file.size })) break;
      existing.add(name);
    }
  }

  function rename(file: ProblemAttachment) {
    const name = newName.trim();
    if (!name || name === file.name) return;
    if (files.some((item) => item.name === name)) {
      setError(t('File name already exists.'));
      return;
    }
    const body = new FormData();
    body.set('operation', 'rename_files');
    body.set('files', file.name);
    body.set('newNames', name);
    update(file.name, body, { ...file, name });
  }

  function remove(name: string) {
    // eslint-disable-next-line no-alert
    if (!window.confirm(t('Delete attachment {0}?', name))) return;
    const body = new FormData();
    body.set('operation', 'delete_files');
    body.set('files', name);
    update(name, body);
  }

  return (
    <section className="hx-card hx-edit-section">
      <div className="hx-edit-section-head">
        <h3 className="hx-block-title">{t('Additional Files')} ({files.length})</h3>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          onChange={(event) => {
            const selected = Array.from(event.target.files || []);
            event.target.value = '';
            upload(selected);
          }}
        />
        <button type="button" className="hx-btn hx-btn--ghost hx-btn--sm" disabled={!!pending} onClick={() => input.current?.click()}>
          <PlusIcon className="hx-icon-sm" />{t('Upload files')}
        </button>
      </div>
      <p className="hx-page-subtitle" role="status">
        {pending ? t('Processing {0}...', pending) : t('Attachment changes take effect immediately.')}
      </p>
      {error && <p className="hx-edit-error" role="alert">{error}</p>}
      {files.map((file) => (
        <div key={file.name} className="hx-attachment-row">
          {renaming === file.name ? (
            <>
              <input
                className="hx-input"
                aria-label={t('File name')}
                value={newName}
                maxLength={255}
                disabled={!!pending}
                onChange={(event) => setNewName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    rename(file);
                  }
                  if (event.key === 'Escape') setRenaming('');
                }}
              />
              <button
                type="button"
                className="hx-btn hx-btn--primary hx-btn--sm"
                disabled={!!pending || !newName.trim() || newName.trim() === file.name}
                onClick={() => rename(file)}
              >{t('Confirm')}</button>
              <button type="button" className="hx-link-btn" disabled={!!pending} onClick={() => setRenaming('')}>{t('Cancel')}</button>
            </>
          ) : (
            <>
              <AttachmentName file={file} />
              <a className="hx-file-link" href={buildUrl('problem_file_download', { pid, filename: file.name }, { type: 'additional_file' })}>
                <DownloadIcon className="hx-icon-sm" />{t('Download')}
              </a>
              {statementFiles.includes(file.name) ? <span className="hx-muted">{t('Used as a statement')}</span> : (
                <>
                  <button
                    type="button"
                    className="hx-link-btn"
                    disabled={!!pending}
                    onClick={() => {
                      setRenaming(file.name);
                      setNewName(file.name);
                      setError('');
                    }}
                  >{t('Rename')}</button>
                  <button type="button" className="hx-link-btn hx-link-btn--danger" disabled={!!pending} onClick={() => remove(file.name)}>
                    {t('Delete')}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      ))}
    </section>
  );
}
