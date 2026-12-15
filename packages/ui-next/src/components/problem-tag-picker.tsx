import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { ProblemHints } from '../types/hydro';

interface ProblemTagPickerProps {
  categories: ProblemHints['categories'];
  selected: string[];
  onClose: () => void;
  onConfirm: (tags: string[]) => void;
}

export function ProblemTagPicker({ categories: tagCategories, selected, onClose, onConfirm }: ProblemTagPickerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [tagDraft, setTagDraft] = useState(() => [...new Set(selected)]);
  const [tagSearch, setTagSearch] = useState('');
  const tagKeyword = tagSearch.trim().toLowerCase();

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    search.current?.focus();
    return () => element.close();
  }, []);

  const toggleDraftTag = (tag: string) => {
    setTagDraft((previous) => (previous.includes(tag)
      ? previous.filter((item) => item !== tag)
      : [...previous, tag]));
  };

  return (
    <dialog
      ref={dialog}
      className="hx-tag-dialog"
      aria-label={t('Select Tags')}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="hx-tag-modal">
        <div className="hx-tag-head">
          <h3>{t('Select Tags')}</h3>
          <button type="button" className="hx-tag-close" onClick={onClose} aria-label={t('Close')}>×</button>
        </div>
        <div className="hx-tag-toolbar">
          <label className="hx-tag-search">
            <input
              ref={search}
              value={tagSearch}
              onChange={(event) => setTagSearch(event.target.value)}
              placeholder={t('Search all tags')}
            />
          </label>
        </div>
        <div className="hx-tag-body">
          <div className="hx-tag-selected">
            <div className="hx-tag-selected-title">{t('Selected tags')} (<b>{tagDraft.length}</b>)</div>
            {tagDraft.length ? (
              <div className="hx-tag-selected-list">
                {tagDraft.map((tag) => (
                  <span key={tag} className="hx-tag-selected-chip">
                    {tag}
                    <button
                      type="button"
                      className="hx-tag-selected-x"
                      onClick={() => toggleDraftTag(tag)}
                      aria-label={`${t('Remove')} ${tag}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : <span className="hx-tag-empty">{t('No tags selected.')}</span>}
          </div>
          <div className="hx-tag-all">
            {tagCategories.map(([group, children]) => {
              const tags = (children || []).filter((tag) => !tagKeyword || tag.toLowerCase().includes(tagKeyword));
              if (tagKeyword && !tags.length) return null;
              return (
                <div key={group} className="hx-tag-group">
                  <div className="hx-tag-group-title">{group}</div>
                  <div className="hx-tag-chips">
                    {tags.length ? tags.map((tag) => {
                      const active = tagDraft.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`hx-tag-chip${active ? ' is-active' : ''}`}
                          aria-pressed={active}
                          onClick={() => toggleDraftTag(tag)}
                        >
                          {tag}
                        </button>
                      );
                    }) : <span className="hx-tag-empty">{t('No tags in this group.')}</span>}
                  </div>
                </div>
              );
            })}
            {tagKeyword && !tagCategories.some(([, children]) => (children || [])
              .some((tag) => tag.toLowerCase().includes(tagKeyword))) ? (
                <span className="hx-tag-empty">{t('No matching tags')}</span>
              ) : null}
          </div>
        </div>
        <div className="hx-tag-foot">
          <button type="button" className="hx-btn hx-btn--primary" onClick={() => onConfirm(tagDraft)}>{t('Confirm')}</button>
        </div>
      </div>
    </dialog>
  );
}
