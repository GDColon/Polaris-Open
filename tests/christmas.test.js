const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { EventEmitter, once } = require('node:events')
const C = require('../classes/ChristmasCalendar')
const M = require('../classes/ChristmasMissions')
const R = require('../classes/ChristmasReminders')
const Drops = require('../classes/Drops')
const Session = require('../classes/BrowserSession')
const page = require('../app/christmas-page')
const source = require('../consts/navidad')
// The staff can edit the live calendar without invalidating the test scenarios.
const fixture = [
    ['nova', 1], ['mensajes', 6], ['canales', 2], ['reacciones', 5],
    ['counting', 2, { tipo: 'mensajes', objetivo: 10 }], ['saldo', 50000], ['mensajes', 12],
    ['nova', 1], ['pokemon', 1], ['reacciones', 6], ['saldo', 100000], ['canales', 3], ['mensajes', 3],
]
const cfg = C.settings({ ...source, activo: true, avisos: true,
    dias: fixture.map(([tipo, objetivo, alternativa], i) => ({ ...source.dias[i], tipo, objetivo, alternativa })),
})
const uri = process.env.STAFF_TEST_MONGO
const user = '105000000000000001'
const other = '105000000000000002'
const [first, nova, messages, channels, joke, counting, balance] = cfg.days

test('14 aperturas, 13 misiones recuperables, drop normal independiente y avisos opcionales', () => {
    assert.equal(C.settings({ ...source, avisos: false }).notify, false)
    assert.equal(first.open, Date.parse('2026-12-24T' + source.hora + ':00+01:00'))
    assert.equal(C.current(cfg, first.open - 1), undefined)
    assert.equal(first.close, nova.open)
    assert.equal(cfg.days.length, 14)
    assert.equal(C.current(cfg, cfg.end), undefined)
    for (const d of cfg.days.slice(1)) {
        assert.equal(C.current(cfg, d.open), d)
        assert.equal(d.close, cfg.end)
        assert.ok(d.tasks[0].goal > 0)
        const msg = R.message(d)
        assert.deepEqual(msg.allowedMentions.parse, [])
        assert.ok(!msg.content.includes('@everyone'))
        const buttons = msg.components[0].toJSON().components
        assert.equal(buttons[0].custom_id, 'navidad26:view:' + d.id)
        assert.equal(buttons[1].url, C.base)
    }
    assert.throws(() => M.objective({ tipo: 'saldo', objetivo: -1 }))
    assert.throws(() => M.objective({ tipo: 'unknown', objetivo: 1 }))
})

test('filtra bots, comandos y reacciones propias y cuenta la actividad en casillas abiertas', () => {
    const client = new EventEmitter()
    const saved = []
    client.db = { model: { db: { collection: () => ({ updateOne: async filter => saved.push(filter._id) }) } } }
    M.listen(client, cfg)
    const msg = { guild: { id: C.guild }, id: 'm', channelId: 'c', author: { id: user }, createdTimestamp: channels.open }
    for (const content of [',work', '!rank', '/top', 'hola']) client.emit('christmasXpMessage', { ...msg, content })
    for (const reactor of [{ id: user }, { id: other, bot: true }, { id: other }]) {
        client.emit('christmasReaction', msg, reactor, joke.open)
    }
    assert.deepEqual(saved, [M.key(messages, 'mensajes', user), M.key(channels, 'canales', user), M.key(joke, 'reacciones', other)])
})

test('CSRF ligado a la sesión y origen exacto en escrituras', () => {
    const req = { headers: { cookie: 'polaris=one' }, get: k => req.headers[k],
        method: 'POST', hostname: new URL(C.base).hostname }
    req.headers['X-CSRF-Token'] = Session.calendarToken(req)
    assert.ok(Session.verifyCalendarToken(req))
    req.headers.cookie = 'polaris=two'
    assert.ok(!Session.verifyCalendarToken(req))
    const res = { status: s => ({ json: () => s }) }
    assert.equal(Session.csrfGuard(req, res, () => 200), 403)
    req.headers.Origin = new URL(C.base).origin
    assert.equal(Session.csrfGuard(req, res, () => 200), 200)
    req.headers['Sec-Fetch-Site'] = 'cross-site'
    assert.equal(Session.csrfGuard(req, res, () => 200), 403)
})

async function setup(t) {
    assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:\d+\/?$/)
    const dbName = 'navidad_' + randomUUID().replaceAll('-', '')
    const con = await require('mongoose').createConnection(uri, { dbName }).asPromise()
    t.after(async () => { if (con.name === dbName) await con.dropDatabase(); await con.close() })
    return { guilds: { cache: new Map([[C.guild, {}]]) }, db: { model: { db: con } } }
}
const mongo = { skip: !uri }
const event = (type, at, id = '1') => ({ type, at, id, guild: C.guild, user })

test('misiones pasadas, sin anticipar, duplicar ni mezclar usuarios, saldo verificado y alternativa', mongo, async t => {
    const client = await setup(t)
    await M.track(client, cfg, event('nova', nova.open - 1))
    await M.track(client, cfg, event('nova', cfg.end))
    const model = () => C.state(client, cfg, user, balance.open)
    assert.equal((await model()).days[1].ready, false)
    await M.track(client, cfg, event('nova', balance.open))
    assert.equal((await model()).days[1].ready, true)
    assert.equal((await model()).days[8].ready, false)
    const repeated = event('reacciones', joke.open)
    await Promise.all([repeated, repeated, { ...repeated, guild: 'wrong', id: '2' }].map(e => M.track(client, cfg, e)))
    assert.equal((await model()).days[4].tasks[0].value, 1)
    assert.equal((await C.state(client, cfg, other, balance.open)).days[4].tasks[0].value, 0)
    await Promise.all(Array.from({ length: 10 }, (_, i) => M.track(client, cfg, event('mensajes', balance.open, String(i)))))
    assert.ok((await model()).days[counting.id - 1].ready)
    await M.refresh(client, cfg, user, balance.open - 1, assert.fail)
    await M.refresh(client, cfg, user, balance.open, async () => ({ cash: 10000, bank: 40000 }))
    await M.refresh(client, cfg, user, balance.open, async () => ({ cash: 0, bank: 0 }))
    assert.ok((await model()).days[6].ready)
    assert.match(page(await model()), /50\.000\/50\.000/)
})

test('sin envío el día del drop, interruptor y aviso único tras reinicios', mongo, async t => {
    const client = await setup(t)
    const sent = []
    t.mock.method(Drops, 'boatEnabled', () => true)
    client.channels = { fetch: id => {
        assert.equal(id, cfg.channel)
        return { guildId: C.guild, isSendable: () => true, send: async m => { sent.push(m); return { id: 'done' } } }
    } }
    await R.tick(client, cfg, first.open)
    await R.tick(client, { ...cfg, notify: false }, nova.open)
    await R.tick(client, cfg, nova.open + 3600000)
    assert.equal(sent.length, 0)
    await Promise.all([1, 2, 3].map(() => R.tick(client, cfg, nova.open)))
    await R.tick(client, cfg, nova.open + 100)
    assert.equal(sent.length, 1)
})

test('misma misión pendiente en web y Discord, pago único y protección de sesión', mongo, async t => {
    const client = await setup(t)
    const express = require('express')
    const app = express()
    app.use(express.json(), Session.csrfGuard)
    let paid = 0
    const deps = { config: cfg, now: () => joke.open, member: async () => true, pay: async (g, id, n) => { paid += n } }
    require('../routes/christmas')(app, client, req => Session.sessionId(req) ? { id: user } : null, deps)
    const http = app.listen(0, '127.0.0.1')
    await once(http, 'listening')
    t.after(() => http.close())
    const request = (method, headers = {}) => new Promise((resolve, reject) => {
        const req = require('node:http').request({
            host: '127.0.0.1', port: http.address().port, method, path: C.path + (method === 'POST' ? '/reclamar' : ''),
            headers: { host: new URL(C.base).hostname, origin: new URL(C.base).origin,
                'content-type': 'application/json', cookie: 'polaris=one', ...headers },
        }, res => {
            let body = ''
            res.on('data', chunk => body += chunk)
            res.on('end', () => resolve({ status: res.statusCode, body }))
        })
        req.on('error', reject)
        req.end(method === 'POST' ? JSON.stringify({ day: nova.id, user: other, coins: 999999 }) : undefined)
    })
    assert.match((await request('GET', { cookie: '' })).body, /Entrar con Discord/)
    const token = (await request('GET')).body.match(/name="csrf-token" content="([^"]+)"/)[1]
    const post = h => request('POST', { 'X-CSRF-Token': token, ...h })
    assert.equal((await post({ origin: 'https://other.invalid' })).status, 403)
    assert.equal((await post({ cookie: 'polaris=two' })).status, 403)
    assert.equal((await request('POST')).status, 403)
    assert.equal(JSON.parse((await post()).body).result, 'mission')
    await M.track(client, cfg, event('nova', joke.open))
    const replies = []
    const int = { guildId: C.guild, user: { id: user }, customId: 'navidad26:claim:2',
        deferReply: async opts => assert.equal(opts.flags, 64), editReply: async data => replies.push(data) }
    await Promise.all([post(), post(), R.interact(client, int, cfg, deps)])
    assert.equal(paid, nova.coins)
    assert.equal(replies.length, 1)
    assert.equal(JSON.parse((await post()).body).result, 'already')
    assert.equal(await C.claim(client, cfg, 1, user, { ...deps, now: () => first.open }), 'closed')
    assert.equal(await C.claim(client, cfg, 2, user, { ...deps, now: () => cfg.end }), 'closed')
    assert.equal(await C.claim(client, cfg, 2, user, { ...deps, member: async () => false }), 'member')
    await M.track(client, cfg, { ...event('nova', joke.open), user: other })
    const failing = reason => ({ ...deps, pay: async () => { throw Error(reason) } })
    assert.equal(await C.claim(client, cfg, 2, other, failing('boat-429')), 'offline')
    assert.equal(await C.claim(client, cfg, 2, other, failing('timeout')), 'pending')
    assert.equal(await C.claim(client, cfg, 2, other, deps), 'pending')
    assert.equal(paid, nova.coins)
})
