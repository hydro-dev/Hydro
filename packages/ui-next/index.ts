import fs from 'fs';
import path from 'path';
import esbuild from 'esbuild';
import c2k from 'koa2-connect/ts';
import { createServer, type Plugin } from 'vite';
import { HandlerCommon, serializer } from '@hydrooj/framework';
import { renderStatement } from '@hydrooj/ui-default/backendlib/contentRenderer';
import markdown from '@hydrooj/ui-default/backendlib/markdown.js';
import { ensureTag, xss } from '@hydrooj/ui-default/backendlib/markdown-it-xss';
import {
    avatar,
    ContestModel, Context, Handler, Logger,
    NotFoundError, param, PERM, PRIV, SettingModel, sha1, size, Types, yaml,
} from 'hydrooj';
import { isMigratedTemplate } from './shared/migrated';

const logger = new Logger('ui-next');

/**
 * Decide whether a template is rendered by ui-next.
 *
 * `HYDRO_UI_NEXT_TEMPLATES` can override the built-in migration manifest,
 * which is handy for a staged rollout:
 *   HYDRO_UI_NEXT_TEMPLATES=contest_main   # only the contest list
 *   HYDRO_UI_NEXT_TEMPLATES=none           # force the legacy UI
 */
function shouldUseNext(name: string): boolean {
    const override = process.env.HYDRO_UI_NEXT_TEMPLATES;
    const normalized = name.endsWith('.html') ? name.slice(0, -5) : name;
    if (override !== undefined) {
        if (!override || override === 'none') return false;
        return override.split(',').map((item) => item.trim()).filter(Boolean).includes(normalized);
    }
    return isMigratedTemplate(name);
}

const PENDING_HTML = `<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>RJOI</title>
    <meta http-equiv="refresh" content="3">
</head>
<body>
    <p>RJOI UI is building, please wait and refresh...</p>
</body>
</html>`;

const INJECT_MARKER = '<!-- __HYDRO_INJECTION__DO_NOT_REMOVE_THIS__ -->';
const buildInject = (data: string) => `<script id="__HYDRO_INJECTION__" type="application/json">${data}</script>`;

function getAddonEntries(): Record<string, string> {
    const entries: Record<string, string> = {};
    for (const [name, addon] of Object.entries(global.addons)) {
        const uiEntry = ['ui/index.ts', 'ui/index.tsx', 'ui/index.js', 'ui/index.jsx']
            .map((f) => path.resolve(addon as string, f))
            .find((f) => fs.existsSync(f));
        if (uiEntry) {
            logger.info('UI entry for addon %s: %s', name, uiEntry);
            entries[name] = uiEntry;
        }
    }
    return entries;
}

function hydroPlugins(): Plugin {
    const virtualModuleId = 'virtual:hydro-plugins';
    const resolvedVirtualModuleId = `\0${virtualModuleId}`;

    return {
        name: 'hydro-plugins',
        resolveId(id) {
            if (id === virtualModuleId) {
                return resolvedVirtualModuleId;
            }
            return undefined;
        },
        load(id) {
            if (id === resolvedVirtualModuleId) {
                const entries = getAddonEntries();
                if (!Object.keys(entries).length) return 'export default [];';
                const imports = Object.entries(entries).map(([_, e], i) => `import * as plugin${i} from '${e}';`).join('\n');
                const exports = `export default [${Object.entries(entries).map(([addon, _], i) => {
                    return `{ name: '${addon}', ...plugin${i} }`;
                }).join(', ')}];`;
                return `${imports}\n${exports}`;
            }
            return undefined;
        },
    };
}

const federationPlugin: esbuild.Plugin = {
    name: 'federation',
    setup(b) {
        const mappings: Record<string, string> = {
            react: 'React',
            'react-dom/client': 'ReactDOM',
            'react/jsx-runtime': 'jsxRuntime',
        };

        b.onResolve({ filter: /^@hydrooj\/ui-next/ }, () => ({
            path: 'ui-next',
            namespace: 'hydro-federation',
        }));
        for (const mod of Object.keys(mappings)) {
            b.onResolve({ filter: new RegExp(`^${mod.replaceAll('\\', '\\\\').replaceAll('/', '\\/')}$`) }, () => ({
                path: mod,
                namespace: 'hydro-federation',
            }));
        }
        b.onLoad({ filter: /.*/, namespace: 'hydro-federation' }, (args) => {
            if (args.path === 'ui-next') {
                return { contents: 'module.exports = window.__hydroExports;', loader: 'js' };
            }
            const key = mappings[args.path];
            return { contents: `module.exports = window.__hydroExports['${key}'];`, loader: 'js' };
        });
    },
};

const vfs: Record<string, string> = {};
const hashes: Record<string, string> = {};

const applyCss = (css: string) => `
(() => {
  const style = document.createElement('style');
  style.textContent = ${JSON.stringify(css)};
  document.head.appendChild(style);
})();
`;

function addFile(name: string, content: string) {
    vfs[name] = content;
    hashes[name] = sha1(content).substring(0, 8);
}

async function buildI18n() {
    const localeList: Record<string, { name: string, flag: string }> = {};
    for (const lang in global.Hydro.locales) {
        if (!/^[a-zA-Z_]+$/.test(lang)) continue;
        if (!global.Hydro.locales[lang].__interface) continue;
        addFile(`lang-${lang}.js`, `window.HydroLocale=${JSON.stringify(global.Hydro.locales[lang][Symbol.for('iterate')])};`);
        const id = global.Hydro.locales[lang].__id;
        if (id) localeList[id] = { name: global.Hydro.locales[lang].__langname, flag: global.Hydro.locales[lang].__flag };
    }
    addFile('locale-list.js', `window.HydroLocaleList=${JSON.stringify(localeList)};`);
}

async function buildCodeLangs() {
    addFile('code-langs.js', `window.HydroCodeLangs=${JSON.stringify(SettingModel.langs)};`);
}

async function buildVersions() {
    const versions: Record<string, string> = { ...global.Hydro.version };
    try {
        const { simpleGit } = require('simple-git') as typeof import('simple-git');
        const fetchAddonVersion = async (name: string, addonPath: string) => {
            try {
                const git = simpleGit(addonPath);
                const [log, status] = await Promise.all([git.log(), git.status()]);
                if (log.all.length > 0) {
                    let hash = log.all[0].hash.substring(0, 7);
                    if (!status.isClean()) hash += '-dirty';
                    versions[name] = versions[name] ? `${versions[name]}-${hash}` : hash;
                }
            } catch (e) {
                logger.debug('Could not get git hash for addon %s: %o', name, e);
            }
        };
        await Promise.all(
            Object.entries(global.addons)
                .filter(([name]) => name !== 'hydrooj') // already handled in loader.ts
                .map(([name, addonPath]) => fetchAddonVersion(name, addonPath as string)),
        );
    } catch (e) {
        logger.debug('simple-git not available: %o', e);
    }
    addFile('versions.js', `window.HydroVersions=${JSON.stringify(versions)};`);
}

class UiNextConstantHandler extends Handler {
    noCheckPermView = true;

    @param('name', Types.Filename)
    async all(domainId: string, name: string) {
        if (!(name in vfs)) throw new NotFoundError(name);
        this.response.type = 'application/javascript';
        this.response.body = vfs[name];
        this.response.addHeader('ETag', hashes[name]);
        this.response.addHeader('Cache-Control', 'public, max-age=86400');
    }
}

export async function buildPlugins() {
    const start = Date.now();
    let totalSize = 0;
    const entries = getAddonEntries();

    const newPluginFiles = new Set<string>();
    const emit = (name: string, content: string) => {
        addFile(name, content);
        newPluginFiles.add(name);
    };
    const purge = () => {
        for (const key of Object.keys(vfs)) {
            if (!newPluginFiles.has(key)) {
                delete vfs[key];
                delete hashes[key];
            }
        }
    };

    if (!Object.keys(entries).length) {
        emit('plugins.js', 'window.__hydroPlugins = [];');
        purge();
        logger.info('No plugins to build');
        return;
    }

    try {
        const result = await esbuild.build({
            stdin: {
                contents: [
                    ...Object.entries(entries).map(([_, e], i) => `import * as plugin${i} from '${e}';`),
                    `window.__hydroPlugins = [${Object.entries(entries).map(([n], i) => `{ name: '${n}', ...plugin${i} }`).join(', ')}];`,
                ].join('\n'),
                sourcefile: 'plugins.ts',
                resolveDir: process.cwd(),
                loader: 'ts',
            },
            bundle: true,
            format: 'esm',
            splitting: true,
            outdir: 'plugins-dist',
            entryNames: 'plugins',
            chunkNames: 'chunk-[hash]',
            assetNames: 'asset-[hash]',
            metafile: true,
            write: false,
            target: ['chrome90'],
            plugins: [federationPlugin],
            minify: true,
            jsx: 'automatic',
            jsxImportSource: 'react',
        });
        if (result.errors.length) logger.error('Plugin build errors: %o', result.errors);

        const cssText = new Map<string, string>();
        for (const f of result.outputFiles) {
            if (f.path.endsWith('.css')) cssText.set(f.path, f.text);
        }

        const cssForJs = new Map<string, string>();
        const claimed = new Set<string>();
        for (const [rel, meta] of Object.entries(result.metafile.outputs)) {
            if (!meta.cssBundle) continue;
            const css = path.resolve(meta.cssBundle);
            cssForJs.set(path.resolve(rel), css);
            claimed.add(css);
        }

        let unclaimedCss = '';
        for (const [abs, text] of cssText) {
            if (!claimed.has(abs)) unclaimedCss += text;
        }

        for (const f of result.outputFiles) {
            if (f.path.endsWith('.css')) continue;

            const name = path.basename(f.path);
            let content = f.text;

            const css = cssText.get(cssForJs.get(f.path) ?? '');
            if (css) content = applyCss(css) + content;
            if (name === 'plugins.js' && unclaimedCss) content = applyCss(unclaimedCss) + content;

            totalSize += content.length;
            emit(name, content);
        }

        purge();
        logger.success('Plugins built in %dms (%d entries, %s)', Date.now() - start, Object.keys(entries).length, size(totalSize));
    } catch (e) {
        logger.error('Plugin build failed: %o', e);
    }
}

const HASH_FALLBACK = '00000000';

const getViewLang = (handler: HandlerCommon) => handler.user?.viewLang || handler.session?.viewLang || 'zh';

/**
 * Permission / status information that the React pages need but that cannot
 * be derived from the serialized template data alone.
 *
 * This is intentionally kept as plain data (booleans + ids) so it is safe to
 * expose to the browser. Never put secrets (for example `tdoc._code`) here.
 */
function normalizeProblemCategories(parsed: any): [string, string[]][] {
    if (Array.isArray(parsed)) {
        const result: [string, string[]][] = [];
        for (const item of parsed) {
            if (!Array.isArray(item) || !item.length) continue;
            const [name, children] = item;
            result.push([String(name), Array.isArray(children) ? children.map(String) : []]);
        }
        return result;
    }
    if (parsed && typeof parsed === 'object') {
        return Object.entries(parsed).map(([name, children]): [string, string[]] => [
            name,
            Array.isArray(children) ? children.map(String) : [],
        ]);
    }
    return [];
}

const PROBLEM_BANK_GROUP = '题库';
const DEFAULT_PROBLEM_BANKS = ['RJOI', '主题库'];

function buildUiHints(handler: any, template: string, body: Record<string, any>) {
    const hints: Record<string, any> = {};
    const isLoggedIn = handler.user?.hasPriv(PRIV.PRIV_USER_PROFILE) ?? false;
    hints.isLoggedIn = isLoggedIn;
    hints.canManageUsers = handler.user?.hasPriv(PRIV.PRIV_EDIT_SYSTEM) ?? false;
    const isContest = template.startsWith('contest_');
    if (template === 'contest_main.html') {
        hints.canCreateContest = handler.user?.hasPerm(PERM.PERM_CREATE_CONTEST) ?? false;
    }
    if (template === 'contest_edit.html') {
        const tdoc = body?.tdoc || handler.tdoc;
        hints.contestEdit = {
            isCreate: !tdoc,
            canAutoHide: handler.user.hasPerm(PERM.PERM_EDIT_PROBLEM),
            canDelete: !!tdoc && (handler.user.own(tdoc) || handler.user.hasPerm(PERM.PERM_EDIT_CONTEST)),
            invitationCode: tdoc?._code || '',
            files: (body?.files || tdoc?.files || []).map((file: any) => ({
                name: file.name,
                size: file.size,
                url: tdoc ? handler.url('contest_file_download', {
                    tid: tdoc.docId, filename: file.name, type: 'public',
                }) : '',
            })),
        };
    }
    if (template === 'user_detail.html') {
        const udoc = body?.udoc || handler.udoc;
        hints.user = {
            avatarUrl: udoc?.avatar ? avatar(udoc.avatar, 160) : undefined,
            canViewPrivateInfo: handler.user.hasPerm(PERM.PERM_VIEW_USER_PRIVATE_INFO),
        };
    }
    if (template === 'problem_solution.html') {
        hints.solution = {
            canCreate: handler.user.hasPerm(PERM.PERM_CREATE_PROBLEM_SOLUTION),
            canVote: handler.user.hasPerm(PERM.PERM_VOTE_PROBLEM_SOLUTION),
            canReply: handler.user.hasPerm(PERM.PERM_REPLY_PROBLEM_SOLUTION),
            canEdit: handler.user.hasPerm(PERM.PERM_EDIT_PROBLEM_SOLUTION),
            canEditSelf: handler.user.hasPerm(PERM.PERM_EDIT_PROBLEM_SOLUTION_SELF),
            canDeleteSelf: handler.user.hasPerm(PERM.PERM_DELETE_PROBLEM_SOLUTION_SELF),
            canDelete: handler.user.hasPerm(PERM.PERM_DELETE_PROBLEM_SOLUTION),
        };
    }
    if (template === 'record_main.html') {
        hints.record = {
            canViewJudgeStatistics: handler.user.hasPriv(PRIV.PRIV_VIEW_JUDGE_STATISTICS),
        };
    }
    if (template === 'record_detail.html') {
        const rdoc = body?.rdoc || handler.rdoc;
        const pdoc = body?.pdoc;
        hints.record = {
            canViewJudgeStatistics: handler.user.hasPriv(PRIV.PRIV_VIEW_JUDGE_STATISTICS),
            canRejudge: handler.user.hasPerm(PERM.PERM_REJUDGE) && !rdoc?.files?.hack,
            canHack: handler.user.hasPerm(PERM.PERM_SUBMIT_PROBLEM)
                && !!pdoc?.config?.hackable && rdoc?.status === 1 && rdoc?.uid !== handler.user._id,
            isOwn: rdoc?.uid === handler.user._id,
        };
    }
    if (template === 'problem_main.html' || template === 'problem_detail.html'
        || template === 'problem_submit.html' || template === 'problem_edit.html') {
        const pdoc = body?.pdoc || handler.pdoc;
        let categories: [string, string[]][] = [];
        try {
            categories = normalizeProblemCategories(yaml.load(handler.ctx?.setting?.get?.('problem.categories') || ''));
        } catch (e) {
            logger.debug('Failed to parse problem.categories: %o', e);
        }
        const bankGroup = categories.find(([name]) => name === PROBLEM_BANK_GROUP);
        const banks = bankGroup?.[1]?.length ? bankGroup[1] : DEFAULT_PROBLEM_BANKS;
        hints.problem = {
            canCreate: handler.user.hasPerm(PERM.PERM_CREATE_PROBLEM),
            canSubmit: handler.user.hasPerm(PERM.PERM_SUBMIT_PROBLEM),
            canRejudge: handler.user.hasPerm(PERM.PERM_REJUDGE_PROBLEM),
            canViewDiscussion: handler.user.hasPerm(PERM.PERM_VIEW_DISCUSSION),
            canViewSolution: handler.user.hasPerm(PERM.PERM_VIEW_PROBLEM_SOLUTION)
                || (handler.user.hasPerm(PERM.PERM_VIEW_PROBLEM_SOLUTION_ACCEPT) && body?.psdoc?.status === 1),
            canEdit: !!pdoc && (handler.user.own(pdoc, PERM.PERM_EDIT_PROBLEM_SELF)
                || handler.user.hasPerm(PERM.PERM_EDIT_PROBLEM)),
            isContestMode: !!body?.tdoc,
            categories: categories.filter(([name]) => name !== PROBLEM_BANK_GROUP),
            banks,
            domainName: handler.domain?.name || '',
            namespaces: Object.keys(handler.domain?.namespaces || {}),
            defaultLang: handler.user.codeLang,
        };
    }
    const tdoc = body?.tdoc || handler.tdoc;
    if (!isContest || !tdoc) return hints;

    const tsdoc = handler.tsdoc || body?.tsdoc;
    const isDone = ContestModel.isDone(tdoc, tsdoc);
    const isNotStarted = ContestModel.isNotStarted(tdoc);
    const isOngoing = ContestModel.isOngoing(tdoc, tsdoc);
    const canManage = handler.user.own(tdoc) || handler.user.hasPerm(PERM.PERM_EDIT_CONTEST);

    hints.contest = {
        status: isNotStarted ? 'ready' : isOngoing ? 'live' : 'done',
        isNotStarted,
        isOngoing,
        isDone,
        isLocked: ContestModel.isLocked(tdoc),
        isAttended: !!tsdoc?.attend,
        isLoggedIn,
        canAttend: isLoggedIn && handler.user.hasPerm(PERM.PERM_ATTEND_CONTEST) && !isDone,
        canManage,
        canViewProblems: !!tsdoc?.attend || isDone,
        canViewScoreboard: ContestModel.canShowScoreboard.call(handler, tdoc, false)
            || ContestModel.canViewHiddenScoreboard.call(handler, tdoc),
        canViewAllRecord: handler.user.own(tdoc) || ContestModel.canShowRecord.call(handler, tdoc),
        canViewSelfRecord: ContestModel.canShowSelfRecord.call(handler, tdoc),
        requiresCode: !!tdoc._code,
        allowTeam: !!tdoc.allowTeam,
        teamOptions: (body?.team_vdocs || []).map((v: any) => ({
            _id: v._id,
            displayName: v.displayName || v.name || String(v._id),
        })),
    };
    return hints;
}

function rewriteStatementFileLinks(content: string, pdoc: any, tid?: string): string {
    return content.replace(/file:\/\/([^ \n)\\"]+)/g, (raw: string) => {
        const info = raw.match(/file:\/\/([^ \n)\\"]+)/);
        if (!info) return raw;
        const fileinfo = info[1];
        let filename = fileinfo.split('?')[0];
        try {
            filename = decodeURIComponent(filename);
        } catch {
            // Keep the original file name.
        }
        if (!pdoc?.additional_file?.find((file: any) => file.name === filename)) return raw;
        return `./${pdoc.docId}/file/${fileinfo}${tid ? `${fileinfo.includes('?') ? '&' : '?'}tid=${tid}` : ''}`;
    });
}

function buildStatementHtml(handler: any, template: string, body: Record<string, any>): string | undefined {
    if (template !== 'problem_detail.html') return undefined;
    const pdoc = body?.pdoc || handler.pdoc;
    if (!pdoc) return undefined;
    const query = handler.request?.query || {};
    const tid = body?.tdoc?.docId || query.tid;
    const language = body?.activeLang || body?.preferredLang
        || query.lang || handler.user?.viewLang || handler.session?.viewLang || 'zh';
    const statements = body?.statements || [];
    if (statements.length) {
        let candidates = statements.filter((entry: any) => entry.lang === language);
        if (!candidates.length) candidates = statements.filter((entry: any) => entry.lang?.startsWith(language));
        if (!candidates.length) candidates = statements;
        const entry = (query.file && candidates.find((item: any) => item.name === query.file)) || candidates[0];
        if (entry) {
            const renderedEntry = entry.content
                ? { ...entry, content: rewriteStatementFileLinks(entry.content, pdoc, tid) }
                : entry;
            return renderStatement(renderedEntry, { pdoc, tid });
        }
    }
    if (!pdoc.content) return '';
    let content = pdoc.content;
    try {
        content = JSON.parse(content);
    } catch {
        // Plain markdown content.
    }
    if (content && typeof content === 'object') {
        const langs = Object.keys(content);
        const matched = langs.filter((lang) => lang.startsWith(language));
        if (content[language]) content = content[language];
        else if (matched.length) content = content[matched[0]];
        else content = content[langs[0]];
    }
    const source = typeof content === 'string' ? content : String(content ?? '');
    const rewritten = rewriteStatementFileLinks(source, pdoc, tid);
    return ensureTag(pdoc.html ? xss.process(rewritten) : markdown.render(rewritten));
}

function trimProblemPayload(template: string, body: Record<string, any>) {
    if (template === 'problem_files.html' && body.pdoc) {
        const { docId, pid, title } = body.pdoc;
        body.pdoc = { docId, pid, title };
        delete body.testdata;
        return;
    }
    if (template !== 'problem_detail.html') return;
    if (body?.pdoc && typeof body.pdoc === 'object') {
        body.pdoc = { ...body.pdoc };
        delete body.pdoc.content;
        delete body.pdoc.html;
    }
    delete body?.statements;
}

const injectedScripts = (resolve: (name: string) => string, viewLang: string) => [
    'code-langs.js',
    'locale-list.js',
    `lang-${viewLang}.js`,
    'versions.js',
].map((name) => `<script src="${resolve(name)}"></script>`);

export async function apply(ctx: Context) {
    if (process.env.HYDRO_CLI) return;

    ctx.Route('ui_next_constants', '/plugins/:version/:name', UiNextConstantHandler);
    // JSON navigations bypass the HTML renderer, so the same server-side
    // permission/status hints must be attached to JSON responses as well.
    ctx.server.addHandlerLayer('ui-next-hints', async (c: any, next: () => Promise<void>) => {
        await next();
        const inject = (c.request.headers['x-hydro-inject'] || '').toString().toLowerCase();
        const injects = inject.split(',').map((item: string) => item.trim());
        if (!injects.includes('uihints')) return;
        const response = c.HydroContext?.response;
        if (!response?.body || typeof response.body !== 'object' || Array.isArray(response.body)) return;
        const template = response.template || '';
        response.body.uiHints = buildUiHints(c.handler, template, response.body);
        const statementHtml = buildStatementHtml(c.handler, template, response.body);
        if (statementHtml !== undefined) response.body.statementHtml = statementHtml;
        trimProblemPayload(template, response.body);
    });

    if (process.env.DEV) {
        ctx.on('app/started', async () => {
            await buildI18n();
            await buildCodeLangs();
            await buildVersions();
        });
        ctx.on('app/i18n/update', buildI18n);
        ctx.on('system/setting', buildCodeLangs);

        const vite = await createServer({
            root: __dirname,
            clearScreen: false,
            server: {
                middlewareMode: true,
                hmr: {
                    port: 3010,
                },
                headers: {
                    'Cross-Origin-Opener-Policy': 'same-origin',
                    'Cross-Origin-Embedder-Policy': 'require-corp',
                },
            },
            appType: 'custom',
            plugins: [hydroPlugins()],
        });
        const middleware = c2k(vite.middlewares);
        const capture = ['/@vite/', '/src/', '/node_modules/', '/@react-refresh', '/@fs', '/@id/'];
        for (const route of capture) {
            ctx.server.addCaptureRoute(route, middleware);
        }
        const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
        ctx.server.registerRenderer('next', {
            name: 'next',
            accept: [],
            output: 'html',
            asFallback: true,
            priority: 100,
            async render(name, args, context) {
                const legacy = ctx.server.renderers['ui-default'];
                const forceLegacy = context.handler.request?.query?.ui === 'legacy';
                if (legacy && (forceLegacy || !shouldUseNext(name))) return legacy.render(name, args, context);
                const templateName = context.handler.response.template || name;
                const statementHtml = buildStatementHtml(context.handler, templateName, args);
                trimProblemPayload(templateName, args);
                const serialized = JSON.stringify({
                    HYDRO_INJECTED: true,
                    name: context.handler.context._matchedRouteName,
                    template: templateName,
                    args: {
                        UserContext: context.UserContext,
                        UiContext: context.handler.UiContext,
                        ...args,
                        uiHints: buildUiHints(context.handler, templateName, args),
                        ...(statementHtml !== undefined ? { statementHtml } : {}),
                    },
                    url: context.handler.context.req.url!,
                    route_map: ctx.server.routeMap,
                    endpoint: ctx.setting.get('server.url') || undefined,
                    server_name: ctx.setting.get('server.name') || 'RJOI',
                }, serializer(false, context.handler)).replace(/</g, '\\u003c');
                const ts = Date.now();
                const devAssetUrl = (assetName: string) => `/plugins/0/${assetName}?_=${ts}`;
                const injectHtml = [
                    buildInject(serialized),
                    ...injectedScripts(devAssetUrl, getViewLang(context.handler)),
                ].join('\n');
                const htmlToRender = html.replace(INJECT_MARKER, () => injectHtml);
                return await vite.transformIndexHtml(context.handler.context.req.url!, htmlToRender);
            },
        });

        // eslint-disable-next-line consistent-return
        return async () => {
            await vite.close().catch((e) => console.error(e));
        };
    } else {
        const build = async () => {
            await buildPlugins();
            await buildI18n();
            await buildCodeLangs();
            await buildVersions();
        };
        ctx.on('app/started', build);

        ctx.server.registerRenderer('next', {
            name: 'next',
            accept: [],
            output: 'html',
            asFallback: true,
            priority: 100,
            async render(name, args, context) {
                const legacy = ctx.server.renderers['ui-default'];
                const forceLegacy = context.handler.request?.query?.ui === 'legacy';
                if (legacy && (forceLegacy || !shouldUseNext(name))) return legacy.render(name, args, context);
                const indexHtml = path.join(__dirname, 'public', 'index.html');
                if (!fs.existsSync(indexHtml)) return PENDING_HTML;
                const html = fs.readFileSync(indexHtml, 'utf-8');
                const templateName = context.handler.response.template || name;
                const statementHtml = buildStatementHtml(context.handler, templateName, args);
                trimProblemPayload(templateName, args);
                const serialized = JSON.stringify({
                    HYDRO_INJECTED: true,
                    name: context.handler.context._matchedRouteName,
                    template: templateName,
                    args: {
                        UserContext: context.UserContext,
                        UiContext: context.handler.UiContext,
                        ...args,
                        uiHints: buildUiHints(context.handler, templateName, args),
                        ...(statementHtml !== undefined ? { statementHtml } : {}),
                    },
                    url: context.handler.context.req.url!,
                    route_map: ctx.server.routeMap,
                    endpoint: ctx.setting.get('server.url') || undefined,
                    server_name: ctx.setting.get('server.name') || 'RJOI',
                    plugins_url: `/plugins/${hashes['plugins.js'] || HASH_FALLBACK}/plugins.js`,
                }, serializer(false, context.handler)).replace(/</g, '\\u003c');
                const prodAssetUrl = (assetName: string) => `/plugins/${hashes[assetName] || HASH_FALLBACK}/${assetName}`;
                const injectHtml = [
                    buildInject(serialized),
                    ...injectedScripts(prodAssetUrl, getViewLang(context.handler)),
                ].join('\n');
                return html.replace(INJECT_MARKER, () => injectHtml);
            },
        });
        const debouncedBuild = ctx.debounce(build, 2000);
        const triggerHotUpdate = (filePath?: string) => {
            if (filePath && !filePath.includes('/ui/')) return;
            debouncedBuild();
        };
        ctx.on('app/watch/change', triggerHotUpdate);
        ctx.on('app/watch/unlink', triggerHotUpdate);
        ctx.on('system/setting', debouncedBuild);
        ctx.on('app/i18n/update', debouncedBuild);
    }
    ctx.inject(['model:setting'], buildCodeLangs);
}
