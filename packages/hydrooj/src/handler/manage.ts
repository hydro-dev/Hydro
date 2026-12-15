import { exec } from 'child_process';
import { inspect } from 'util';
import * as yaml from 'js-yaml';
import { escapeRegExp, omit } from 'lodash';
import Schema from 'schemastery';
import {
    CannotEditSuperAdminError, NotLaunchedByPM2Error, UserNotFoundError, ValidationError,
} from '../error';
import { Logger } from '../logger';
import { PRIV, STATUS } from '../model/builtin';
import domain from '../model/domain';
import * as oplog from '../model/oplog';
import record from '../model/record';
import * as setting from '../model/setting';
import system from '../model/system';
import token from '../model/token';
import user, { deleteUserCache } from '../model/user';
import {
    ConnectionHandler, Handler, param, post, requireSudo, Types,
} from '../service/server';
import { JudgeResultCallbackContext } from './judge';

const logger = new Logger('manage');

function set(key: string, value: any) {
    if (setting.SYSTEM_SETTINGS_BY_KEY[key]) {
        const s = setting.SYSTEM_SETTINGS_BY_KEY[key];
        if (s.flag & setting.FLAG_DISABLED) return undefined;
        if ((s.flag & setting.FLAG_SECRET) && !value) return undefined;
        if (s.type === 'boolean') {
            if (value === 'on') return true;
            return false;
        }
        if (s.type === 'number') {
            if (!Number.isSafeInteger(+value)) throw new ValidationError(key);
            return +value;
        }
        if (s.subType === 'yaml') {
            try {
                yaml.load(value);
            } catch (e) {
                throw new ValidationError(key);
            }
        }
        return value;
    }
    return undefined;
}

class SystemHandler extends Handler {
    async prepare() {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
    }
}

class SystemMainHandler extends SystemHandler {
    async get() {
        this.response.redirect = '/manage/dashboard';
    }
}

class SystemCheckConnHandler extends ConnectionHandler {
    id: string;

    async prepare() {
        this.checkPriv(PRIV.PRIV_EDIT_SYSTEM);
        await this.check();
    }

    async check() {
        const log = (payload: any) => this.send({ type: 'log', payload });
        const warn = (payload: any) => this.send({ type: 'warn', payload });
        const error = (payload: any) => this.send({ type: 'error', payload });
        await this.ctx.check.run(this, log, warn, error, (id) => { this.id = id; });
    }

    async cleanup() {
        this.ctx.check.cancel(this.id);
    }
}

class SystemDashboardHandler extends SystemHandler {
    async get() {
        this.response.template = 'manage_dashboard.html';
    }

    async postRestart() {
        if (!process.env.pm_cwd) throw new NotLaunchedByPM2Error();
        exec(`pm2 reload "${process.env.name}"`);
        this.back();
    }
}

class SystemScriptHandler extends SystemHandler {
    @requireSudo
    async get() {
        this.response.template = 'manage_script.html';
        this.response.body.scripts = global.Hydro.script;
    }

    @requireSudo
    @param('id', Types.Name)
    @param('args', Types.Content, true)
    async post(domainId: string, id: string, raw = '{}') {
        if (!global.Hydro.script[id]) throw new ValidationError('id');
        let args = JSON.parse(raw);
        if (typeof global.Hydro.script[id].validate === 'function') {
            args = global.Hydro.script[id].validate(args);
        }
        const rid = await record.add(domainId, -1, this.user._id, '-', id, false, { input: [raw], type: 'pretest' });
        const c = new JudgeResultCallbackContext(this.ctx, { type: 'judge', domainId, rid });
        c.next({ message: `Running script: ${id} `, status: STATUS.STATUS_JUDGING });
        const start = Date.now();
        // Maybe async?
        global.Hydro.script[id].run(args, (data) => c.next(data))
            .then((ret: any) => c.end({
                status: STATUS.STATUS_ACCEPTED,
                message: inspect(ret, false, 10, true),
                judger: 1,
                time: Date.now() - start,
                memory: 0,
            }))
            .catch((err: Error) => {
                logger.error(err);
                c.end({
                    status: STATUS.STATUS_SYSTEM_ERROR,
                    message: `${err.message} \n${(err as any).params || []} \n${err.stack} `,
                    judger: 1,
                    time: Date.now() - start,
                    memory: 0,
                });
            });
        this.response.body = { rid };
        this.response.redirect = this.url('record_detail', { rid });
    }
}

class SystemSettingHandler extends SystemHandler {
    @requireSudo
    async get() {
        this.response.template = 'manage_setting.html';
        this.response.body.current = {};
        this.response.body.settings = setting.SYSTEM_SETTINGS;
        for (const s of this.response.body.settings) {
            this.response.body.current[s.key] = system.get(s.key);
        }
    }

    @requireSudo
    async post(args: any) {
        const tasks = [];
        const booleanKeys = args.booleanKeys || {};
        delete args.booleanKeys;
        for (const key in args) {
            if (typeof args[key] === 'object') {
                for (const subkey in args[key]) {
                    const val = set(`${key}.${subkey}`, args[key][subkey]);
                    if (val !== undefined) {
                        tasks.push(system.set(`${key}.${subkey}`, val));
                    }
                }
            }
        }
        for (const key in booleanKeys) {
            if (typeof booleanKeys[key] === 'object') {
                for (const subkey in booleanKeys[key]) {
                    if (!args[key]?.[subkey]) tasks.push(system.set(`${key}.${subkey}`, false));
                }
            }
        }
        await Promise.all(tasks);
        this.ctx.broadcast('system/setting', args);
        this.back();
    }
}

class SystemConfigHandler extends SystemHandler {
    @requireSudo
    async get() {
        this.response.template = 'manage_config.html';
        let value = this.ctx.setting.configSource;

        const processNode = (node: any, schema: Schema<any, any>, parent?: any, accessKey?: string) => {
            if (!node) return;
            if (['union', 'intersect'].includes(schema.type)) {
                for (const item of schema.list) processNode(node, item, parent, accessKey);
            }
            if (parent && (schema.meta.secret === true || schema.meta.role === 'secret')) {
                if (schema.type === 'string') parent[accessKey] = '[hidden]';
                // TODO support more types
            }
            if (schema.type === 'object') {
                for (const key in schema.dict) processNode(node[key], schema.dict[key], node, key);
            }
        };

        try {
            const temp = yaml.load(this.ctx.setting.configSource);
            for (const schema of this.ctx.setting.settings) processNode(temp, schema);
            value = yaml.dump(temp);
        } catch (e) {
            logger.error('Failed to process config', e.message);
        }
        this.response.body = {
            schema: Schema.intersect(this.ctx.setting.settings).toJSON(),
            value,
        };
    }

    @requireSudo
    @param('value', Types.String)
    async post({ }, value: string) {
        const oldConfig = yaml.load(this.ctx.setting.configSource);
        let config;
        const processNode = (node: any, old: any, schema: Schema<any, any>, parent?: any, accessKey?: string) => {
            if (['union', 'intersect'].includes(schema.type)) {
                for (const item of schema.list) processNode(node, old, item, parent, accessKey);
            }
            if (parent && (schema.meta.secret === true || schema.meta.role === 'secret')) {
                if (node === '[hidden]') parent[accessKey] = old;
                // TODO support more types
            }
            if (schema.type === 'object') {
                for (const key in schema.dict) processNode(node[key] || {}, old[key] || {}, schema.dict[key], node, key);
            }
        };

        try {
            config = yaml.load(value);
            for (const schema of this.ctx.setting.settings) processNode(config, oldConfig, schema, null, '');
        } catch (e) {
            throw new ValidationError('value', '', e.message);
        }
        await this.ctx.setting.saveConfig(config);
    }
}

/* eslint-disable no-await-in-loop */
class SystemUserImportHandler extends SystemHandler {
    async get() {
        this.response.body.users = [];
        this.response.template = 'manage_user_import.html';
    }

    @param('users', Types.Content)
    @param('draft', Types.Boolean)
    async post(domainId: string, _users: string, draft: boolean) {
        const users = _users.split('\n');
        const udocs: { email: string, username: string, password: string, displayName?: string, [key: string]: any }[] = [];
        const messages = [];
        const mapping = Object.create(null);
        const groups: Record<string, string[]> = Object.create(null);
        for (const i in users) {
            const u = users[i];
            if (!u.trim()) continue;
            let [email, username, password, displayName, extra] = u.split('\t').map((t) => t.trim());
            if (!email || !username || !password) {
                const data = u.split(',').map((t) => t.trim());
                [email, username, password, displayName, extra] = data;
                if (data.length > 5) extra = data.slice(4).join(',');
            }
            if (email && username && password) {
                if (!Types.Email[1](email)) messages.push(`Line ${+i + 1}: Invalid email.`);
                else if (!Types.Username[1](username)) messages.push(`Line ${+i + 1}: Invalid username`);
                else if (!Types.Password[1](password)) messages.push(`Line ${+i + 1}: Invalid password`);
                else if (udocs.find((t) => t.email === email) || await user.getByEmail('system', email)) {
                    messages.push(`Line ${+i + 1}: Email ${email} already exists.`);
                } else if (udocs.find((t) => t.username === username) || await user.getByUname('system', username)) {
                    messages.push(`Line ${+i + 1}: Username ${username} already exists.`);
                } else {
                    const payload: any = {};
                    try {
                        const data = JSON.parse(extra);
                        if (data.group) {
                            groups[data.group] ||= [];
                            groups[data.group].push(email);
                        }
                        Object.assign(payload, data);
                    } catch (e) { }
                    Object.assign(payload, {
                        email, username, password, displayName,
                    });
                    await this.ctx.serial('user/import/parse', payload, messages);
                    udocs.push(payload);
                }
            } else messages.push(`Line ${+i + 1}: Input invalid.`);
        }
        messages.push(`${udocs.length} users found.`);
        if (!draft) {
            for (const udoc of udocs) {
                try {
                    const uid = await user.create(udoc.email, udoc.username, udoc.password);
                    mapping[udoc.email] = uid;
                    if (udoc.displayName) await domain.setUserInDomain(domainId, uid, { displayName: udoc.displayName });
                    if (udoc.school) await user.setById(uid, { school: udoc.school });
                    if (udoc.studentId) await user.setById(uid, { studentId: udoc.studentId });
                    await this.ctx.serial('user/import/create', uid, udoc);
                } catch (e) {
                    messages.push(e.message);
                }
            }
            const existing = await user.listGroup(domainId);
            for (const name in groups) {
                const uids = groups[name].map((i) => mapping[i]).filter((i) => i);
                const current = existing.find((i) => i.name === name)?.uids || [];
                if (uids.length) await user.updateGroup(domainId, name, Array.from(new Set([...current, ...uids])));
            }
        }
        this.response.body.users = udocs;
        this.response.body.messages = messages;
    }
}
/* eslint-enable no-await-in-loop */

const Priv = omit(PRIV, ['PRIV_DEFAULT', 'PRIV_NEVER', 'PRIV_NONE', 'PRIV_ALL']);
const allPriv = Math.sum(Object.values(Priv));

const userPageSize = 30;

class SystemUserPrivHandler extends SystemHandler {
    async prepare() {
        await super.prepare();
        if (this.request.method === 'post') this.checkSameOrigin();
    }

    @requireSudo
    @param('extraIgnore', Types.NumericArray, true)
    @param('page', Types.PositiveInt, true)
    @param('q', Types.ShortString, true)
    @param('sort', Types.Range(['uid', 'regat', 'loginat']), true)
    @param('order', Types.Range(['asc', 'desc']), true)
    @param('status', Types.Range(['all', 'admin', 'banned', 'custom']), true)
    async get({ }, extraIgnore: number[] = [], requestedPage = 1, q = '', sort = 'uid', order = 'asc', status = 'all') {
        const defaultPriv = system.get('default.priv');
        const canViewSecrets = this.user.hasPriv(PRIV.PRIV_VIEW_USER_SECRET);
        const fields = ['uname', 'priv', 'regat', 'loginat', 'avatar', 'displayName'];
        if (canViewSecrets) fields.push('mail', 'loginip');
        const keyword = q.trim();
        const pattern = new RegExp(escapeRegExp(keyword), 'i');
        const filter = {
            _id: { $gt: 0 },
            ...(extraIgnore.length ? { $and: [{ priv: { $nin: extraIgnore } }] } : {}),
            ...(status === 'admin' ? { priv: PRIV.PRIV_ALL } : {}),
            ...(status === 'banned' ? { priv: PRIV.PRIV_NONE } : {}),
            ...(status === 'custom' ? { priv: { $nin: [defaultPriv, PRIV.PRIV_NONE, PRIV.PRIV_ALL] } } : {}),
            ...(keyword ? { $or: [
                ...(/^\d+$/.test(keyword) ? [{ _id: Number(keyword) }] : []),
                { uname: pattern }, { displayName: pattern },
                ...(canViewSecrets ? [{ mail: pattern }] : []),
            ] } : {}),
        };
        const total = await user.coll.countDocuments(filter);
        const upcount = Math.max(1, Math.ceil(total / userPageSize));
        const page = Math.min(requestedPage, upcount);
        const direction = order === 'desc' ? -1 : 1;
        const udocs = await user.getMulti(filter, fields)
            .sort({ [sort === 'uid' ? '_id' : sort]: direction, _id: direction })
            .skip((page - 1) * userPageSize).limit(userPageSize).toArray();
        this.response.body = {
            udocs, defaultPriv, Priv, total, page, upcount, q: keyword, sort, order, status, canViewSecrets,
            canManageAdmins: this.user.priv === PRIV.PRIV_ALL, operatorId: this.user._id,
            canResetPassword: canViewSecrets && !!system.get('smtp.user'),
        };
        this.response.pjax = 'partials/manage_user_priv.html';
        this.response.template = 'manage_user_priv.html';
    }

    @requireSudo
    @post('uid', Types.NumericArray)
    @post('priv', Types.UnsignedInt)
    @post('system', Types.Boolean)
    @post('mode', Types.Range(['ban', 'unban', 'revoke']), true)
    async post(domainId: string, ids: number[], priv: number, editSystem: boolean, mode = '') {
        const defaultPriv = system.get('default.priv');
        if (priv >= allPriv || (priv & allPriv) !== priv) throw new CannotEditSuperAdminError();
        if (editSystem) {
            if (mode || !priv || defaultPriv <= 0) throw new ValidationError('priv');
            await user.coll.updateMany({ priv: defaultPriv }, { $set: { priv } });
            await system.set('default.priv', priv);
            this.ctx.broadcast('user/delcache', true);
            this.back();
            return;
        }
        const uids = [...new Set(ids)];
        const revoke = mode === 'revoke';
        const batch = mode === 'ban' || mode === 'unban';
        if (!uids.length || uids.length > (batch ? userPageSize : 1)
            || uids.some((uid) => !Number.isSafeInteger(uid) || uid <= 1 || uid === this.user._id)) {
            throw new ValidationError('uid');
        }
        if (revoke && this.user.priv !== PRIV.PRIV_ALL) throw new CannotEditSuperAdminError();
        if (mode && priv !== (mode === 'ban' ? PRIV.PRIV_NONE : defaultPriv)) throw new ValidationError('priv');
        const targets = await user.getMulti({ _id: { $in: uids } }, ['uname', 'mail', 'priv']).toArray();
        if (targets.length !== uids.length) throw new UserNotFoundError(uids.join(','));
        for (const target of targets) {
            if ((target.priv === PRIV.PRIV_ALL) !== revoke) throw new CannotEditSuperAdminError();
            if (batch && (target.priv === PRIV.PRIV_NONE) !== (mode === 'unban')) throw new ValidationError('uid');
        }
        await Promise.all(targets.map(async (target) => {
            const uid = target._id;
            const updated = await user.coll.updateOne({ _id: uid, priv: target.priv }, { $set: { priv } });
            if (!updated.matchedCount) throw new ValidationError('priv');
            deleteUserCache(target);
            if (priv === PRIV.PRIV_NONE || revoke) await token.delByUid(uid);
            await oplog.log(this, revoke ? 'user.revokeSuperAdmin' : 'user.setPriv', { uid, previousPriv: target.priv, priv });
        }));
        this.back();
    }
}

export const inject = ['setting', 'check'];
export async function apply(ctx) {
    ctx.Route('manage', '/manage', SystemMainHandler);
    ctx.Route('manage_dashboard', '/manage/dashboard', SystemDashboardHandler);
    ctx.Route('manage_script', '/manage/script', SystemScriptHandler);
    ctx.Route('manage_setting', '/manage/setting', SystemSettingHandler);
    ctx.Route('manage_config', '/manage/config', SystemConfigHandler);
    ctx.Route('manage_user_import', '/manage/userimport', SystemUserImportHandler);
    ctx.Route('manage_user_priv', '/manage/userpriv', SystemUserPrivHandler);
    ctx.Connection('manage_check', '/manage/check-conn', SystemCheckConnHandler);
}
