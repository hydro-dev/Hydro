import { useState } from 'react';
import { SearchIcon, SettingsIcon } from '../components/icons';
import { Link } from '../components/link';
import { Empty, Pagination, Tag } from '../components/ui';
import { usePageData } from '../context/page-data';
import { useBuildUrl } from '../hooks/use-build-url';
import { useDocumentTitle } from '../hooks/use-document-title';
import { t } from '../i18n';
import type { UserDoc } from '../types/hydro';
import { formatDateTime } from '../utils/contest';

interface ManageUserPrivArgs {
  udocs: UserDoc[];
  defaultPriv: number;
  Priv: Record<string, number>;
  operatorId: number;
  canManageAdmins: boolean;
  canViewSecrets: boolean;
  canResetPassword: boolean;
  total: number;
  page: number;
  upcount: number;
  q: string;
  sort: string;
  order: string;
  status: string;
}

function UserList({
  udocs, defaultPriv, Priv, operatorId, canManageAdmins, canViewSecrets, canResetPassword,
  total, page, upcount, q, sort, order, status,
}: ManageUserPrivArgs) {
  const buildUrl = useBuildUrl();
  const action = buildUrl('manage_user_priv');
  const [selected, setSelected] = useState<number[]>([]);
  const [active, setActive] = useState<UserDoc>();
  const [priv, setPriv] = useState(0);
  const protectedUser = (u: UserDoc) => u._id <= 1 || u._id === operatorId;
  const eligible = udocs.filter((u) => !protectedUser(u) && u.priv !== -1);
  const chosen = eligible.filter((u) => selected.includes(u._id));

  const change = (users: UserDoc[], value: number, label: string, mode = '') => (
    <form
      method="post"
      action={action}
      onSubmit={(event) => {
        const names = users.map((u) => `${u.uname} (#${u._id})`).join(', ');
        // eslint-disable-next-line no-alert
        if (!window.confirm(t('Confirm {0} for {1}?', label, names))) event.preventDefault();
      }}>
      <input type="hidden" name="uid" value={users.map((u) => u._id).join(',')} />
      <input type="hidden" name="priv" value={value} />
      {mode && <input type="hidden" name="mode" value={mode} />}
      <button type="submit" className={`hx-btn hx-btn--sm ${!mode ? 'hx-btn--primary' : 'hx-btn--ghost'}`}>{label}</button>
    </form>
  );

  return (
    <div className="hx-page hx-user-manage-page">
      <section className="hx-card hx-user-manage-head">
        <div>
          <h1 className="hx-page-title"><SettingsIcon className="hx-page-title-icon" />{t('User Management')}</h1>
          <p className="hx-page-subtitle">{t('{0} users', total)} · {t('Default privilege')}: <code>{defaultPriv}</code></p>
        </div>
        <form method="get" action={action} className="hx-user-filters">
          <label className="hx-search hx-search--sm">
            <SearchIcon className="hx-search-icon" />
            <input
              name="q"
              type="search"
              defaultValue={q}
              maxLength={255}
              aria-label={t('Search')}
              placeholder={canViewSecrets ? t('UID, username or email') : t('Search UID or username...')} />
          </label>
          <select className="hx-select hx-select--sm" name="status" defaultValue={status} aria-label={t('Privilege')}>
            <option value="all">{t('All users')}</option>
            <option value="admin">{t('Super administrator')}</option>
            <option value="custom">{t('Custom privileges')}</option>
            <option value="banned">{t('Banned')}</option>
          </select>
          <select className="hx-select hx-select--sm" name="sort" defaultValue={sort} aria-label={t('Sort by')}>
            <option value="uid">UID</option>
            <option value="regat">{t('Registered at')}</option>
            <option value="loginat">{t('last login at')}</option>
          </select>
          <select className="hx-select hx-select--sm" name="order" defaultValue={order} aria-label={t('Order')}>
            <option value="asc">{t('Ascending')}</option>
            <option value="desc">{t('Descending')}</option>
          </select>
          <button className="hx-btn hx-btn--primary hx-btn--sm" type="submit">{t('Search')}</button>
          <a href={action} className="hx-btn hx-btn--ghost hx-btn--sm">{t('Reset')}</a>
        </form>
      </section>

      {active && (
        <section className="hx-card hx-user-priv-editor">
          <div className="hx-user-priv-editor-head">
            <h3 className="hx-block-title">{active.uname} · UID {active._id}</h3>
            <button type="button" className="hx-link-btn" onClick={() => setActive(undefined)}>{t('Close')}</button>
          </div>
          {active.priv !== -1 && (
            <div className="hx-user-priv-grid">
              {Object.entries(Priv).map(([name, value]) => (
                <label key={name} className="hx-checkbox hx-user-priv-item">
                  <input
                    type="checkbox"
                    checked={(priv & value) === value}
                    onChange={(event) => setPriv(event.target.checked ? priv | value : priv & ~value)} />
                  <span>{t(name)} <code>{value}</code></span>
                </label>
              ))}
            </div>
          )}
          <div className="hx-user-priv-actions">
            {active.priv === -1 ? change([active], defaultPriv, t('Revoke super admin and restore defaults'), 'revoke') : (
              <>
                {priv !== active.priv && priv !== 0 && change([active], priv, t('Save'))}
                {active.priv === 0 ? change([active], defaultPriv, t('Unban'), 'unban') : (
                  <>
                    {change([active], 0, t('Ban'), 'ban')}
                    {active.priv !== defaultPriv && change([active], defaultPriv, t('Restore default'))}
                  </>
                )}
                {canManageAdmins && (active.priv & Priv.PRIV_USER_PROFILE) !== 0 && (
                  <form
                    method="post"
                    action={buildUrl('user_grant_super_admin', { uid: active._id })}
                    onSubmit={(event) => {
                      // eslint-disable-next-line no-alert
                      if (!window.confirm(t('Grant {0} (UID {1}) full administrative access to all domains?', active.uname, active._id))) {
                        event.preventDefault();
                      }
                    }}>
                    <input type="hidden" name="confirmUid" value={active._id} />
                    <button type="submit" className="hx-btn hx-btn--ghost hx-btn--sm">{t('Grant super admin')}</button>
                  </form>
                )}
                {canViewSecrets && active.mail && active.priv !== 0 && (
                  <form
                    method="post"
                    action={buildUrl('user_lostpass')}
                    onSubmit={(event) => {
                    // eslint-disable-next-line no-alert
                      if (!window.confirm(t('Send a password reset email to {0}?', active.mail))) event.preventDefault();
                    }}>
                    <input type="hidden" name="mail" value={active.mail} />
                    <button type="submit" className="hx-btn hx-btn--ghost hx-btn--sm" disabled={!canResetPassword}>
                      {canResetPassword ? t('Send password reset email') : t('Mail service not configured')}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </section>
      )}

      <section className="hx-card hx-user-manage-list">
        {chosen.length > 0 && (
          <div className="hx-user-priv-actions hx-user-batch">
            <span>{t('{0} selected', chosen.length)}</span>
            {chosen.some((u) => u.priv !== 0) && change(chosen.filter((u) => u.priv !== 0), 0, t('Ban active users'), 'ban')}
            {chosen.some((u) => u.priv === 0) && change(chosen.filter((u) => u.priv === 0), defaultPriv, t('Unban banned users'), 'unban')}
            <button type="button" className="hx-link-btn" onClick={() => setSelected([])}>{t('Clear selection')}</button>
          </div>
        )}
        {!udocs.length ? <Empty>{t('No users found.')}</Empty> : (
          <div className="hx-table-scroll">
            <table className="hx-table">
              <thead>
                <tr>
                  <th><input
                    type="checkbox"
                    aria-label={t('Select current page')}
                    disabled={!eligible.length}
                    checked={!!eligible.length && chosen.length === eligible.length}
                    onChange={(event) => setSelected(event.target.checked ? eligible.map((u) => u._id) : [])} /></th>
                  <th>UID</th>
                  <th>{t('Username')}</th>
                  <th>{t('Privilege')}</th>
                  <th>{t('Registered at')}</th>
                  <th>{t('last login at')}</th>
                  {canViewSecrets && <th>{t('Login IP')}</th>}
                  <th>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {udocs.map((u) => (
                  <tr key={u._id}>
                    <td><input
                      type="checkbox"
                      aria-label={u.uname}
                      disabled={!eligible.includes(u)}
                      checked={selected.includes(u._id)}
                      onChange={(event) => setSelected(event.target.checked
                        ? [...selected, u._id] : selected.filter((id) => id !== u._id))} /></td>
                    <td>{u._id}</td>
                    <td>
                      <Link to="user_detail" params={{ uid: u._id }} className="hx-user-manage-name">{u.uname}</Link>
                      {u.displayName && u.displayName !== u.uname && <span> ({u.displayName})</span>}
                      {canViewSecrets && <div className="hx-muted">{u.mail}</div>}
                    </td>
                    <td>
                      {u.priv === 0 ? <Tag color="red">{t('Banned')}</Tag>
                        : u.priv === -1 ? <Tag color="orange">{t('Super administrator')}</Tag>
                          : u.priv === defaultPriv ? t('Default privilege') : <code>{u.priv}</code>}
                    </td>
                    <td>{formatDateTime(u.regat)}</td>
                    <td>{formatDateTime(u.loginat)}</td>
                    {canViewSecrets && <td>{u.loginip || '–'}</td>}
                    <td>
                      {!protectedUser(u) && (u.priv !== -1 || canManageAdmins) && (
                        <button
                          type="button"
                          className="hx-btn hx-btn--ghost hx-btn--xs"
                          onClick={() => {
                            setActive(u);
                            setPriv(u.priv);
                            requestAnimationFrame(() => document.querySelector('.hx-user-priv-editor')?.scrollIntoView({ block: 'center' }));
                          }}>{t('Edit')}</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination current={page} total={upcount} to="manage_user_priv" query={{ q: q || undefined, sort, order, status }} />
      </section>
    </div>
  );
}

export default function ManageUserPriv() {
  const args = usePageData().args as unknown as ManageUserPrivArgs;
  useDocumentTitle(t('User Management'));
  return <UserList key={JSON.stringify([args.q, args.sort, args.order, args.status, args.page])} {...args} />;
}
