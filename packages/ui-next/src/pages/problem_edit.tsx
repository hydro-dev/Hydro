import { type FormEvent, useMemo, useRef, useState } from 'react';
import { PlusIcon, SendIcon } from '../components/icons';
import { Link } from '../components/link';
import { AttachmentEditor } from '../components/problem-attachments';
import { ProblemTagPicker } from '../components/problem-tag-picker';
import { Tag } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type { Pdoc, UiHints } from '../types/hydro';
import { DIFFICULTY_LEVELS, difficultyColor, difficultyLabel } from '../utils/difficulty';

interface StatementEntry {
  name: string;
  lang: string;
  content?: string;
  file?: string;
}

interface ProblemEditArgs {
  pdoc?: Pdoc;
  page_name?: string;
  statementsJSON?: string;
  statementLangs?: Record<string, string>;
  additional_file?: Pdoc['additional_file'];
  uiHints?: UiHints;
}

export default function ProblemEdit() {
  const args = usePageData().args as unknown as ProblemEditArgs;
  const { pdoc, statementLangs = {}, additional_file: additionalFiles = [], uiHints } = args;
  const hints = uiHints?.problem;
  const isCreate = !pdoc;
  const buildUrl = useBuildUrl();
  const langEntries = Object.entries(statementLangs);

  const [pid, setPid] = useState(pdoc?.pid || '');
  const [title, setTitle] = useState(pdoc?.title || '');
  const [hidden, setHidden] = useState(!!pdoc?.hidden);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [tags, setTags] = useState<string>((pdoc?.tag || []).join(', '));
  const [difficulty, setDifficulty] = useState(
    pdoc?.difficulty !== undefined && pdoc?.difficulty !== null ? String(pdoc.difficulty) : '0',
  );
  const [statements, setStatements] = useState<StatementEntry[]>(() => {
    try {
      const parsed = JSON.parse(args.statementsJSON || '[]');
      if (Array.isArray(parsed) && parsed.length) return parsed;
    } catch {
      // Fall through to a default statement.
    }
    return [{ name: 'zh.md', lang: 'zh', content: '' }];
  });
  const [newLang, setNewLang] = useState('');
  const availableLangs = langEntries.filter(([code]) => !statements.some((entry) => entry.lang === code));
  const selectedLang = availableLangs.find(([code]) => code === newLang)?.[0] || availableLangs[0]?.[0] || '';

  const content = useMemo(() => JSON.stringify(statements.map((statement) => ({
    name: statement.name,
    lang: statement.lang,
    ...(statement.file ? { file: statement.file } : {}),
    ...(statement.content ? { content: statement.content } : {}),
  }))), [statements]);

  const action = isCreate
    ? buildUrl('problem_create')
    : buildUrl('problem_edit', { pid: pdoc?.docId || '' });

  const [editingFiles, setEditingFiles] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const form = useRef<HTMLFormElement>(null);
  const showErrors = (messages: Record<string, string>) => {
    setErrors(messages);
    if (Object.keys(messages).length) {
      requestAnimationFrame(() => form.current?.querySelector('.hx-edit-error')?.scrollIntoView({ block: 'center' }));
    }
  };

  const clearError = (field: string) => {
    if (!errors[field]) return;
    setErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const errorFor = (field: string) => errors[field] && (
    <span className="hx-edit-error" role="alert">{errors[field]}</span>
  );

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || editingFiles) return;
    const invalid: Record<string, string> = {};
    if (pid && !/^(?:[a-z0-9]{1,10}-)?[a-z][a-z0-9]*$/i.test(pid)) invalid.pid = t('Invalid problem ID format.');
    if (!title.trim() || title.length > 64) invalid.title = t('Enter a title of 1 to 64 characters.');
    if (tags && (!tags.trim() || tags.trim().length >= 65536)) invalid.tag = t('Invalid tags.');
    if (content.length >= 65536) invalid.content = t('Statements are too long.');
    statements.forEach((entry, index) => {
      if (!entry.file && !entry.content?.trim()) invalid[`entry${index}`] = t('Enter a statement.');
    });
    showErrors(invalid);
    if (Object.keys(invalid).length) return;

    const body = new FormData(event.currentTarget);
    setSaving(true);
    try {
      const response = await fetch(action, {
        method: 'POST', headers: { Accept: 'application/json' }, body, redirect: 'error',
      });
      const result = await response.json();
      const { error } = result;
      if (error?.name === 'ProblemAlreadyExistError') {
        showErrors({ pid: t('Problem {0} already exists.', pid) });
      } else if (error?.name === 'ValidationError') {
        const [field, , detail] = error.params || [];
        const index = statements.findIndex((entry) => detail && (entry.name === detail || entry.file === detail));
        if (field?.startsWith('statement.')) {
          showErrors({ [index < 0 ? 'content' : `entry${index}`]: t('Invalid statement: {0}', detail || field) });
        } else if (['pid', 'title', 'tag', 'difficulty', 'hidden', 'content'].includes(field)) {
          showErrors({ [field]: t('Invalid value. Please check this field.') });
        } else {
          showErrors({ form: t(error.message, ...(error.params || [])) });
        }
      } else if (error || !response.ok) {
        showErrors({ form: error?.message && response.status < 500
          ? t(error.message, ...(error.params || [])) : t('Could not save. Please try again.') });
      } else {
        // A login or domain-join redirect also returns HTTP 200 with a URL.
        const target = new URL(result.url, window.location.href);
        const expected = isCreate ? result.pid && buildUrl('problem_files', { pid: result.pid })
          : buildUrl('problem_detail', { pid: pid || pdoc?.docId });
        if (target.origin === window.location.origin && target.pathname === expected) {
          window.location.assign(target.href);
        } else {
          showErrors({ form: t('Check your login and permissions before retrying.') });
        }
      }
    } catch {
      showErrors({ form: t('Save unconfirmed. Check your connection and try again.') });
    } finally {
      setSaving(false);
    }
  };

  useDocumentTitle(isCreate ? t('Create Problem') : `${t('Edit')} - ${pdoc?.title || ''}`);
  const tagList = [...new Set(tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))];
  const categories = hints?.categories || [];
  const useFilterPicker = isCreate && categories.length > 0;
  const tagInput = (
    <input
      id="problem-tags"
      name="tag"
      className="hx-input"
      aria-label={t('Tags')}
      value={tags}
      onChange={(event) => setTags(event.target.value)}
      placeholder={t('Split by comma')}
    />
  );
  const applyTags = (next: string[]) => {
    setTags(next.join(', '));
    clearError('tag');
    setTagModalOpen(false);
  };

  const updateStatement = (index: number, value: string) => {
    clearError(`entry${index}`);
    clearError('content');
    setStatements((current) => current.map((statement, i) => (i === index ? { ...statement, content: value } : statement)));
  };

  const addLanguage = () => {
    if (!selectedLang) return;
    setStatements((current) => [...current, { name: `${selectedLang}.md`, lang: selectedLang, content: '' }]);
    setNewLang('');
    setErrors({});
  };

  return (
    <div className="hx-page hx-edit-page">
      <section className="hx-card hx-edit-head">
        <div>
          <h1 className="hx-page-title">{isCreate ? t('Create Problem') : t('Edit Problem')}</h1>
          <p className="hx-page-subtitle">{isCreate ? t('Create a new problem.') : pdoc?.title}</p>
        </div>
        {!isCreate ? (
          <Link to="problem_detail" params={{ pid: pdoc?.pid || pdoc?.docId }} className="hx-btn hx-btn--ghost hx-btn--sm">
            {t('Back to problem')}
          </Link>
        ) : null}
      </section>

      <form
        ref={form}
        noValidate
        method="post"
        action={action}
        className="hx-edit-layout hx-edit-layout--full"
        onSubmit={save}
        onChange={(event) => {
          if (event.target instanceof HTMLInputElement) clearError(event.target.name);
        }}
      >
        <fieldset className="hx-edit-main" disabled={saving}>
          <section className="hx-card hx-edit-section">
            <h3 className="hx-block-title">{t('Basic Info')}</h3>
            <div className="hx-edit-grid">
              <label className="hx-field">
                <span>{t('PID')}</span>
                <input name="pid" className="hx-input" value={pid} onChange={(event) => setPid(event.target.value)} placeholder="P1000" />
                {errorFor('pid')}
              </label>
              <label className="hx-field hx-edit-span-3">
                <span>{t('Title')}</span>
                <input name="title" className="hx-input" value={title} onChange={(event) => setTitle(event.target.value)} required />
                {errorFor('title')}
              </label>
              <div className="hx-field hx-edit-field-full">
                {useFilterPicker ? (
                  <>
                    <span>{t('Tags')}</span>
                    <div className="hx-pf-chips">
                      <button type="button" className="hx-pf-tagbtn" aria-haspopup="dialog" onClick={() => setTagModalOpen(true)}>
                        {tagList.length ? t('Filter conditions ({0})', tagList.length) : t('Filter conditions (algorithm / type)')}
                      </button>
                      {tagList.map((tag) => (
                        <span className="hx-pf-selchip" key={tag}>
                          {tag}
                          <button
                            type="button"
                            className="hx-pf-selchip-x"
                            aria-label={`${t('Remove')} ${tag}`}
                            onClick={() => applyTags(tagList.filter((item) => item !== tag))}
                          >×</button>
                        </span>
                      ))}
                    </div>
                    <details className="hx-edit-custom-tags">
                      <summary>{t('Enter tags manually')}</summary>
                      {tagInput}
                    </details>
                  </>
                ) : (
                  <>
                    <label htmlFor="problem-tags">{t('Tags')}</label>
                    <div className="hx-edit-tag-input">
                      {tagInput}
                      {categories.length ? (
                        <button type="button" className="hx-btn hx-btn--ghost" aria-haspopup="dialog" onClick={() => setTagModalOpen(true)}>
                          {t('Select Tags')}{tagList.length ? ` (${tagList.length})` : ''}
                        </button>
                      ) : null}
                    </div>
                    {tagList.length ? (
                      <div className="hx-edit-tags">
                        {tagList.map((tag) => <Tag key={tag} color="teal">{tag}</Tag>)}
                      </div>
                    ) : null}
                  </>
                )}
                {errorFor('tag')}
              </div>
              <div className="hx-field hx-edit-field-full">
                <span>{t('Difficulty')}</span>
                <input type="hidden" name="difficulty" value={difficulty} />
                {errorFor('difficulty')}
                <div className="hx-difficulty-pills">
                  {[0, ...DIFFICULTY_LEVELS].map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`hx-difficulty-pill${String(value) === difficulty ? ' is-active' : ''}`}
                      onClick={() => {
                        clearError('difficulty');
                        setDifficulty(String(value));
                      }}
                    >
                      <span style={{ color: difficultyColor(value) }}>{difficultyLabel(value)}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label className="hx-checkbox hx-edit-checkbox hx-edit-field-full">
                <input type="checkbox" name="hidden" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
                <span>{t('Hidden')}</span>
                {errorFor('hidden')}
              </label>
            </div>
          </section>

          <section className="hx-card hx-edit-section">
            <div className="hx-edit-section-head">
              <h3 className="hx-block-title">{t('Statements')}</h3>
              {langEntries.length ? (
                <div className="hx-edit-add-lang">
                  <select className="hx-select hx-select--sm" value={selectedLang} onChange={(event) => setNewLang(event.target.value)}>
                    {langEntries.map(([code, name]) => (
                      <option key={code} value={code} disabled={statements.some((statement) => statement.lang === code)}>{name}</option>
                    ))}
                  </select>
                  <button type="button" className="hx-btn hx-btn--ghost hx-btn--sm" onClick={addLanguage} disabled={!selectedLang}>
                    <PlusIcon className="hx-icon-sm" />{t('Add language')}
                  </button>
                </div>
              ) : null}
            </div>
            <input type="hidden" name="content" value={content} />
            {errorFor('content')}
            <div className="hx-statement-editor-list">
              {statements.map((statement, index) => (
                <div key={`${statement.lang}-${statement.name}`} className="hx-statement-editor-item">
                  <div className="hx-statement-editor-head">
                    <div>
                      <b>{statementLangs[statement.lang] || statement.lang}</b>
                      <span>{statement.name}</span>
                      {statement.file ? <Tag color="orange">{t('File')}: {statement.file}</Tag> : null}
                    </div>
                    {!statement.file && statements.length > 1 ? (
                      <button
                        type="button"
                        className="hx-link-btn hx-link-btn--danger"
                        onClick={() => {
                          setStatements((current) => current.filter((_, i) => i !== index));
                          setErrors({});
                        }}
                      >
                        {t('Remove')}
                      </button>
                    ) : null}
                  </div>
                  {errorFor(`entry${index}`)}
                  {statement.file ? (
                    <p className="hx-muted hx-statement-file-note">
                      {t('This statement is stored in an additional file. Edit it in the classic UI.')}
                    </p>
                  ) : (
                    <textarea
                      className="hx-statement-editor"
                      value={statement.content || ''}
                      onChange={(event) => updateStatement(index, event.target.value)}
                      required
                      spellCheck={false}
                      placeholder={t('Write the statement in Markdown...')}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>

          {pdoc && !pdoc.reference && (
            <AttachmentEditor
              key={pdoc.docId}
              pid={pdoc.docId}
              initial={additionalFiles}
              statementFiles={statements.flatMap((entry) => (entry.file ? [entry.file] : []))}
              onBusy={setEditingFiles}
            />
          )}

          {errorFor('form')}
          <div className="hx-edit-actions">
            <Link
              to={isCreate ? 'problem_main' : 'problem_detail'}
              params={isCreate ? undefined : { pid: pdoc?.pid || pdoc?.docId }}
              className="hx-btn hx-btn--ghost"
            >
              {t('Cancel')}
            </Link>
            <button type="submit" disabled={editingFiles} className="hx-btn hx-btn--primary">
              <SendIcon className="hx-icon-sm" />{saving ? t('Saving...') : isCreate ? t('Create') : t('Update')}
            </button>
          </div>
        </fieldset>
      </form>
      {tagModalOpen && (
        <ProblemTagPicker
          categories={isCreate ? categories : categories.map(([group, children]) => [group, [...new Set([group, ...children])]])}
          selected={tagList}
          onClose={() => setTagModalOpen(false)}
          onConfirm={applyTags}
        />
      )}
    </div>
  );
}
