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
    ['mensajes', 1], ['nova', 1], ['mensajes', 6], ['canales', 2], ['reacciones', 5],
    ['counting', 2, { tipo: 'mensajes', objetivo: 10 }], ['saldo', 50000], ['mensajes', 12],
    ['nova', 1], ['pokemon', 1], ['reacciones', 6], ['saldo', 100000], ['canales', 3], ['mensajes', 3],
]
const cfg = C.settings({ ...source, activo: true, avisos: true, compensacion: { elfo: 10000, distintivo: 10000 },
    dias: fixture.map(([tipo, objetivo, tambien], i) => ({
        titulo: 'Test ' + i, rareza: 'azul', tipo, objetivo, tambien, monedas: i === 0 ? 75000 : i === 4 ? 1 : 15000,
        roles: i === 0 ? ['elfo','distintivo'] : [],
        comodin: i === 4, xp: i === 3 ? 2500 : 0, foto: i === 0,
    })),
})
const uri = process.env.STAFF_TEST_MONGO
const user = '105000000000000001'
const other = '105000000000000002'
const [first, nova, messages, channels, joke, counting, balance] = cfg.days

test('14 misiones recuperables y avisos opcionales', async () => {
    assert.equal(C.settings({ ...source, avisos: false }).notify, false)
    assert.equal(first.open, Date.parse('2026-12-24T' + source.hora + ':00+01:00'))
    assert.equal(C.current(cfg, first.open - 1), undefined)
    assert.equal(first.close, cfg.end)
    assert.equal(cfg.days.length, 14)
    assert.equal(C.current(cfg, cfg.end), undefined)
    for (const d of cfg.days) {
        assert.equal(C.current(cfg, d.open), d)
        assert.equal(d.close, cfg.end)
        assert.ok(d.tasks[0].goal > 0)
        const msg = await R.message({ ...d, photo: false })
        assert.deepEqual(msg.allowedMentions.parse, [])
        assert.equal(msg.flags, require('discord.js').MessageFlags.IsComponentsV2)
        assert.doesNotMatch(JSON.stringify(msg.components), /@everyone|·/)
        const buttons = msg.components.at(-1).toJSON().components.at(-1).components
        assert.equal(buttons[0].url, C.base + '?dia=' + d.id)
        assert.equal(buttons.length, 2)
        assert.equal(buttons[1].url, C.base)
        assert.equal(buttons[0].label, 'Abrir misión')
        const blocks = msg.components.at(-1).toJSON().components
        assert.match(blocks[2].content, d.tasks.length === 2 ? /Completa ambos objetivos/ : /> \*\*Misión\*\* - /)
        assert.deepEqual(blocks.map(b => b.type), [10, 14, 10, 14, 1])
        assert.equal(msg.files.length, 0)
        assert.ok(buttons.every(b => b.emoji))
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
    for (const content of [',work', '!rank', '/top', 'hola']) client.emit('messageCreate', { ...msg, content })
    for (const reactor of [{ id: user }, { id: other, bot: true }, { id: other }]) {
        client.emit('christmasReaction', msg, reactor, joke.open)
    }
    assert.deepEqual(saved, [M.key(first, 'mensajes', user), M.key(messages, 'mensajes', user), M.key(channels, 'canales', user), M.key(joke, 'reacciones', other)])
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

test('misiones pasadas, sin anticipar, duplicar ni mezclar usuarios, saldo verificado y doble objetivo', mongo, async t => {
    const client = await setup(t)
    await M.track(client, cfg, event('nova', nova.open - 1))
    await M.track(client, cfg, event('nova', cfg.end))
    const model = () => C.state(client, cfg, user, balance.open)
    assert.equal((await model()).days[1].ready, false)
    await M.track(client, cfg, event('nova', balance.open))
    assert.equal((await model()).days[1].ready, true)
    assert.equal((await model()).days[8].ready, undefined)
    const repeated = event('reacciones', joke.open)
    await Promise.all([repeated, repeated, { ...repeated, guild: 'wrong', id: '2' }].map(e => M.track(client, cfg, e)))
    assert.equal((await model()).days[4].tasks[0].value, 1)
    assert.equal((await C.state(client, cfg, other, balance.open)).days[4].tasks[0].value, 0)
    await Promise.all(Array.from({ length: 10 }, (_, i) => M.track(client, cfg, event('mensajes', balance.open, String(i)))))
    const deps = { now: () => balance.open, member: async () => true, pay: async () => {} }
    assert.equal((await model()).days[counting.id - 1].ready, false)
    assert.equal(await C.claim(client, cfg, counting.id, user, deps), 'mission')
    assert.match(page(await model()), /Completa los dos objetivos/)
    for (const id of ['a','b']) await M.track(client, cfg, event('counting', balance.open, id))
    assert.ok((await model()).days[counting.id - 1].ready)
    assert.equal(await C.claim(client, cfg, counting.id, user, deps), 'paid')
    await M.refresh(client, cfg, user, balance.open - 1, assert.fail)
    await M.refresh(client, cfg, user, balance.open, async () => ({ cash: 10000, bank: 40000 }))
    await M.refresh(client, cfg, user, balance.open, async () => ({ cash: 0, bank: 0 }))
    assert.ok((await model()).days[6].ready)
    assert.match(page(await model()), /50\.000\/50\.000/)
})

test('sin envío antes de Nochebuena, interruptor y aviso único tras reinicios', mongo, async t => {
    const client = await setup(t)
    const sent = []
    t.mock.method(Drops, 'boatEnabled', () => true)
    client.channels = { fetch: id => {
        assert.equal(id, cfg.channel)
        return { guildId: C.guild, isSendable: () => true, send: async m => { sent.push(m); return { id: 'done' } } }
    } }
    await R.tick(client, cfg, first.open - 1)
    await R.tick(client, { ...cfg, notify: false }, nova.open)
    await R.tick(client, cfg, nova.open + 3600000)
    assert.equal(sent.length, 0)
    await Promise.all([1, 2, 3].map(() => R.tick(client, cfg, nova.open)))
    await R.tick(client, cfg, nova.open + 100)
    assert.equal(sent.length, 1)
    await R.tick(client, cfg, first.open)
    assert.equal(sent.length, 2)
})

test('misma misión pendiente en web y Discord, pago único y protección de sesión', mongo, async t => {
    const client = await setup(t)
    const express = require('express')
    const app = express()
    app.use(express.json(), Session.csrfGuard)
    let paid = 0, sessionsEnded = 0
    const deps = { logout: async () => { sessionsEnded++ }, config: cfg, now: () => joke.open, member: async () => true, pay: async (g, id, n) => { paid += n } }
    require('../routes/christmas')(app, client, req => Session.sessionId(req) ? { id: user } : null, deps)
    const http = app.listen(0, '127.0.0.1')
    await once(http, 'listening')
    t.after(() => http.close())
    const request = (method, headers = {}, endpoint = '/reclamar') => new Promise((resolve, reject) => {
        const req = require('node:http').request({
            host: '127.0.0.1', port: http.address().port, method, path: C.path + (method === 'POST' ? endpoint : ''),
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
    assert.equal(paid, nova.prize.coins)
    assert.equal(replies.length, 1)
    assert.equal(JSON.parse((await post()).body).result, 'already')
    assert.equal((await request('POST', {}, '/logout')).status, 403)
    assert.equal(sessionsEnded, 0)
    const loggedOut = await request('POST', { 'X-CSRF-Token': token }, '/logout')
    assert.equal(JSON.parse(loggedOut.body).result, 'logout')
    assert.equal(sessionsEnded, 1)
    assert.equal(await C.claim(client, cfg, 1, user, { ...deps, now: () => first.open }), 'mission')
    assert.equal(await C.claim(client, cfg, 2, user, { ...deps, now: () => cfg.end }), 'closed')
    assert.equal(await C.claim(client, cfg, 2, user, { ...deps, member: async () => false }), 'member')
    await M.track(client, cfg, { ...event('nova', joke.open), user: other })
    const failing = reason => ({ ...deps, pay: async () => { throw Error(reason) } })
    assert.equal(await C.claim(client, cfg, 2, other, failing('boat-429')), 'offline')
    assert.equal(await C.claim(client, cfg, 2, other, failing('timeout')), 'pending')
    assert.equal(await C.claim(client, cfg, 2, other, deps), 'pending')
    assert.equal(paid, nova.prize.coins)
})

test('ningún premio ni misión futura en el modelo, HTML o avisos públicos', async () => {
    const model = await C.state({}, cfg, null, first.open - 1)
    assert.ok(model.days.every(day => !day.prize && !day.special && !day.tasks))
    assert.doesNotMatch(page(model), /75\.000|Elfo Navideño|Distintivo Invernal|Corona de Reyes|Nova Navideña/)
    await R.tick({}, cfg, first.open - 1)
    assert.doesNotMatch(JSON.stringify((await R.message(first)).components), /Nova Navideña|Comodín/)
    const day = await C.state({}, cfg, null, first.open)
    assert.match(page(day), /75\.000/)
    assert.match(page(day), /0\/1/)
    assert.doesNotMatch(page(day), /Feliz Navidad|Nova Navideña/)
})

test('premios ilimitados, sin dobles pagos, entrega y estadísticas privadas', mongo, async t => {
    const client = await setup(t)
    const roles = require('../config.json').eventRoleIds
    const paid = [], given = [], reports = []
    const deps = { now: () => cfg.end - 1, member: async () => true,
        pay: async (g, id, n) => paid.push(n), grant: async (c, g, id, role) => given.push(role),
        getMember: async () => ({ roles: [], allowedRoles: roles }) }
    const ids = Array.from({ length: 34 }, (_, i) => user + i)
    await Promise.all(ids.map(user => M.track(client, cfg, { ...event('mensajes', first.open), user })))
    await Promise.all([...ids, ...ids].map(id => C.claim(client, cfg, first.id, id, deps)))
    assert.equal(paid.length, 34)
    assert.equal(paid.filter(n => n === 75000).length, 34)
    assert.equal(paid.filter(n => n === 15000).length, 0)
    for (const role of roles.slice(4)) assert.equal(given.filter(r => r === role).length, 34)
    const msg = { guild: { id: C.guild }, author: { send: async data => reports.push(data) } }
    await R.report(client, msg, cfg)
    assert.equal(reports.length, 0)
    msg.member = { permissions: { has: () => true } }
    await R.report(client, msg, cfg)
    assert.match(reports[0], /24 dic\*\* - 34/)
})

test('compensaciones, reintento tras rechazo y bloqueo de reintentos tras entrega parcial', mongo, async t => {
    const client = await setup(t)
    const roles = require('../config.json').eventRoleIds
    const paid = []
    const deps = { now: () => first.open, member: async () => true,
        pay: async (g, id, n) => paid.push(n), grant: assert.fail,
        getMember: async () => ({ roles: [roles[0], roles.at(-1)], allowedRoles: [] }) }
    for (const id of [user, other]) await M.track(client, cfg, { ...event('mensajes', first.open), user: id })
    assert.equal(await C.claim(client, cfg, 1, user, { ...deps, pay: async () => { throw Error('boat-429') } }), 'offline')
    assert.equal(await C.claim(client, cfg, 1, user, deps), 'paid')
    assert.deepEqual(paid, [95000])
    assert.equal(await C.claim(client, cfg, 1, other, { ...deps, getMember: async () => ({ roles: [], allowedRoles: roles }),
        grant: async () => { throw Error('timeout') } }), 'pending')
    assert.equal(await C.claim(client, cfg, 1, other, deps), 'pending')
    assert.deepEqual(paid, [95000, 75000])
})

test('stickers solo tras el canje del titular, sin ingreso ni acceso anticipado', mongo, async t => {
    const client = await setup(t)
    const app = require('express')()
    const deps = { config: cfg, member: async () => true, pay: assert.fail, now: () => joke.open }
    require('../routes/christmas')(app, client, req => ({ id: req.headers['test-id'] }), deps)
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const get = id => fetch('http://127.0.0.1:' + server.address().port + C.path + '/sticker/' + joke.id,
        { headers: { 'test-id': id } })
    assert.equal((await get(user)).status, 404)
    await M.store(client).insertOne({ _id: C.payKey(joke.id, user), status: 'paid', prize: { sticker: 'bromista' } })
    assert.equal((await get(other)).status, 404)
    const file = await get(user)
    assert.equal(file.status, 200)
    assert.match(file.headers.get('cache-control'), /no-store/)
    assert.equal(file.headers.get('content-type'), 'image/png')
    assert.match(file.headers.get('content-disposition'), /TS-bromista.png/)
    deps.now = () => joke.open - 1
    assert.equal((await get(user)).status, 404)
})

test('mensajes consecutivos sin XP, un comodín atómico y una sola entrega de XP', mongo, async t => {
    const client = Object.assign(new EventEmitter(), await setup(t))
    M.listen(client, cfg)
    const guilds = client.db.model.db.collection('test_guilds')
    await guilds.insertOne({ _id: C.guild })
    client.db.update = (id, changes) => ({ exec: () => guilds.updateOne({ _id: id }, changes) })
    const msg = { guild: { id: C.guild }, author: { id: user }, channelId: 'one', createdTimestamp: joke.open, content: 'Hola' }
    const [handleMessage] = client.listeners('messageCreate')
    await Promise.all(['a','b','b','c'].map(id => handleMessage({ ...msg, id })))
    client.emit('messageCreate', { ...msg, id: 'd', system: true })
    const deps = { now: () => joke.open, member: async () => true, pay: async () => {} }
    for (let i = 0; i < 5; i++) await M.track(client, cfg, event('reacciones', joke.open, String(i)))
    assert.equal((await C.state(client, cfg, user, joke.open)).days[2].tasks[0].value, 3)
    assert.equal(await C.useJoker(client, cfg, channels.id, user, deps), 'unavailable')
    assert.equal(await C.claim(client, cfg, joke.id, user, deps), 'paid')
    assert.equal(await C.useJoker(client, cfg, balance.id, user, deps), 'closed')
    assert.equal(await C.useJoker(client, cfg, channels.id, other, deps), 'unavailable')
    const results = await Promise.all([1,2].map(() => C.useJoker(client, cfg, channels.id, user, deps)))
    assert.equal(results.filter(x => x === 'updated').length, 1)
    assert.equal(await C.useJoker(client, cfg, messages.id, user, deps), 'unavailable')
    const claims = await Promise.all([1,2].map(() => C.claim(client, cfg, channels.id, user, deps)))
    assert.equal(claims.filter(x => x === 'paid').length, 1)
    const guild = await guilds.findOne({ _id: C.guild })
    assert.deepEqual(guild.users[user], { xp: 2500, dailyXP: 2500, monthlyXP: 2500 })
    assert.equal((await C.state(client, cfg, user, joke.open)).days[3].status, 'claimed')
})

test('carteles generados al publicar, cambios de premio y aviso alternativo', async () => {
    const original = await R.message(first)
    const edited = await R.message({ ...first, prize: { ...first.prize, coins: 123000 } })
    assert.notDeepEqual(edited.files[0].attachment, original.files[0].attachment)
    assert.match(edited.components.at(-1).toJSON().components[2].items[0].description, /123\.000/)
    for (const day of C.settings().days.filter(d => d.photo)) {
        const panel = await R.message(day)
        const blocks = panel.components.at(-1).toJSON().components
        assert.deepEqual(blocks.map(c => c.type), [10, 14, 12, 14, 1])
        assert.equal(blocks[2].items[0].description, R.poster(day).alt)
        assert.equal(panel.files[0].attachment.readUInt16BE(0), 0xffd8)
        assert.equal(blocks[4].components[0].emoji.name, '🎯')
    }
    const fallback = await R.message(first, async () => { throw Error('sin motor de imagen') })
    assert.equal(fallback.files.length, 0)
    assert.match(fallback.components.at(-1).toJSON().components[2].content, /75\.000/)
})

test('solo cuentan regalos anteriores ya entregados al titular y el comodín cubre un solo objetivo', mongo, async t => {
    const client = await setup(t)
    const day = { ...counting, tasks: [M.objective({ tipo: 'regalos', objetivo: 2 }), counting.tasks[0]] }
    const custom = { ...cfg, days: cfg.days.map(d => d.id === day.id ? day : d) }
    const deps = { now: () => balance.open, member: async () => true, pay: async () => {} }
    const state = async () => (await C.state(client, custom, user, balance.open)).days[day.id - 1]
    await M.store(client).insertMany([
        { _id: C.payKey(5, user), user, day: 5, status: 'paid', prize: joke.prize },
        { _id: C.payKey(4, user), user, day: 4, status: 'pending' },
        { _id: C.payKey(7, user), user, day: 7, status: 'paid' },
        { _id: C.payKey(3, other), user: other, day: 3, status: 'paid' },
    ])
    assert.equal((await state()).tasks[0].value, 1)
    assert.equal(await C.useJoker(client, custom, day.id, user, deps), 'unavailable')
    await M.store(client).updateOne({ _id: C.payKey(4, user) }, { $set: { status: 'paid' } })
    assert.equal((await state()).tasks[0].value, 2)
    assert.equal(await C.claim(client, custom, day.id, user, deps), 'mission')
    assert.equal(await C.useJoker(client, custom, day.id, user, deps), 'updated')
    assert.equal(await C.claim(client, custom, day.id, user, deps), 'paid')
})

test('canje directo y estado de sesión independientes del detalle', async () => {
    const state = await C.state({}, cfg, null, first.open)
    state.days[0].status = 'ready'
    assert.doesNotMatch(page(state), /class="tag direct"/)
    const html = page({ ...state, signedIn: true, viewer: { name: '<img onerror=alert()>', avatar: '/avatar.png' } })
    assert.match(html, /class="tag direct" data-mode="reclamar" data-id="1"/)
    assert.match(html, /Sesión iniciada como &lt;img/)
    assert.doesNotMatch(html, /<img onerror|aunque no den XP/)
    assert.match(html, /Elfo Navideño o un rango superior/)
    assert.match(html, /Si ya tienes Distintivo Invernal/)
})

test('un rol coincidente compensa solo ese rol y el recibo conserva su valor', mongo, async t => {
    const client = await setup(t)
    const roles = require('../config.json').eventRoleIds
    for (const [i, held] of [roles[0], roles[4], roles[5]].entries()) {
        const id = user + i
        const payments = [], given = []
        const deps = { now: () => first.open, member: async () => true,
            pay: async (g, uid, n) => payments.push(n), grant: async (c, g, uid, role) => given.push(role),
            getMember: async () => ({ roles: [held], allowedRoles: roles }) }
        await M.track(client, cfg, { ...event('mensajes', first.open), user: id })
        assert.equal(await C.claim(client, cfg, 1, id, deps), 'paid')
        assert.deepEqual(payments, [85000])
        assert.deepEqual(given, [held === roles[5] ? roles[4] : roles[5]])
        const receipt = page(await C.state(client, cfg, id, first.open))
        assert.match(receipt, /85\.000 monedas/)
        assert.ok(receipt.includes('compensación por ' + (held === roles[5] ? 'Distintivo Invernal' : 'Elfo Navideño')))
    }
})

test('el ahorro empieza en el primer saldo confirmado de cada misión y conserva el mejor aumento neto', mongo, async t => {
    const client = await setup(t)
    const days = [balance, cfg.days[11]].map(d => ({ ...d, tasks: [M.objective({ tipo: 'ahorro', objetivo: 75000 })] }))
    const active = { ...cfg, days }
    const check = (day, cash, bank) => M.refresh(client, active, user, day.open, async () => ({ cash, bank }))
    const values = async () => (await M.progress(client, days, user)).map(d => d.tasks[0].value)
    await check(days[0], 150000, 50000)
    await check(days[0], 0, 200000)
    assert.deepEqual(await values(), [0, 0])
    await check(days[1], 0, 230000)
    await check(days[1], 10000, 210000)
    await check(days[1], 230000, 0)
    assert.deepEqual(await values(), [30000, 0])
    await check(days[1], 270000, 10000)
    assert.deepEqual(await values(), [75000, 50000])
    assert.equal((await M.progress(client, days, other))[0].tasks[0].base, undefined)
})

test('Inocentes no revela su premio en web, aviso, texto alternativo ni imagen antes del canje', mongo, async t => {
    const client = await setup(t)
    const day = { ...joke, art: 'inocentes', photo: true }
    const custom = { ...cfg, days: cfg.days.map(d => d.id === day.id ? day : d) }
    const state = () => C.state(client, custom, user, day.open)
    assert.equal((await state()).days[4].prize, undefined)
    assert.doesNotMatch(page(await state()), /1 moneda\b|comodín/i)
    for (const photo of [false, true]) {
        const panel = await R.message({ ...day, photo })
        assert.doesNotMatch(JSON.stringify(panel.components), /1 moneda\b|comodín/i)
    }
    const hidden = await R.message(day)
    const changed = await R.message({ ...day, prize: { ...day.prize, coins: 123000 } })
    assert.deepEqual(hidden.files[0].attachment, changed.files[0].attachment)
    for (let i = 0; i < 5; i++) await M.track(client, custom, event('reacciones', day.open, String(i)))
    const deps = { now: () => day.open, member: async () => true, pay: async () => {} }
    assert.equal(await C.claim(client, custom, day.id, user, deps), 'paid')
    const receipt = page(await state())
    assert.match(receipt, /Repetir animación/)
    assert.match(receipt, /class="flip-coin"[^>]*><img alt="" src="\/assets\/navidad\/moneda\.png"/)
    assert.doesNotMatch(receipt, /nova-avatar|nova\.webp/)
})

test('cada mensaje ajeno solo cuenta una vez y el corazón es obligatorio cuando se configura', mongo, async t => {
    const client = Object.assign(new EventEmitter(), await setup(t))
    const heart = { ...channels, tasks: [M.objective({ tipo: 'reacciones', objetivo: 8, emoji: '❤️' })] }
    const greeting = { ...first, tasks: [M.objective({ tipo: 'felicitacion', objetivo: 1 })] }
    const days = [greeting, heart, joke]
    M.listen(client, { ...cfg, days })
    const [react] = client.listeners('christmasReaction')
    const [say] = client.listeners('messageCreate')
    const msg = { id: 'm', guild: { id: C.guild }, author: { id: other }, createdTimestamp: joke.open }
    const check = async () => (await M.progress(client, days, user)).map(d => d.tasks[0].value)
    await Promise.all(['❤️', '❤', '😂', '❤️'].map(emoji => react(msg, { id: user }, joke.open, emoji)))
    await react({ ...msg, id: 'm2' }, { id: user }, joke.open, '😂')
    for (const author of [null, { id: user }, { id: other, bot: true }]) {
        await react({ ...msg, id: 'm3', author }, { id: user }, joke.open, '❤️')
    }
    await react({ ...msg, id: 'm4', webhookId: 'w' }, { id: user }, joke.open, '❤️')
    await react({ ...msg, id: 'm5' }, { id: user, bot: true }, joke.open, '❤️')
    await say({ ...msg, author: { id: user }, content: 'feliz año nuevOOOO' })
    assert.deepEqual(await check(), [0, 1, 2])
    await react({ ...msg, id: 'm2' }, { id: user }, joke.open, '❤')
    await say({ ...msg, author: { id: user }, content: '¡FELIZ Año  Nuevo, TS! 🥳' })
    assert.deepEqual(await check(), [1, 2, 2])
})

test('el comodín cubre el objetivo elegido, conserva el otro y no se puede gastar dos veces', mongo, async t => {
    const client = await setup(t)
    const deps = { now: () => counting.open, member: async () => true, pay: async () => {} }
    for (const task of counting.tasks) {
        const id = task.type === 'counting' ? user : other
        await M.store(client).insertOne({ _id: C.payKey(5, id), user: id, day: 5, status: 'paid', prize: joke.prize })
        const state = async () => (await C.state(client, cfg, id, counting.open)).days[5]
        assert.equal((await state()).canSkip, true)
        assert.equal(await C.useJoker(client, cfg, 6, id, { ...deps, task: 'nova' }), 'unavailable')
        const use = () => C.useJoker(client, cfg, 6, id, { ...deps, task: task.type })
        assert.equal((await Promise.all([use(), use()])).filter(x => x === 'updated').length, 1)
        const current = await state()
        assert.equal(current.tasks.find(t => t.skipped).type, task.type)
        assert.equal(current.canSkip, false)
        assert.equal(current.ready, false)
        assert.equal(await C.claim(client, cfg, 6, id, deps), 'mission')
        const otherTask = current.tasks.find(t => !t.skipped)
        for (let i = 0; i < otherTask.goal; i++) {
            await M.track(client, cfg, { ...event(otherTask.type, counting.open, String(i)), user: id })
        }
        assert.equal((await state()).ready, true)
        assert.equal(await C.claim(client, cfg, 6, id, deps), 'paid')
    }
})

test('el objeto de inventario se entrega solo una vez, incluso si falla el abono posterior', mongo, async t => {
    const client = await setup(t)
    const item = { id: '12345', name: '😊 Emoji Navideño', is_inventory: true }
    const prize = require('../classes/ChristmasRewards').parse({ objeto: { nombre: 'Emoji Navideño' }, monedas: 50000 })
    const custom = { ...cfg, days: [{ ...first, prize }] }
    const deliveries = []
    const deps = { now: () => first.open, member: async () => true, store: async () => [item],
        addItem: async (...args) => deliveries.push(args), pay: async () => {} }
    for (const id of [user, other]) {
        await M.track(client, custom, { ...event('mensajes', first.open), user: id })
        const claim = overrides => C.claim(client, custom, first.id, id, { ...deps, ...overrides })
        assert.equal(await claim({ store: async () => [item, item] }), 'offline')
        assert.equal(await claim({ store: async () => [{ ...item, is_inventory: false }] }), 'offline')
        if (id === user) {
            assert.equal(await claim(), 'paid')
            assert.equal(await claim(), 'already')
        } else {
            assert.equal(await claim({ pay: async () => { throw Error('boat-429') } }), 'pending')
            assert.equal(await claim(), 'pending')
        }
    }
    assert.deepEqual(deliveries, [user, other].map(id => [C.guild, id, item.id, 1]))
})

test('avisos con saludo fuera del panel, color del día y accesos al canal correcto', async () => {
    const { CHANNELS } = require('../config/records')
    for (const [day, channel] of [[nova, CHANNELS.iaChannelId], [counting, CHANNELS.countingChannelId],
        [cfg.days[9], CHANNELS.poketwoChannelId]]) {
        const msg = await R.message({ ...day, photo: true }, async () => Buffer.from('mock'))
        const [intro, panel] = msg.components.map(x => x.toJSON())
        assert.equal(intro.content, '¡Nuevo día, nueva misión! 🎁')
        assert.equal(panel.type, 17)
        assert.equal(panel.accent_color, R.poster(day).color)
        const heading = panel.components[0]
        assert.equal(heading.type, 10)
        const text = heading.content
        assert.ok(text.includes(`<#${channel}>`))
        assert.doesNotMatch(text, /Participa en/)
        assert.deepEqual(msg.allowedMentions.parse, [])
        if (day === nova) {
            assert.ok(text.includes(`<@${CHANNELS.iaBotId}>`))
        }
    }
})

test('los seis días festivos comparten el dorado y los Inocentes mantienen su propio color', () => {
    for (const art of ['saco', 'arbol', 'reloj', 'fuegos', 'estrella', 'corona']) {
        assert.equal(R.poster({ ...first, art }).color, 0xffd550)
    }
    assert.equal(R.poster({ ...first, art: 'inocentes' }).color, 0xaf65ff)
})

test('/navidad canjes se registra solo en TS y conserva el resto de comandos', async () => {
    const cmd = require('../commands/slash/navidad')
    const data = cmd.definition()
    assert.equal(data.default_member_permissions, '8')
    assert.equal(data.options[0].name, 'canjes')
    assert.deepEqual(data.options[0].options[0].choices.map(x => x.value), cfg.days.map(x => x.id))
    const actions = []
    const cache = new Map()
    const client = { guilds: { cache } }
    await cmd.register(client)
    const commands = { fetch: async () => [{ type: 1, name: 'rank' }], create: async d => actions.push(d.name) }
    cache.set(C.guild, { commands })
    await cmd.register(client)
    commands.fetch = async () => [{ name: 'navidad', type: 1, equals: () => true }]
    await cmd.register(client)
    assert.deepEqual(actions, ['navidad'])
})

test('/navidad canjes separa las entregas pendientes, limita el acceso y pagina en privado', mongo, async t => {
    const cmd = require('../commands/slash/navidad')
    const client = await setup(t)
    const { MessageFlags } = require('discord.js')
    const member = { permissions: { has: name => name === 'Administrator' } }
    const ids = Array.from({ length: 16 }, (_, i) => String(BigInt(user) + BigInt(i)))
    await M.store(client).insertMany(ids.map((id, i) => ({
        _id: C.payKey(1, id), user: id, day: 1, status: i === 15 ? 'pending' : 'paid', at: new Date(first.open + i)
    })))
    let result, deferred, updates = 0
    const int = { guildId: C.guild, member, options: { getInteger: () => null },
        reply: r => { result = r }, deferReply: r => { deferred = r }, deferUpdate: () => { updates++ },
        editReply: r => { result = r } }
    await cmd.run(client, { ...int, guildId: 'other' })
    assert.equal(result.flags, MessageFlags.Ephemeral)
    assert.equal(deferred, undefined)
    await cmd.run(client, int)
    assert.equal(deferred.flags, MessageFlags.Ephemeral)
    assert.match(result.content, /15 confirmados - 1 en revisión/)
    assert.doesNotMatch(result.content, /<@/)
    const menu = result.components[0].toJSON().components[0]
    assert.equal(menu.options.length, 15)
    await cmd.run(client, { ...int, customId: menu.custom_id, values: ['1'] })
    assert.equal(result.content.match(/<@/g).length, 15)
    assert.ok(result.content.includes(ids[0]) && !result.content.includes(ids[15]))
    assert.deepEqual(result.allowedMentions.parse, [])
    const next = result.components[1].toJSON().components[1].custom_id
    await cmd.run(client, { ...int, customId: next })
    assert.equal(result.content.match(/<@/g).length, 1)
    assert.ok(result.content.includes(ids[15]))
    assert.match(result.content, /⏳ En revisión/)
    assert.equal(result.components[1].toJSON().components[1].disabled, true)
    await cmd.run(client, { ...int, customId: next, member: {} })
    assert.equal(updates, 2)
    assert.equal(result.flags, MessageFlags.Ephemeral)
    assert.doesNotMatch(result.content, /<@/)
    await cmd.run(client, { ...int, options: { getInteger: () => 2 } })
    assert.match(result.content, /Todavía no hay canjes/)
})
