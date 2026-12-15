import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
import { PlusIcon, SearchIcon } from '../components/icons';
import { Link } from '../components/link';
import { ProblemTagPicker } from '../components/problem-tag-picker';
import { RecordStatusBadge } from '../components/record-status';
import { Empty, Pagination } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useNavigate } from '../context/router';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type { Pdoc, ScratchDoc, UiHints } from '../types/hydro';
import {
  DIFFICULTY_LEVELS, difficultyColor, difficultyLabel,
} from '../utils/difficulty';

interface ProblemMainArgs {
  page: number;
  pcount: number;
  ppcount: number;
  pcountRelation: 'eq' | 'gte';
  pdocs: Pdoc[];
  psdict: Record<string, ScratchDoc>;
  qs: string;
  sort: string;
  uiHints?: UiHints;
}

interface QueryFilters {
  categories: string[];
  difficulties: number[];
  namespaces: string[];
  text: string;
}

function parseQuery(qs: string): QueryFilters {
  const filters: QueryFilters = { categories: [], difficulties: [], namespaces: [], text: '' };
  const words: string[] = [];
  for (const token of qs.split(/\s+/).filter(Boolean)) {
    if (token.startsWith('category:')) filters.categories.push(token.slice('category:'.length));
    else if (token.startsWith('difficulty:')) {
      for (const value of token.slice('difficulty:'.length).split(',')) {
        const level = Number(value);
        if (Number.isSafeInteger(level)) filters.difficulties.push(level);
      }
    } else if (token.startsWith('namespace:')) filters.namespaces.push(token.slice('namespace:'.length));
    else words.push(token);
  }
  filters.text = words.join(' ');
  return filters;
}

function buildQuery(filters: QueryFilters): string {
  const tokens: string[] = [];
  for (const category of filters.categories) tokens.push(`category:${category}`);
  if (filters.difficulties.length) {
    const levels = [...new Set(filters.difficulties)].sort((a, b) => a - b);
    tokens.push(`difficulty:${levels.join(',')}`);
  }
  for (const namespace of filters.namespaces) tokens.push(`namespace:${namespace}`);
  if (filters.text.trim()) tokens.push(filters.text.trim());
  return tokens.join(' ');
}

function tagKind(tag: string): 'title' | 'time' | 'algo' {
  if (/^\d{4}$/.test(tag)) return 'time';
  if (/RJ|入门|赛|官方|公开/.test(tag)) return 'title';
  return 'algo';
}

export default function ProblemMain() {
  const args = usePageData().args as unknown as ProblemMainArgs;
  const {
    page = 1, pcount = 0, ppcount = 1, pcountRelation = 'eq',
    pdocs = [], psdict = {}, qs = '', sort = 'default', uiHints,
  } = args;
  const hints = uiHints?.problem;
  const loggedIn = !!uiHints?.isLoggedIn;
  const buildUrl = useBuildUrl();
  const navigate = useNavigate();
  const filters = useMemo(() => parseQuery(qs), [qs]);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  useDocumentTitle(t('Problems'));

  const countText = pcountRelation === 'eq'
    ? t('{0} problems', pcount)
    : t('Over {0} problems', pcount);

  const queryFor = (next: Partial<QueryFilters>): Record<string, string | undefined> => {
    const q = buildQuery({ ...filters, ...next });
    return {
      q: q || undefined,
      sort: sort !== 'default' ? sort : undefined,
    };
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    const query = queryFor({ text: String(data.get('keyword') || '').trim() });
    const searchQuery: Record<string, string> = {};
    if (query.q) searchQuery.q = query.q;
    if (query.sort) searchQuery.sort = query.sort;
    navigate(buildUrl('problem_main', {}, searchQuery));
  };

  const banks = hints?.banks?.length ? hints.banks : ['RJOI', '主题库'];
  const activeBank = banks.find((bank) => filters.categories.includes(bank)) || '';
  const queryForBank = (bank: string) => {
    const rest = filters.categories.filter((category) => !banks.includes(category));
    return queryFor({ categories: bank ? [...rest, bank] : rest });
  };

  const tagCategories = hints?.categories || [];
  const selectedTags = filters.categories.filter((category) => !banks.includes(category));
  const applyDraftTags = (tagDraft: string[]) => {
    const bankTags = filters.categories.filter((category) => banks.includes(category));
    const query = queryFor({ categories: [...bankTags, ...tagDraft] });
    const searchQuery: Record<string, string> = {};
    if (query.q) searchQuery.q = query.q;
    if (query.sort) searchQuery.sort = query.sort;
    setTagModalOpen(false);
    navigate(buildUrl('problem_main', {}, searchQuery));
  };
  const selectedChips: { key: string, label: ReactNode, query: Record<string, string | undefined> }[] = [];
  for (const namespace of filters.namespaces) {
    selectedChips.push({
      key: `namespace:${namespace}`,
      label: `${t('Bank')}: ${namespace}`,
      query: queryFor({ namespaces: filters.namespaces.filter((item) => item !== namespace) }),
    });
  }
  for (const level of filters.difficulties) {
    selectedChips.push({
      key: `difficulty:${level}`,
      label: <span className="hx-difficulty-label">{t('Difficulty')}: {difficultyLabel(level)}</span>,
      query: queryFor({ difficulties: filters.difficulties.filter((item) => item !== level) }),
    });
  }
  for (const category of filters.categories) {
    selectedChips.push({
      key: `category:${category}`,
      label: `${banks.includes(category) ? t('Bank') : t('Category')}: ${category}`,
      query: queryFor({ categories: filters.categories.filter((item) => item !== category) }),
    });
  }
  if (filters.text) {
    selectedChips.push({
      key: 'text',
      label: `${t('Keyword')}: ${filters.text}`,
      query: queryFor({ text: '' }),
    });
  }

  return (
    <div className="hx-page hx-problem-page">
      <form className="hx-pfilter" onSubmit={submitSearch}>
        <div className="hx-pf-row">
          <Link
            to="problem_main"
            query={queryForBank('')}
            className={`hx-pf-chip${activeBank ? '' : ' is-active'}`}
          >
            {t('All')}
          </Link>
          {banks.map((bank) => (
            <Link
              key={bank}
              to="problem_main"
              query={queryForBank(bank)}
              className={`hx-pf-chip${activeBank === bank ? ' is-active' : ''}`}
            >
              {bank}
            </Link>
          ))}
        </div>

        <div className="hx-pf-row">
          <Link
            to="problem_main"
            query={queryFor({ difficulties: [] })}
            className={`hx-pf-chip${filters.difficulties.length ? '' : ' is-active'}`}
          >
            {t('All')}
          </Link>
          {DIFFICULTY_LEVELS.map((level) => (
            <Link
              key={level}
              to="problem_main"
              query={queryFor({ difficulties: [level] })}
              className={`hx-pf-chip hx-pf-chip--diff${filters.difficulties.includes(level) ? ' is-active' : ''}`}
              title={`${t('Difficulty')} ${difficultyLabel(level)}`}
            >
              <span style={{ color: difficultyColor(level) }}>{difficultyLabel(level)}</span>
            </Link>
          ))}
        </div>

        <div className="hx-pf-row">
          {tagCategories.length ? (
            <button type="button" className="hx-pf-tagbtn" onClick={() => setTagModalOpen(true)}>
              {selectedTags.length
                ? t('Filter conditions ({0})', selectedTags.length)
                : t('Filter conditions (algorithm / type)')}
            </button>
          ) : null}
          <label className="hx-pf-search">
            <input
              key={filters.text}
              name="keyword"
              defaultValue={filters.text}
              placeholder={t('Search problems...')}
            />
            <SearchIcon className="hx-search-icon" />
          </label>
          <label className="hx-pf-check" title={t('Statement search is provided by the site search service.')}>
            <input type="checkbox" disabled />
            {t('Search statement')}
          </label>
        </div>

        <div className="hx-pf-row hx-pf-row--selected">
          <div className="hx-pf-chips">
            {selectedChips.length ? selectedChips.map((chip) => (
              <span key={chip.key} className="hx-pf-selchip">
                {chip.label}
                <Link to="problem_main" query={chip.query} className="hx-pf-selchip-x" aria-label={t('Remove')}>×</Link>
              </span>
            )) : <span className="hx-pf-empty">{t('No filter selected.')}</span>}
          </div>
          <div className="hx-pf-actions">
            {hints?.canCreate ? (
              <Link to="problem_create" className="hx-pf-create">
                <PlusIcon className="hx-icon-sm" />{t('Create Problem')}
              </Link>
            ) : null}
            <Link to="problem_main" query={{ sort: sort !== 'default' ? sort : undefined }} className="hx-pf-clear">
              {t('Clear filters')}
            </Link>
            <button type="submit" className="hx-pf-submit">{t('Search')}</button>
          </div>
        </div>
      </form>

      {tagModalOpen && (
        <ProblemTagPicker
          categories={tagCategories}
          selected={selectedTags}
          onClose={() => setTagModalOpen(false)}
          onConfirm={applyDraftTags}
        />
      )}

      <section className="hx-plist">
        {pdocs.length ? (
          <div className="hx-ptable">
            <div className="hx-pt-head">
              <span className="hx-pt-head-st">{t('Status')}</span>
              <span>{t('Problem ID')}</span>
              <span>{t('Problem')}</span>
              <span className="hx-pt-head-tags">{t('Tags')}</span>
              <span className="hx-pt-head-diff">{t('Difficulty')}</span>
              <span className="hx-pt-head-rate">{t('Acceptance rate')}</span>
            </div>
            {pdocs.map((pdoc) => {
              const psdoc = psdict[pdoc.docId];
              const pid = String(pdoc.pid || pdoc.docId);
              const difficulty = pdoc.difficulty;
              const rate = pdoc.nSubmit ? Math.round(((pdoc.nAccept || 0) / pdoc.nSubmit) * 100) : 0;
              return (
                <div className="hx-pt-row" key={pdoc.docId}>
                  <span className="hx-pt-st">
                    {loggedIn && (psdoc?.rid || psdoc?.status !== undefined)
                      ? <RecordStatusBadge status={psdoc.status} />
                      : null}
                  </span>
                  <span className="hx-pt-pid">{pid}</span>
                  <span className="hx-pt-name">
                    <Link to="problem_detail" params={{ pid }} className={pdoc.hidden ? 'hx-pt-hidden-title' : undefined}>
                      {pdoc.hidden ? t('{0} (Hidden)', pdoc.title) : pdoc.title}
                    </Link>
                  </span>
                  <span className="hx-pt-tags">
                    {pdoc.tag?.slice(0, 4).map((tag) => (
                      <span key={tag} className={`hx-tagx hx-tagx--${tagKind(tag)}`}>{tag}</span>
                    ))}
                  </span>
                  <span className="hx-pt-diff" style={{ color: difficultyColor(difficulty) }}>
                    {difficultyLabel(difficulty)}
                  </span>
                  <span className="hx-pt-rate">
                    <span className="hx-pt-bar"><i style={{ width: `${rate}%` }} /></span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty>{t('Sorry, there are no problems in the problem set.')}</Empty>
        )}

        <div className="hx-plist-meta">
          <span>{countText}</span>
          {ppcount > 1 ? (
            <Pagination
              current={page}
              total={ppcount}
              to="problem_main"
              query={{ q: qs || undefined, sort: sort !== 'default' ? sort : undefined }}
            />
          ) : null}
        </div>
        <div className="hx-plist-foot">© {new Date().getFullYear()} RJOI</div>
      </section>
    </div>
  );
}
