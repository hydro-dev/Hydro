import { useMemo } from 'react';
import { ContestInfoCard } from '../components/contest/contest-shell';
import {
  CheckIcon, FileIcon, FlagIcon, SendIcon, StarIcon, TrophyIcon,
} from '../components/icons';
import { Link } from '../components/link';
import { RecordStatusBadge } from '../components/record-status';
import { Tag } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type {
  Pdoc, ScratchDoc, Tdoc, Tsdoc, UiHints, UserDoc,
} from '../types/hydro';
import { alphabet, ruleText } from '../utils/contest';
import { difficultyColor, difficultyLabel } from '../utils/difficulty';
import { rootUserClass } from '../utils/user';

interface ProblemDetailArgs {
  pdoc: Pdoc;
  udoc?: UserDoc;
  psdoc?: ScratchDoc | null;
  owner_udoc?: UserDoc | null;
  tdoc?: Tdoc | null;
  tsdoc?: Tsdoc | null;
  mode: 'normal' | 'contest' | 'view' | 'correction' | 'none';
  statementHtml?: string;
  stmtLangs?: string[];
  preferredLang?: string;
  activeLang?: string;
  stmtFiles?: string[];
  solutionCount?: number;
  discussionCount?: number;
  uiHints?: UiHints;
}

const LANG_NAMES: Record<string, string> = {
  zh: '中文',
  en: 'English',
  ja: '日本語',
};

function langName(lang?: string): string {
  if (!lang) return '';
  return LANG_NAMES[lang] || LANG_NAMES[lang.split('_')[0]] || lang;
}

function formatTime(ms?: number): string {
  if (ms === undefined) return '-';
  return ms > 0 && ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`;
}

function formatMemory(mb?: number): string {
  return mb === undefined ? '-' : `${mb}MB`;
}

function problemTitle(pid: string, title?: string): string {
  const name = (title || '').trim();
  if (!name) return pid;
  return name.toUpperCase().includes(pid.toUpperCase()) ? name : `${pid} ${name}`;
}

export default function ProblemDetail() {
  const pageData = usePageData();
  const args = pageData.args as unknown as ProblemDetailArgs;
  const {
    pdoc, udoc, psdoc, tdoc, tsdoc, mode = 'normal', statementHtml,
    stmtLangs = [], activeLang = '', stmtFiles = [], owner_udoc, uiHints,
  } = args;
  const hints = uiHints?.problem;
  const buildUrl = useBuildUrl();
  const pid = String(pdoc.pid || pdoc.docId);
  const tid = tdoc?.docId;
  const config = pdoc.config;
  const isContest = !!tdoc;
  const modeAllowsSubmit = !isContest || mode === 'contest' || mode === 'correction';

  const query = useMemo(() => {
    try {
      return new URL(pageData.url, window.location.origin).searchParams;
    } catch {
      return new URLSearchParams();
    }
  }, [pageData.url]);
  const currentFile = query.get('file');

  useDocumentTitle(pdoc.title);

  const submitQuery: Record<string, string> = isContest && modeAllowsSubmit && tid ? { tid } : {};
  const detailQuery: Record<string, string> = isContest && tid ? { tid } : {};
  const info = (config && typeof config === 'object') ? config : {};
  const timeText = info.timeMin !== undefined
    ? (info.timeMin === info.timeMax ? formatTime(info.timeMin) : `${info.timeMin}~${info.timeMax}ms`)
    : '-';
  const memoryText = info.memoryMin !== undefined
    ? (info.memoryMin === info.memoryMax ? formatMemory(info.memoryMin) : `${info.memoryMin}~${info.memoryMax}MB`)
    : '-';
  const detailHref = buildUrl('problem_detail', { pid }, detailQuery);
  const showStar = !isContest && uiHints?.isLoggedIn;
  const status = psdoc?.status;
  const author = owner_udoc || udoc;
  const uiDomain = pageData.args.UiContext?.domain || {};
  const bankName = isContest
    ? t('Contest')
    : (hints?.banks?.find((bank) => pdoc.tag?.includes(bank)) || uiDomain.name || uiDomain.displayName || 'RJOI');
  const acceptance = pdoc.nSubmit
    ? `${Math.round(((pdoc.nAccept || 0) / pdoc.nSubmit) * 100)}%`
    : '-';

  return (
    <div className="hx-page hx-problem-detail-page">
      <section className="hx-card hx-problem-detail-head">
        <div className="hx-problem-head-top">
          <h1 className="hx-problem-title">
            <span className="hx-problem-title-text">{problemTitle(pid, pdoc.title)}</span>
            {isContest && tdoc ? (
              <Link
                to="contest_detail"
                params={{ tid }}
                className="hx-problem-contest-tag"
                title={tdoc.title}
              >
                {t('Contest')} #{String(tid).slice(-6)}
              </Link>
            ) : null}
            {showStar ? (
              <form method="post" action={detailHref} className="hx-problem-star-form">
                <input type="hidden" name="operation" value="star" />
                <input type="hidden" name="star" value={psdoc?.star ? 'false' : 'true'} />
                <button type="submit" className={`hx-star-btn${psdoc?.star ? ' is-active' : ''}`} title={psdoc?.star ? t('Unstar') : t('Star')}>
                  <StarIcon filled={!!psdoc?.star} />
                </button>
              </form>
            ) : null}
          </h1>
          <div className="hx-problem-head-actions">
            {hints?.canSubmit && modeAllowsSubmit ? (
              <Link to="problem_submit" params={{ pid }} query={submitQuery} className="hx-btn hx-btn--primary hx-btn--sm">
                <SendIcon className="hx-icon-sm" />{t('Submit Problem')}
              </Link>
            ) : null}
            {hints?.canViewSolution ? (
              <Link to="problem_solution" params={{ pid }} className="hx-btn hx-btn--ghost hx-btn--sm">
                <CheckIcon className="hx-icon-sm" />{t('View Solutions')}
              </Link>
            ) : null}
            <Link
              to="record_main"
              query={{ pid, ...(tid ? { tid } : {}) }}
              className="hx-btn hx-btn--ghost hx-btn--sm"
            >
              <FlagIcon className="hx-icon-sm" />{t('Submission Records')}
            </Link>
          </div>
        </div>
        {isContest && tdoc?.pids?.length ? (
          <div className="hx-contest-problem-nav-row">
            <div className="hx-contest-problem-nav">
              <Link to="contest_problemlist" params={{ tid }} className="hx-contest-problem-nav-home">
                <TrophyIcon className="hx-icon-sm" />{t('Problem List')}
              </Link>
              {tdoc.pids.map((problemId, index) => {
                const problemStatus = tsdoc?.detail?.[problemId]?.status;
                const cls = problemStatus === 1 ? 'pass' : problemStatus ? 'fail' : '';
                return (
                  <Link
                    key={problemId}
                    to="problem_detail"
                    params={{ pid: problemId }}
                    query={{ tid }}
                    className={`hx-contest-problem-nav-item${cls ? ` is-${cls}` : ''}${problemId === pdoc.docId ? ' is-active' : ''}`}
                  >
                    {alphabet(index)}
                  </Link>
                );
              })}
              <Tag color="purple">{ruleText(tdoc.rule)}</Tag>
            </div>
          </div>
        ) : null}
      </section>

      <div className="hx-problem-detail-layout">
        <section className="hx-card hx-problem-statement">
          {stmtLangs.length > 1 ? (
            <div className="hx-statement-tabs">
              {stmtLangs.map((lang) => (
                <Link
                  key={lang}
                  to="problem_detail"
                  params={{ pid }}
                  query={{ ...detailQuery, lang }}
                  className={`hx-statement-tab${lang === activeLang ? ' is-active' : ''}`}
                >
                  {langName(lang)}
                </Link>
              ))}
            </div>
          ) : null}
          {stmtFiles.length > 1 ? (
            <div className="hx-statement-tabs hx-statement-tabs--files">
              {stmtFiles.map((file) => (
                <Link
                  key={file}
                  to="problem_detail"
                  params={{ pid }}
                  query={{ ...detailQuery, lang: activeLang, file }}
                  className={`hx-statement-tab${(currentFile || stmtFiles[0]) === file ? ' is-active' : ''}`}
                >
                  {file}
                </Link>
              ))}
            </div>
          ) : null}

          {isContest && (mode === 'view' || mode === 'correction') ? (
            <blockquote className="hx-blockquote hx-blockquote--note">
              <p>{mode === 'view'
                ? t('You cannot submit for this problem because the contest is ended.')
                : t('The contest is ended. New submissions will be treated as correction submissions.')}</p>
            </blockquote>
          ) : null}

          {typeof config === 'string' ? (
            <blockquote className="hx-blockquote hx-blockquote--warn"><p>{config}</p></blockquote>
          ) : null}
          {config?.langs && !config.langs.length ? (
            <blockquote className="hx-blockquote hx-blockquote--warn">
              <p>{t('No submission language available for this problem.')}</p>
            </blockquote>
          ) : null}
          {!pdoc.data?.length && !pdoc.reference ? (
            <blockquote className="hx-blockquote hx-blockquote--warn">
              <p>{t('No testdata at current.')}</p>
            </blockquote>
          ) : null}

          {statementHtml ? (
            <div className="hx-markdown" dangerouslySetInnerHTML={{ __html: statementHtml }} />
          ) : (
            <div className="hx-empty">
              <p>{t('The statement is not available in the new UI yet.')}</p>
              <a className="hx-btn hx-btn--ghost hx-btn--sm" href="?ui=legacy">{t('Open classic UI')}</a>
            </div>
          )}
        </section>

        <aside className="hx-problem-detail-side">
          <section className="hx-card hx-problem-side-card">
            <h3 className="hx-block-title">{t('Actions')}</h3>
            <div className="hx-problem-actions">
              {isContest && mode !== 'contest' ? (
                <Link to="problem_detail" params={{ pid }} className="hx-btn hx-btn--ghost hx-btn--block">
                  <FlagIcon className="hx-icon-sm" />{t('Open in Problem Set')}
                </Link>
              ) : null}
              {hints?.canViewSolution ? (
                <Link to="problem_solution" params={{ pid }} className="hx-side-nav-link">
                  <CheckIcon className="hx-icon-sm" />{t('Solutions')}{args.solutionCount !== undefined ? ` (${args.solutionCount})` : ''}
                </Link>
              ) : null}
              <Link to="problem_files" params={{ pid }} className="hx-side-nav-link">
                <FileIcon className="hx-icon-sm" />{t('Files')}
              </Link>
              <Link to="problem_statistics" params={{ pid }} className="hx-side-nav-link">
                <TrophyIcon className="hx-icon-sm" />{t('Statistics')}
              </Link>
              {hints?.canEdit && !isContest && !pdoc.reference ? (
                <Link to="problem_config" params={{ pid }} className="hx-side-nav-link">
                  <TrophyIcon className="hx-icon-sm" />{t('Judge Config')}
                </Link>
              ) : null}
              {hints?.canRejudge && !isContest ? (
                <form method="post" action={detailHref}>
                  <input type="hidden" name="operation" value="rejudge" />
                  <button type="submit" className="hx-side-nav-link hx-side-nav-button">
                    <FlagIcon className="hx-icon-sm" />{t('Rejudge all submissions')}
                  </button>
                </form>
              ) : null}
            </div>
          </section>

          <section className="hx-card hx-problem-side-card hx-problem-info-card">
            <div className="hx-problem-info-head">
              <h3 className="hx-block-title">{t('Problem Info')}</h3>
              {hints?.canEdit ? (
                <Link to="problem_edit" params={{ pid }} className="hx-problem-info-edit">{t('Edit')}</Link>
              ) : null}
            </div>
            <table className="hx-problem-info-table">
              <tbody>
                <tr>
                  <th>{t('Problem ID')}</th>
                  <td className="hx-problem-td-pid">{pid}</td>
                </tr>
                <tr>
                  <th>{t('Author')}</th>
                  <td className="hx-problem-td-user">
                    {author ? (
                      <Link to="user_detail" params={{ uid: author._id }} className={rootUserClass(author)}>
                        {author.displayName || author.uname}
                      </Link>
                    ) : '-'}
                  </td>
                </tr>
                <tr><th>{t('Time Limit')}</th><td>{timeText}</td></tr>
                <tr><th>{t('Memory Limit')}</th><td>{memoryText}</td></tr>
                <tr>
                  <th>{t('Difficulty')}</th>
                  <td
                    className="hx-problem-td-diff"
                    style={{ color: difficultyColor(pdoc.difficulty) }}
                  >
                    {difficultyLabel(pdoc.difficulty)}
                  </td>
                </tr>
                <tr><th>{t('Bank')}</th><td>{bankName}</td></tr>
                <tr>
                  <th>{t('Tags')}</th>
                  <td className="hx-problem-td-tags">
                    {pdoc.tag?.length
                      ? pdoc.tag.map((tag) => <Tag key={tag} color="teal">{tag}</Tag>)
                      : '-'}
                  </td>
                </tr>
                {!isContest ? (
                  <>
                    <tr><th>{t('Solved By')}</th><td>{pdoc.nAccept ?? 0}</td></tr>
                    <tr><th>{t('Total Submissions')}</th><td>{pdoc.nSubmit ?? 0}</td></tr>
                    <tr><th>{t('Acceptance rate')}</th><td>{acceptance}</td></tr>
                  </>
                ) : null}
                {status !== undefined ? (
                  <tr>
                    <th>{t('Status')}</th>
                    <td><RecordStatusBadge status={status} score={psdoc?.score} showScore /></td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </section>

          {isContest && tdoc ? <ContestInfoCard tdoc={tdoc} tsdoc={tsdoc} /> : null}
        </aside>
      </div>
    </div>
  );
}
