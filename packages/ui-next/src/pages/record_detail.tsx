import { useEffect, useState } from 'react';
import {
  DownloadIcon, FlagIcon, TrophyIcon, UserIcon,
} from '../components/icons';
import { Link } from '../components/link';
import { RecordStatusBadge } from '../components/record-status';
import { Empty, Tag } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type {
  Pdoc, Rdoc, Tdoc, UiHints, UserDoc,
} from '../types/hydro';
import {
  formatDateTime, getScoreColor, objectIdDate, STATUS, STATUS_TEXTS, statusClass,
} from '../utils/contest';
import { rootUserClass } from '../utils/user';

interface TestCase {
  id?: number;
  subtaskId?: number;
  status?: number;
  score?: number;
  time?: number;
  memory?: number;
  message?: string;
}

interface RecordDetailArgs {
  rdoc: Rdoc;
  udoc?: UserDoc;
  pdoc?: Pdoc | null;
  tdoc?: Tdoc | null;
  rev?: string;
  allRevs?: Record<string, string>;
  uiHints?: UiHints;
}

function formatMemory(kb?: number): string {
  if (kb === undefined || kb === null) return '-';
  if (kb >= 1024 * 1024) return `${Math.round((kb / 1024 / 1024) * 10) / 10}GB`;
  if (kb >= 1024) return `${Math.round((kb / 1024) * 10) / 10}MB`;
  return `${kb}KB`;
}

function formatCodeSize(length?: number): string {
  if (!length) return '-';
  if (length >= 1024) return `${Math.round((length / 1024) * 10) / 10}KB`;
  return `${length}B`;
}

function judgeText(value: any): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    if (typeof value.message === 'string') {
      let text = value.message;
      for (const [index, param] of (value.params || []).entries()) {
        text = text.replaceAll(`{${index}}`, String(param));
      }
      return text;
    }
    return JSON.stringify(value);
  }
  return String(value ?? '');
}

export default function RecordDetail() {
  const args = usePageData().args as unknown as RecordDetailArgs;
  const {
    rdoc: initialRdoc, udoc, pdoc, tdoc, rev, allRevs = {}, uiHints,
  } = args;
  const [local, setLocal] = useState(() => ({ id: initialRdoc._id, rdoc: initialRdoc }));
  const rdoc = local.id === initialRdoc._id ? local.rdoc : initialRdoc;
  const hints = uiHints?.record;
  const status = rdoc.status;
  const statusKind = statusClass(status);
  const statusText = status !== undefined ? t(STATUS_TEXTS[status]) : t('Unknown');
  const problemId = pdoc?.pid || pdoc?.docId;
  const submitAt = objectIdDate(rdoc._id);
  const revisionList = Object.entries(allRevs)
    .sort((a, b) => new Date(b[1]).getTime() - new Date(a[1]).getTime());

  const pending = status === STATUS.WAITING
    || status === STATUS.JUDGING
    || status === STATUS.COMPILING
    || status === STATUS.FETCHED;

  useEffect(() => {
    if (rev || !pending) return undefined;
    let alive = true;
    const url = window.location.pathname + window.location.search;
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'x-hydro-inject': 'uicontext,usercontext,pagename,uihints',
          },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (alive && data?.rdoc) {
          setLocal({ id: initialRdoc._id, rdoc: data.rdoc });
        }
      } catch {
        // Keep the last known state and retry on the next tick.
      }
    }, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [initialRdoc._id, pending, rev]);

  useDocumentTitle(`${pdoc?.title || t('Record')} - ${statusText}`);

  return (
    <div className="hx-page hx-record-detail-page">
      <section className={`hx-card hx-record-hero is-${statusKind}`}>
        <div className="hx-record-hero-main">
          <div className="hx-record-hero-status">
            {status !== undefined ? <RecordStatusBadge status={status} score={rdoc.score} showScore /> : null}
            <h1>{statusText}</h1>
            {rdoc.score !== undefined ? (
              <b style={{ color: getScoreColor(rdoc.score) }}>{rdoc.score}</b>
            ) : null}
            {rdoc.progress ? <span className="hx-muted">{Math.round(rdoc.progress)}%</span> : null}
          </div>
          <div className="hx-record-hero-meta">
            {pdoc && problemId ? (
              <Link to="problem_detail" params={{ pid: problemId }} query={tdoc ? { tid: tdoc.docId } : undefined}>
                {pdoc.title}
              </Link>
            ) : <span>{t('Problem')}</span>}
            {udoc ? (
              <Link to="user_detail" params={{ uid: udoc._id || rdoc.uid }} className={rootUserClass(udoc).trim() || undefined}>
                <UserIcon className="hx-icon-sm" />{udoc.displayName || udoc.uname}
              </Link>
            ) : null}
            {tdoc ? (
              <Link to="contest_detail" params={{ tid: tdoc.docId }} className="hx-record-hero-contest">
                <TrophyIcon className="hx-icon-sm" />{tdoc.title}
              </Link>
            ) : null}
            <span>{formatDateTime(submitAt)}</span>
            {rev ? <Tag color="orange">{t('History version')}</Tag> : null}
          </div>
        </div>
        <div className="hx-record-hero-actions">
          {hints?.canRejudge ? (
            <form method="post">
              <button type="submit" name="operation" value="rejudge" className="hx-btn hx-btn--ghost hx-btn--sm">
                <FlagIcon className="hx-icon-sm" />{t('Rejudge')}
              </button>
            </form>
          ) : null}
          {hints?.canHack ? (
            <Link
              to="problem_hack"
              params={{ pid: problemId, rid: rdoc._id }}
              query={tdoc ? { tid: tdoc.docId } : undefined}
              className="hx-btn hx-btn--ghost hx-btn--sm"
            >
              <FlagIcon className="hx-icon-sm" />{t('Hack')}
            </Link>
          ) : null}
        </div>
      </section>

      <div className="hx-record-detail-layout">
        <div className="hx-record-detail-main">
          <section className="hx-card hx-record-block">
            <h3 className="hx-block-title">{t('Test Cases')}</h3>
            {!rdoc.testCases?.length ? <Empty>{t('No test case data')}</Empty> : (
              <div className="hx-table-scroll">
                <table className="hx-table hx-record-case-table">
                  <thead>
                    <tr>
                      <th style={{ width: 90 }}>#</th>
                      <th style={{ width: 130 }}>{t('Status')}</th>
                      <th>{t('Score')}</th>
                      <th>{t('Time')}</th>
                      <th>{t('Memory')}</th>
                      <th>{t('Message')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rdoc.testCases.map((testCase: TestCase, index: number) => (
                      <tr key={index}>
                        <td>#{testCase.subtaskId || 1}{testCase.id ? `-${testCase.id}` : ''}</td>
                        <td>
                          <RecordStatusBadge status={testCase.status} score={testCase.score} showScore />
                        </td>
                        <td>{testCase.score ?? '-'}</td>
                        <td>{testCase.time !== undefined ? `${Math.round(testCase.time)}ms` : '-'}</td>
                        <td>{formatMemory(testCase.memory)}</td>
                        <td>{testCase.message ? judgeText(testCase.message) : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {rdoc.compilerTexts?.length ? (
            <section className="hx-card hx-record-block">
              <h3 className="hx-block-title">{t('Compiler Output')}</h3>
              <pre className="hx-record-pre">{rdoc.compilerTexts.map(judgeText).join('\n')}</pre>
            </section>
          ) : null}
          {rdoc.judgeTexts?.length ? (
            <section className="hx-card hx-record-block">
              <h3 className="hx-block-title">{t('Judge Output')}</h3>
              <pre className="hx-record-pre">{rdoc.judgeTexts.map(judgeText).join('\n')}</pre>
            </section>
          ) : null}

          {rdoc.code ? (
            <section className="hx-card hx-record-block">
              <div className="hx-record-block-head">
                <h3 className="hx-block-title">{t('Code')}</h3>
                <a className="hx-btn hx-btn--ghost hx-btn--sm" href="?download=true">
                  <DownloadIcon className="hx-icon-sm" />{t('Download')}
                </a>
              </div>
              <pre className="hx-record-code"><code>{rdoc.code}</code></pre>
            </section>
          ) : null}
        </div>

        <aside className="hx-record-detail-side">
          <section className="hx-card hx-record-block">
            <h3 className="hx-block-title">{t('Information')}</h3>
            <div className="hx-info-row">
              <span>{t('Submit By')}</span>
              <b>{udoc ? (
                <Link to="user_detail" params={{ uid: udoc._id || rdoc.uid }} className={`hx-info-user${rootUserClass(udoc)}`}>
                  {udoc.displayName || udoc.uname}
                </Link>
              ) : `#${rdoc.uid}`}</b>
            </div>
            {pdoc && problemId ? (
              <div className="hx-info-row">
                <span>{t('Problem')}</span>
                <b>
                  <Link to="problem_detail" params={{ pid: problemId }} query={tdoc ? { tid: tdoc.docId } : undefined} className="hx-info-user">
                    {pdoc.title}
                  </Link>
                </b>
              </div>
            ) : null}
            {tdoc ? (
              <div className="hx-info-row">
                <span>{t('Contest')}</span>
                <b><Link to="contest_detail" params={{ tid: tdoc.docId }} className="hx-info-user">{tdoc.title}</Link></b>
              </div>
            ) : null}
            {rdoc.lang ? <div className="hx-info-row"><span>{t('Language')}</span><b>{rdoc.lang}</b></div> : null}
            {rdoc.code ? <div className="hx-info-row"><span>{t('Code Length')}</span><b>{formatCodeSize(rdoc.code.length)}</b></div> : null}
            <div className="hx-info-row"><span>{t('Submit At')}</span><b>{formatDateTime(submitAt)}</b></div>
            {rdoc.judgeAt ? <div className="hx-info-row"><span>{t('Judged At')}</span><b>{formatDateTime(rdoc.judgeAt)}</b></div> : null}
            {rdoc.score !== undefined ? <div className="hx-info-row"><span>{t('Score')}</span><b>{rdoc.score}</b></div> : null}
            {rdoc.time !== undefined ? <div className="hx-info-row"><span>{t('Total Time')}</span><b>{Math.round(rdoc.time)}ms</b></div> : null}
            {rdoc.memory !== undefined ? <div className="hx-info-row"><span>{t('Peak Memory')}</span><b>{formatMemory(rdoc.memory)}</b></div> : null}
          </section>

          {revisionList.length ? (
            <section className="hx-card hx-record-block">
              <h3 className="hx-block-title">{t('History')}</h3>
              <div className="hx-record-history">
                <Link to="record_detail" params={{ rid: rdoc._id }} className={`hx-record-history-item${!rev ? ' is-active' : ''}`}>
                  {t('Latest Version')}
                </Link>
                {revisionList.map(([revision, judgedAt]) => (
                  <Link
                    key={revision}
                    to="record_detail"
                    params={{ rid: rdoc._id }}
                    query={{ rev: revision }}
                    className={`hx-record-history-item${rev === revision ? ' is-active' : ''}`}
                  >
                    {formatDateTime(judgedAt)}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          {hints?.canRejudge ? (
            <section className="hx-card hx-record-block">
              <h3 className="hx-block-title">{t('Actions')}</h3>
              <form method="post" className="hx-record-action-form">
                <button type="submit" name="operation" value="rejudge" className="hx-side-nav-link hx-side-nav-button">
                  <FlagIcon className="hx-icon-sm" />{t('Rejudge')}
                </button>
                <button type="submit" name="operation" value="cancel" className="hx-side-nav-link hx-side-nav-button hx-record-cancel">
                  <FlagIcon className="hx-icon-sm" />{t('Cancel Score')}
                </button>
              </form>
            </section>
          ) : null}

          <section className="hx-card hx-record-block hx-record-back">
            <Link to="record_main" className="hx-btn hx-btn--ghost hx-btn--block">
              <TrophyIcon className="hx-icon-sm" />{t('Back to records')}
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
