/**
 * Templates rendered by the ui-next React app.
 *
 * Any template that is not listed here is delegated to the legacy
 * `ui-default` renderer by the server, which makes it possible to migrate
 * the whole frontend page by page without breaking the remaining pages.
 *
 * When a new page is migrated:
 *   1. add its template name to this list;
 *   2. register the page component in `src/pages/index.ts`;
 *   3. add a `src/pages/<page>.tsx` implementation.
 */
export const MIGRATED_TEMPLATES = [
    'main.html',
    'problem_main.html',
    'problem_detail.html',
    'problem_submit.html',
    'problem_edit.html',
    'problem_files.html',
    'problem_solution.html',
    'record_main.html',
    'record_detail.html',
    'user_detail.html',
    'user_login.html',
    'user_register.html',
    'home_messages.html',
    'manage_user_priv.html',
    'contest_main.html',
    'contest_edit.html',
    'contest_detail.html',
    'contest_problemlist.html',
    'contest_scoreboard.html',
] as const;

export function isMigratedTemplate(name: string | undefined | null): boolean {
    if (!name) return false;
    const normalized = name.endsWith('.html') ? name : `${name}.html`;
    return (MIGRATED_TEMPLATES as readonly string[]).includes(normalized);
}
