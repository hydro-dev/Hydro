import { registerPage } from '../registry/page';

registerPage('homepage', () => import('./homepage'));
// `main.html` is the template used by the homepage handler.
registerPage('main', () => import('./homepage'));
registerPage('problem_main', () => import('./problem_main'));
registerPage('problem_detail', () => import('./problem_detail'));
registerPage('problem_submit', () => import('./problem_submit'));
registerPage('problem_files', () => import('./problem_files'));
registerPage('problem_edit', () => import('./problem_edit'));
registerPage('contest_edit', () => import('./contest_edit'));
registerPage('problem_solution', () => import('./problem_solution'));
registerPage('home_messages', () => import('./home_messages'));
registerPage('manage_user_priv', () => import('./manage_user_priv'));
registerPage('record_main', () => import('./record_main'));
registerPage('record_detail', () => import('./record_detail'));
registerPage('user_detail', () => import('./user_detail'));
registerPage('user_login', () => import('./user_login'));
registerPage('user_register', () => import('./user_register'));

// Contest pages (migrated from ui-default)
registerPage('contest_main', () => import('./contest_main'));
registerPage('contest_detail', () => import('./contest_detail'));
registerPage('contest_problemlist', () => import('./contest_problemlist'));
registerPage('contest_scoreboard', () => import('./contest_scoreboard'));

// Register additional pages here. Keep `shared/migrated.ts` in sync: any
// template not listed there is rendered by the legacy ui-default renderer.
