import {
  DiscussionIcon, EditIcon, FlagIcon, TrophyIcon, UserIcon,
} from '../components/icons';
import { Link } from '../components/link';
import { Markdown } from '../components/markdown';
import { Avatar, Empty, Tag } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type {
  Pdoc, Tdoc, UiHints, UserDoc,
} from '../types/hydro';
import { formatDateTime, ruleText } from '../utils/contest';
import { rootUserClass } from '../utils/user';

interface UserDetailArgs {
  isSelfProfile?: boolean;
  canGrantSuperAdmin?: boolean;
  isSuperAdmin?: boolean;
  udoc: UserDoc;
  sdoc?: { updateAt?: string } | null;
  pdocs?: Pdoc[];
  tags?: [string, number][];
  tdocs?: Tdoc[];
  psdocs?: any[];
  pdict?: Record<string, Pdoc>;
  uiHints?: UiHints;
}

function onlineText(sdoc?: { updateAt?: string } | null): string {
  if (!sdoc?.updateAt) return t('currently offline');
  const diff = Date.now() - new Date(sdoc.updateAt).getTime();
  return diff < 5 * 60 * 1000 ? t('just now') : formatDateTime(sdoc.updateAt);
}

export default function UserDetail() {
  const args = usePageData().args as unknown as UserDetailArgs;
  const {
    udoc, sdoc, pdocs = [], tags = [], tdocs = [], psdocs = [], pdict = {}, uiHints,
  } = args;
  const buildUrl = useBuildUrl();
  const isSelf = !!args.isSelfProfile;
  const avatarUrl = uiHints?.user?.avatarUrl || udoc.avatarUrl;
  const displayName = udoc.displayName && udoc.displayName !== udoc.uname
    ? `${udoc.uname} (${udoc.displayName})`
    : udoc.uname;

  useDocumentTitle(udoc.uname);

  return (
    <div className="hx-page hx-user-page">
      <section className="hx-card hx-user-hero">
        <div className="hx-user-hero-bg" aria-hidden="true" />
        <div className="hx-user-hero-content">
          <div className="hx-user-avatar-wrap">
            <Avatar user={{ ...udoc, avatarUrl }} size={96} />
          </div>
          <div className="hx-user-hero-main">
            <h1><span className={rootUserClass(udoc).trim() || undefined}>{displayName}</span></h1>
            <p className="hx-user-hero-meta">
              <span>{t('UID')}: {udoc._id}</span>
              <span>{t('Registered at')} {formatDateTime(udoc.regat)}</span>
              <span>{t('last login at')} {formatDateTime(udoc.loginat)}</span>
              <span>{t('last active at')} {onlineText(sdoc)}</span>
            </p>
            <p className="hx-user-hero-score">
              {t('Solved {0} problems, RP: {1} (No. {2})', udoc.nAccept || 0, Math.round(Number(udoc.rp) || 0), udoc.rank || '?')}
            </p>
            <div className="hx-user-hero-actions">
              {args.isSuperAdmin ? <Tag color="orange">{t('Super administrator')}</Tag> : null}
              {args.canGrantSuperAdmin ? (
                <form
                  method="post"
                  action={buildUrl('user_grant_super_admin', { uid: udoc._id })}
                  onSubmit={(event) => {
                    // eslint-disable-next-line no-alert
                    if (!window.confirm(t('Grant {0} (UID {1}) full administrative access to all domains?', udoc.uname, udoc._id))) {
                      event.preventDefault();
                    }
                  }}
                >
                  <input type="hidden" name="confirmUid" value={udoc._id} />
                  <button type="submit" className="hx-btn hx-btn--ghost hx-btn--sm">{t('Grant super admin')}</button>
                </form>
              ) : null}
              {isSelf ? (
                <Link to="home_settings" params={{ category: 'account' }} className="hx-btn hx-btn--primary hx-btn--sm">
                  <EditIcon className="hx-icon-sm" />{t('Edit Profile')}
                </Link>
              ) : null}
              <Link to="record_main" query={{ uidOrName: udoc._id }} className="hx-btn hx-btn--ghost hx-btn--sm">
                <FlagIcon className="hx-icon-sm" />{t('Submissions')}
              </Link>
              <Link to="home_messages" query={{ target: udoc._id }} className="hx-btn hx-btn--ghost hx-btn--sm">
                <DiscussionIcon className="hx-icon-sm" />{t('Send Message')}
              </Link>
            </div>
          </div>
          <div className="hx-user-hero-stats">
            <div><b>{udoc.nSubmit || 0}</b><span>{t('Submitted')}</span></div>
            <div><b>{udoc.nAccept || 0}</b><span>{t('Accepted')}</span></div>
            <div><b>{udoc.nLiked || 0}</b><span>{t('Solutions Liked')}</span></div>
          </div>
        </div>
      </section>

      <div className="hx-user-layout">
        <div className="hx-user-main">
          <section className="hx-card hx-user-section">
            <h3 className="hx-block-title">{t('Bio')}</h3>
            {udoc.bio ? (
              <Markdown className="hx-user-bio">{udoc.bio}</Markdown>
            ) : (
              <Empty>{t("This person is lazy and didn't write anything.")}</Empty>
            )}
          </section>

          <section className="hx-card hx-user-section">
            <div className="hx-section-head">
              <h2 className="hx-section-title">{t('Accepted Problems')} <span className="hx-user-count">{pdocs.length}</span></h2>
            </div>
            {!pdocs.length ? <Empty>{t('No data')}</Empty> : (
              <div className="hx-user-problem-grid">
                {pdocs.map((pdoc) => (
                  <Link
                    key={pdoc.docId}
                    to="problem_detail"
                    params={{ pid: pdoc.pid || pdoc.docId }}
                    className="hx-user-problem"
                  >
                    <span className="hx-user-problem-id">#{pdoc.pid || pdoc.docId}</span>
                    {pdoc.title}
                  </Link>
                ))}
              </div>
            )}
          </section>

          {tdocs.length ? (
            <section className="hx-card hx-user-section">
              <div className="hx-section-head">
                <h2 className="hx-section-title">{t('Contests')} <span className="hx-user-count">{tdocs.length}</span></h2>
              </div>
              <ul className="hx-user-contest-list">
                {tdocs.map((tdoc) => (
                  <li key={tdoc.docId}>
                    <Link to="contest_detail" params={{ tid: tdoc.docId }}>{tdoc.title}</Link>
                    <Tag color="gray">{ruleText(tdoc.rule)}</Tag>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {psdocs.length ? (
            <section className="hx-card hx-user-section">
              <div className="hx-section-head">
                <h2 className="hx-section-title">{t('Solutions')} <span className="hx-user-count">{psdocs.length}</span></h2>
              </div>
              <ul className="hx-user-contest-list">
                {psdocs.map((psdoc) => {
                  const pdoc = pdict[psdoc.parentId];
                  return (
                    <li key={psdoc._id}>
                      {pdoc ? (
                        <Link
                          to="problem_solution_detail"
                          params={{ pid: pdoc.pid || pdoc.docId, sid: psdoc._id }}
                        >
                          {psdoc.title || pdoc.title}
                        </Link>
                      ) : <span>{psdoc.title || t('Solution')}</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <aside className="hx-user-side">
          <section className="hx-card hx-user-section">
            <h3 className="hx-block-title">{t('Information')}</h3>
            <div className="hx-info-row"><span>{t('UID')}</span><b>{udoc._id}</b></div>
            <div className="hx-info-row"><span>{t('RP')}</span><b>{Math.round(Number(udoc.rp) || 0)}</b></div>
            <div className="hx-info-row"><span>{t('Rank')}</span><b>{udoc.rank || '?'}</b></div>
            <div className="hx-info-row"><span>{t('Registered at')}</span><b>{formatDateTime(udoc.regat)}</b></div>
            <div className="hx-info-row"><span>{t('last login at')}</span><b>{formatDateTime(udoc.loginat)}</b></div>
          </section>

          {tags.length ? (
            <section className="hx-card hx-user-section">
              <h3 className="hx-block-title">{t('Problem Tags')}</h3>
              <div className="hx-user-tags">
                {tags.map(([tag, count]) => (
                  <Link key={tag} to="problem_main" query={{ q: `category:${tag}` }} className="hx-user-tag">
                    {tag}<b>{count}</b>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          <section className="hx-card hx-user-section hx-user-side-links">
            <Link to="record_main" query={{ uidOrName: udoc._id }} className="hx-side-nav-link">
              <FlagIcon className="hx-icon-sm" />{t('Submissions')}
            </Link>
            <Link to="user_detail" params={{ uid: udoc._id }} className="hx-side-nav-link">
              <UserIcon className="hx-icon-sm" />{t('Profile')}
            </Link>
            <Link to="contest_main" className="hx-side-nav-link">
              <TrophyIcon className="hx-icon-sm" />{t('Contests')}
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
