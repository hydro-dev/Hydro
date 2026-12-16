import assert from 'assert';
import { writeFileSync } from 'fs';
import autocannon from 'autocannon';
import {
    after, before, describe, it,
} from 'node:test';
import * as supertest from 'supertest';

const Root = {
    username: 'root',
    password: '123456',
    creditionals: null,
};

describe('App', () => {
    let agent;
    before(async () => {
        const init = Date.now();
        await new Promise((resolve) => {
            process.send = ((send) => (data) => {
                console.log('send', data);
                if (data === 'ready') {
                    agent = supertest.agent(require('hydrooj').httpServer);
                    resolve(null);
                }
                return send?.(data) || false;
            })(process.send);
        });
        console.log('Application inited in %d ms', Date.now() - init);
    }, { timeout: 30000 });

    const routes = ['/', '/p', '/contest', '/homework', '/user/1', '/training'];
    for (const route of routes) {
        // eslint-disable-next-line ts/no-loop-func
        it(`GET ${route}`, () => agent.get(route).expect(200));
    }

    it('API user', async () => {
        await agent.get('/api/user?args={"id":1}&projection=uname').expect({ uname: 'Hydro' });
        await agent.get('/api/user?args={"id":2}&projection=uname').expect(null);
    });

    it('Create User', async () => {
        const redirect = await agent.post('/register')
            .send({ mail: 'test@example.com' })
            .expect(302)
            .then((res) => res.headers.location);
        await agent.post(redirect)
            .send({ uname: Root.username, password: Root.password, verifyPassword: Root.password })
            .expect(302);
    });

    it('Login', async () => {
        const cookie = await agent.post('/login')
            .send({ uname: Root.username, password: Root.password })
            .expect(302)
            .then((res) => res.headers['set-cookie']);
        Root.creditionals = cookie;
    });

    it('API registered user', async () => {
        await agent.get('/api/user?args={"id":2}&projection=uname').expect({ uname: 'root' });
    });

    it('Login redirect', { timeout: 300000 }, async () => {
        const referer = 'http://127.0.0.1:8888/p';
        // eslint-disable-next-line no-loop-func
        const cases: [string, boolean][] = [
            ['/', true],
            ['/p', true],
            ['/p/1?x=1', true],
            ['/login?next=//evil.com', true],
            ['//evil.com', false],
            ['/\\evil.com', false],
            ['https://evil.com', false],
            ['\\evil.com', false],
            ['evil.com', false],
            ['/x\rSet-Cookie:1', false],
            ['/x\nSet-Cookie:1', false],
            ['/x\tSet-Cookie:1', false],
        ];
        for (const [redirect, allowed] of cases) {
            // eslint-disable-next-line no-await-in-loop
            await agent.post(`/login?redirect=${encodeURIComponent(redirect)}`)
                .set('Referer', referer)
                .send({ uname: Root.username, password: Root.password })
                .expect(302)
                .then((res) => {
                    assert.strictEqual(res.headers.location, allowed ? redirect : referer, `redirect=${redirect}`);
                });
            // eslint-disable-next-line no-await-in-loop
            await agent.get('/logout').catch(() => { });
            // rate limit: user_login_id 5 operations in 60 seconds
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => setTimeout(resolve, 15000));
        }
    });

    // TODO add more tests

    const results: Record<string, autocannon.Result> = {};
    if (process.env.BENCHMARK) {
        for (const route of routes) {
            it(`Performance test ${route}`, { timeout: 60000 }, async () => {
                const result = await autocannon({ url: `http://localhost:8888${route}` });
                assert(result.errors === 0, `test ${route} returns errors`);
                results[route] = result;
            });
        }
    }

    after(() => {
        if (process.env.BENCHMARK) {
            const metrics = Object.entries(results).map(([k, v]) => ({
                name: `Benchmark - ${k} - Req/sec`,
                unit: 'Req/sec',
                value: v.requests.average,
            }));
            writeFileSync('./benchmark.json', JSON.stringify(metrics, null, 2));
        }
        setTimeout(() => process.exit(0), 1000);
    });
});
