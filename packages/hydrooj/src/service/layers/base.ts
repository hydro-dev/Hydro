import type { Next } from 'koa';
import { cloneDeep, omit } from 'lodash';
import type { KoaContext } from '@hydrooj/framework';
import { randomPick, Time } from '@hydrooj/utils';
import { InvalidTokenError } from '../../error';
import { PERM } from '../../model/builtin';
import domain from '../../model/domain';
import system from '../../model/system';
import token from '../../model/token';

export interface UiContextBase {
    cdn_prefix: string;
    cdn_dynamic: boolean;
    url_prefix: string;
    ws_prefix: string;
    domainId?: string;
    domainHost?: string[];
}
export const UiContextBase: UiContextBase = {
    cdn_prefix: '/',
    cdn_dynamic: false,
    url_prefix: '/',
    ws_prefix: '/',
};

function canUseCookie(ctx: KoaContext) {
    const request = ctx.HydroContext.request;
    if (!request.websocket) return true;
    const origin = request.headers.origin;
    if (!origin) return true;
    try {
        const host = new URL(origin).host;
        return host === request.host || `,${system.get('server.cors') || ''},`.includes(`,${host},`);
    } catch (e) {
        return false;
    }
}

export default async (ctx: KoaContext, next: Next) => {
    // Base Layer
    const { domainId, domainInfo } = ctx;
    const args = {
        ...ctx.params, ...ctx.query, ...ctx.request.body, domainId, __start: Date.now(),
    };
    const UiContext: any = cloneDeep(UiContextBase);
    if (!process.env.DEV) {
        UiContext.cdn_prefix = system.get('server.cdn');
        if (UiContext.cdn_prefix.includes(',')) UiContext.cdn_prefix = randomPick(UiContext.cdn_prefix.split(','));
        UiContext.ws_prefix = system.get('server.ws');
        if (UiContext.ws_prefix.includes(',')) UiContext.ws_prefix = randomPick(UiContext.ws_prefix.split(','));
        UiContext.cdn_dynamic = system.get('server.cdn_dynamic');
    }
    const domainHost = Array.isArray(domainInfo.host) ? domainInfo.host : [domainInfo.host];
    UiContext.domainId = domainId;
    UiContext.domainHost = domainHost.filter(Boolean);
    UiContext.domainVersion = domain.getVersion(domainInfo);
    ctx.HydroContext.UiContext = UiContext;
    ctx.HydroContext.domain = domainInfo;
    ctx.HydroContext.args = args;
    const wsQuery = ctx.HydroContext.request.websocket ? ctx.query : {};
    const ticket = typeof wsQuery.ticket === 'string' ? wsQuery.ticket : '';
    const ticketSession = ticket ? await token.getSessionByWsTicket(ticket) : null;
    if (ticket && !ticketSession) ctx.pendingError ||= new InvalidTokenError(token.TYPE_TEXTS[token.TYPE_WS_TICKET]);
    const header = ctx.request.headers.authorization;
    const sid = header
        ? header.split(' ')[1] // Accept bearer token
        : (canUseCookie(ctx) && ctx.cookies.get('sid')) || wsQuery.sid;
    const session = ticketSession || (sid ? await token.get(sid instanceof Array ? sid[0] : sid, token.TYPE_SESSION) : null);
    ctx.session = Object.create(session || { uid: 0, scope: PERM.PERM_ALL.toString() });
    await next();
    const request = ctx.HydroContext.request;
    const ua = request.headers['user-agent'] || '';
    if (!ctx.session.uid && system.get('server.ignoreUA').replace(/\r/g, '').split('\n').filter((i) => i && ua.includes(i)).length) return;
    const expireSeconds = ctx.session.save
        ? system.get('session.saved_expire_seconds')
        : system.get('session.unsaved_expire_seconds');
    const isRecent = ctx.session.updateAt ? Date.now() - new Date(ctx.session.updateAt).getTime() < 5 * Time.minute : true;
    if (!Object.getOwnPropertyNames(ctx.session).length && isRecent) return;
    Object.assign(ctx.session, { updateIp: request.ip, updateUa: ua });
    if (ctx.session._id && !ctx.session.recreate) {
        await token.update(ctx.session._id, token.TYPE_SESSION, expireSeconds, omit(ctx.session, ['_id', 'recreate']));
    } else {
        if (ctx.session._id) await token.del(ctx.session._id, token.TYPE_SESSION);
        Object.assign(ctx.session, { createIp: request.ip, createUa: ua, createHost: request.host });
        [ctx.session._id] = await token.add(token.TYPE_SESSION, expireSeconds, omit(ctx.session, ['_id', 'recreate']));
    }
    if (!request.websocket) {
        const options: any = {
            expires: new Date(Date.now() + expireSeconds * 1000),
            httpOnly: true,
            sameSite: 'lax',
            secure: ctx.request.secure,
        };
        if (system.get('session.domain') && ctx.request.secure && ctx.request.host.endsWith(system.get('session.domain'))) {
            options.domain = system.get('session.domain');
            options.sameSite = 'none';
        }
        ctx.cookies.set('sid', ctx.session._id, options);
    }
};
