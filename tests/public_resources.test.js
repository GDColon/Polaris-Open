const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const express = require('express')
const compression = require('compression')
const { readFileSync } = require('node:fs')
const vm = require('node:vm')
const { withPageMeta } = require('../app/page-meta')
const createPublicHtml = require('../app/public-html')
const { registerPublicResources } = require('../app/public-resources')
const { webRecords, publicRecords } = require('../classes/PublicRecords')
const { periodContext, TOP_VIEWS, rankedRows } = require('../classes/WebLeaderboard')
const Tools = require('../classes/Tools')
const catalog = require('../config/records')
const ranks = require('../consts/ranks')

const ids = { a: '123456789012345678', b: '223456789012345678', hidden: '323456789012345678', low: '423456789012345678' }
const reward = ranks[0].roles[0]
function fixture() {
    const { today, month } = periodContext()
    return {
        settings: {
            enabled: true, gain: { min: 20, max: 40, time: 60 }, curve: { 1: 100 }, rounding: 1, maxLevel: 20,
            leaderboard: { disabled: false, private: false, minLevel: 0, maxEntries: 0, hideRoles: false },
            rewards: [{ id: reward.id, level: 2 }],
            multipliers: { roles: [{ id: 'public-role', boost: 2 }], rolePriority: 'largest', channels: [{ id: 'private-channel', boost: 5 }], channelStacking: 'multiply' },
            hideMultipliers: false, dropRoles: [{ id: 'private-staff-role' }], levelUp: { message: 'private-message' },
        },
        info: { dailyMessagesPeriod: today, monthlyMessagesPeriod: month },
        users: {
            [ids.a]: { xp: 500, messages: 10, monthlyXP: 20, dailyXP: 5, monthlyMessages: 2, dailyMessages: 1, dailyPeriod: today, monthlyPeriod: month,
                voiceMinutes: 60, reactionsSent: 8, reactionsReceived: 3, coinsMax: 50, coins: 999, channels: { 'private-channel': 5 }, cooldown: 12345,
                records: { 'messages:10': true, 'secret_word:1': true, 'orphan:999': true }, tenureSinceOverride: 100 },
            [ids.b]: { xp: 400, messages: 30, monthlyXP: 999, dailyXP: 999, monthlyMessages: 900, dailyMessages: 900, dailyPeriod: '2000-01-01', monthlyPeriod: '2000-01', streak: 3 },
            [ids.hidden]: { xp: 900, messages: 900, hidden: true },
            [ids.low]: { xp: 100, messages: 50 },
            '523456789012345678': { xp: 0, messages: 9999 },
        },
        drops: { secret: 'private-drop-code' },
    }
}

async function serverFixture(t, overrides = {}) {
    const state = { data: fixture(), updatedAt: Date.parse('2026-12-13T10:00:00Z'), reads: 0, directoryReads: 0 }
    const app = express()
    app.use(compression()) // Same response compression as the production app.
    const data = registerPublicResources(app, {
        tools: Tools.global,
        getSnapshot: async () => { state.reads++; return state },
        getDirectory: async requested => {
            state.directoryReads++
            assert.ok(requested.length <= 25)
            return {
                roles: [{ id: reward.id, name: reward.name }, { id: 'public-role', name: 'Booster' }],
                members: requested.filter(id => id !== ids.low).map(id => ({ id, username: id === ids.a ? 'ana' : 'bea', displayName: 'Nombre público', nickname: id === ids.a ? 'Ana\n<script>test</script>' : null, roles: ['private-staff-role'], topRole: 'private-role', isOwner: true })),
                server: { owner: ids.a },
            }
        },
        ...overrides,
    })
    const publicHtml = createPublicHtml(data)
    app.get(['/', '/clasificacion', '/rango', '/recompensas', '/niveles', '/records'], async (req, res) => {
        const html = readFileSync(require.resolve('../app/html/' + (req.path === '/' ? 'home' : 'leaderboard') + '.html'), 'utf8')
        res.set('Cache-Control', 'no-store').type('html').send(await publicHtml(withPageMeta(html, req.path), req.path, req.query))
    })
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => { server.closeAllConnections(); server.close() })
    const origin = 'http://127.0.0.1:' + server.address().port
    return { state, get: (path, options) => fetch(origin + path, options) }
}

function assertNoSecrets(body) {
    assert.doesNotMatch(body, /private-channel|private-staff-role|private-message|private-drop-code|tenureSinceOverride|access_token|cooldown"|"coins"|"topRole"|"isOwner"|"channels"/)
    for (const { record } of catalog.hiddenRecords()) {
        assert.ok(!body.includes(record.id), 'hidden ID: ' + record.id)
        for (const tier of record.tiers) assert.ok(!body.includes(tier.desc), 'hidden condition')
    }
}

const readableHtml = html => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')

test('initial home and classification HTML contain actual public data without executing JavaScript', async t => {
    const { get } = await serverFixture(t)
    for (const path of ['/', '/clasificacion', '/clasificacion?utm_source=chatgpt.com']) {
        const response = await get(path)
        assert.equal(response.status, 200)
        assert.equal(response.headers.get('cache-control'), 'no-store')
        const html = readableHtml(await response.text())
        assert.match(html, /Ana/)
        assert.match(html, /500 XP/)
        assert.ok(!html.includes(ids.hidden))
        assert.doesNotMatch(html, /¡Nadie en este servidor tiene XP todavía!|Usuario de ejemplo|DEMO|Zafiro|¡Este servidor no tiene roles de recompensa!|¡Aún no tienes XP!|window\.__HOME_TOP__/)
        assert.match(html, /ai\/leaderboard.txt\?sort=xp/)
    }
})

test('server HTML shows the requested Pokémon ranking and safely escapes names', async t => {
    const { get, state } = await serverFixture(t)
    state.data.users[ids.a].pokemonCaught = 7
    state.data.users[ids.b].pokemonCaught = 30
    const html = readableHtml(await (await get('/clasificacion?sort=pokemonCaught&utm_source=chatgpt.com')).text())
    assert.match(html, /#1: Nombre público — 30 Pokémon capturados/)
    assert.match(html, /7 Pokémon capturados/)
    assert.ok(html.indexOf('30 Pokémon capturados') < html.indexOf('7 Pokémon capturados'))
    assert.match(html, /ai\/leaderboard.txt\?sort=pokemonCaught&amp;limit=10/)
    assert.match(html, /&lt;script/)
    assert.doesNotMatch(html, /<script/)
    assertNoSecrets(html.match(/<section id="publicData"[\s\S]*?<\/section>/)[0])
})

test('HTML is bounded, follows public limits and never includes hidden members, even with admin cookies', async t => {
    const { get, state } = await serverFixture(t)
    for (let i = 0; i < 30; i++) state.data.users['8' + String(i).padStart(17, '0')] = { xp: 10 + i }
    const home = readableHtml(await (await get('/')).text())
    assert.equal((home.match(/class="pos-\d+"/g) || []).length, 5)
    const classification = readableHtml(await (await get('/clasificacion')).text())
    assert.equal((classification.match(/Ficha: /g) || []).length, 10)
    state.data.settings.leaderboard.minLevel = 2
    state.data.settings.leaderboard.maxEntries = 1
    for (const path of ['/', '/clasificacion']) {
        const html = readableHtml(await (await get(path, { headers: { Cookie: 'polaris=admin-session' } })).text())
        assert.match(html, /500 XP/)
        assert.doesNotMatch(html, /400 XP|100 XP/)
        assert.ok(!html.includes(ids.hidden))
    }
})

test('private and unavailable HTML never claims the server is empty or reuses a previous public snapshot', async t => {
    const { get, state } = await serverFixture(t)
    assert.match(readableHtml(await (await get('/clasificacion')).text()), /500 XP/)
    state.data.settings.leaderboard.private = true
    for (const path of ['/', '/clasificacion']) {
        const html = readableHtml(await (await get(path)).text())
        assert.match(html, /no está disponible públicamente/)
        assert.doesNotMatch(html, /500 XP|400 XP|no hay entradas|tiene XP todavía/)
    }
    const failing = await serverFixture(t, { getSnapshot: async () => { throw Error('mongodb://secret') } })
    for (const path of ['/', '/clasificacion']) {
        const html = readableHtml(await (await failing.get(path)).text())
        assert.match(html, /No se pudo consultar la clasificación/)
        assert.doesNotMatch(html, /mongodb:|500 XP|No hay entradas|Nadie en este servidor/)
    }
})

test('empty public rankings and personal pages expose helpful links without invented member data', async t => {
    const { get, state } = await serverFixture(t)
    state.data.users = {}
    for (const path of ['/', '/clasificacion']) {
        const html = readableHtml(await (await get(path)).text())
        assert.match(html, /No hay entradas públicas|No hay resultados públicos/)
        assert.doesNotMatch(html, /500 XP|Usuario de ejemplo/)
    }
    for (const path of ['/rango', '/recompensas', '/niveles', '/records']) {
        const html = readableHtml(await (await get(path)).text())
        assert.match(html, /ai\/ranks.txt/)
        assert.match(html, /llms-full.txt/)
        assert.doesNotMatch(html, /Usuario de ejemplo|DEMO|Zafiro|¡Este servidor no tiene roles de recompensa!|¡Aún no tienes XP!/)
    }
})

test('the interactive preview still mounts the same card and inline browser scripts remain valid', () => {
    for (const name of ['home', 'leaderboard']) {
        const html = readFileSync(require.resolve('../app/html/' + name + '.html'), 'utf8')
        for (const [, attributes, source] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
            if (!attributes.includes('application/json') && !attributes.includes('application/ld+json')) new vm.Script(source)
        }
        if (name === 'leaderboard') {
            const source = html.slice(html.indexOf('<script>') + '<script>'.length, html.indexOf('// Discord y la web'))
            const nodes = Object.fromEntries(['noRankInfo', 'noRewardRoles', 'noXPYet', 'rankDemoMount', 'publicData'].map(id => [id, { setAttribute() {} }]))
            const context = { document: { getElementById: id => nodes[id] } }
            vm.runInNewContext(source, context)
            assert.equal(nodes.rankDemoMount.outerHTML, undefined, 'no invented member before the API succeeds')
            vm.runInNewContext('mountRankPreview()', context)
            assert.match(nodes.rankDemoMount.outerHTML, /class="lbBox rankDemo"/)
            assert.match(nodes.rankDemoMount.outerHTML, /Usuario de ejemplo/)
            assert.equal(nodes.noXPYet.textContent, undefined, 'no empty-state claim before the API succeeds')
        }
    }
})

test('llms documents are generated as UTF-8 text without JS, members or hidden conditions', async t => {
    const { get, state } = await serverFixture(t)
    const index = await get('/llms.txt')
    assert.match(index.headers.get('content-type'), /text\/plain; charset=utf-8/)
    assert.match(index.headers.get('cache-control'), /max-age=3600/)
    const body = await index.text()
    assert.match(body, /https:\/\/tscommunity.es\/llms.txt/)
    assert.match(body, /https:\/\/tscommunity.es\/llms-full.txt/)
    assert.equal(state.reads, 0, 'index must work without MongoDB or Discord')
    const full = await get('/llms-full.txt')
    assert.equal(full.status, 200)
    assert.equal(full.headers.get('cache-control'), 'no-store')
    const text = await full.text()
    assert.match(text, /20 y 40/)
    assert.ok(text.includes(`| ${reward.name} | 2 | 200 XP | ×1 |`))
    assert.match(text, /Booster: ×2/)
    assert.match(text, /\/rank/)
    assert.match(text, /Mensajes Máximos Mensuales/)
    assert.match(text, /Europe\/Madrid/)
    assertNoSecrets(text)
    assert.ok(!text.includes(ids.a), 'no member snapshots in documentation')
    assert.ok(!text.includes('<script'))
    assert.doesNotMatch(text, /MongoDB|Express|Cache-Control|reset lógico|Contrato de consultas|L\^|\/addxp|\/gestion|\/income|Permiso declarado/)
})

test('UTM tracking leaves every public TXT and JSON response and cache headers unchanged', async t => {
    const { get } = await serverFixture(t)
    const paths = [
        '/llms.txt', '/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json',
        '/ai/leaderboard.txt', '/ai/leaderboard.json',
        '/ai/leaderboard.txt?sort=pokemonCaught&page=1&limit=1',
        '/ai/leaderboard.json?sort=messages&page=2&limit=1',
        `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`,
    ]
    const tracking = [
        'utm_source=chatgpt.com',
        'utm_source=chatgpt.com&utm_medium=referral&utm_campaign=levels&utm_content=rank&utm_term=XP',
        'UTM_SOURCE=reader&utm_custom_tag=abc&utm_sort=messages&utm_page=100&utm_limit=25',
        'utm_source=first&utm_source=second&utm_content=',
    ]
    for (const path of paths) {
        const clean = await get(path)
        assert.equal(clean.status, 200, path)
        const body = await clean.text()
        for (const utm of tracking) {
            const tracked = await get(path + (path.includes('?') ? '&' : '?') + utm)
            assert.equal(tracked.status, 200, path + ' with ' + utm)
            assert.equal(await tracked.text(), body, 'same content: ' + path)
            for (const header of ['content-type', 'cache-control', 'etag', 'link', 'vary', 'x-robots-tag']) {
                assert.equal(tracked.headers.get(header), clean.headers.get(header), header + ': ' + path)
            }
        }
    }
})

test('UTM variants reuse the snapshot and Discord directory caches without changing their keys', async t => {
    const createSnapshotCache = require('../classes/LeaderboardCache')
    const createDirectory = require('../classes/PublicDirectory')
    const snapshotKeys = [], directoryContexts = []
    const cache = createSnapshotCache({ load: async key => { snapshotKeys.push(key); return fixture() } })
    const directory = createDirectory({ shard: { broadcastEval: async (_fn, { context }) => {
        directoryContexts.push(context)
        return [{ roles: [{ id: reward.id, name: reward.name }], members: context.members.map(id => ({ id, username: 'test' })) }]
    } } })
    const { get } = await serverFixture(t, {
        getSnapshot: async () => ({ data: await cache.get('guild', { fresh: true }), updatedAt: cache.peek('guild').at }),
        getDirectory: (members, roles) => directory('guild', members, roles),
    })
    const paths = ['/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.txt?limit=1', '/ai/leaderboard.json?limit=1', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]
    for (const path of paths) {
        const clean = await get(path)
        assert.equal(clean.status, 200)
        const body = await clean.text()
        const requests = directoryContexts.length
        for (const source of ['chatgpt.com', 'search', 'another-reader']) {
            const response = await get(path + (path.includes('?') ? '&' : '?') + 'utm_source=' + source)
            assert.equal(response.status, 200)
            assert.equal(await response.text(), body)
        }
        assert.equal(directoryContexts.length, requests, 'no additional Discord lookup for tracking variants')
    }
    assert.deepEqual(snapshotKeys, ['guild'], 'one shared database snapshot')
    assert.ok(!JSON.stringify(directoryContexts).includes('utm_'))
})

test('functional queries stay strict with UTM, including the llms index and structured tracking', async t => {
    const { get, state } = await serverFixture(t)
    const fixedPaths = ['/llms.txt', '/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]
    for (const path of fixedPaths) {
        for (const query of ['sort=xp', 'page=1', 'limit=1', 'expand=1', 'guild=123', 'sort=xp&sort=xp']) {
            for (const utm of ['', '&utm_source=chatgpt.com']) {
                assert.equal((await get(path + '?' + query + utm)).status, 400, path + query + utm)
            }
        }
    }
    for (const format of ['txt', 'json']) {
        for (const query of ['sort=invalid', 'sort=xp&sort=messages', 'sort=xp&sort=xp', 'page=1&page=2', 'limit=1&limit=1', 'sort[view]=xp', 'limit[]=1', 'limit=26', 'page=0', 'limit=1.5', 'fields=all', 'expand=1', 'utmSource=reader']) {
            assert.equal((await get(`/ai/leaderboard.${format}?utm_source=chatgpt.com&${query}`)).status, 400, query)
        }
    }
    for (const path of ['/llms.txt', '/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.txt', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]) {
        for (const query of ['utm_source[sort]=xp', 'utm_source[nested][limit]=25', 'utm_source[][sort]=xp', 'utm_=reader']) {
            assert.equal((await get(path + '?' + query)).status, 400, path + query)
        }
    }
    assert.equal(state.reads, 0, 'bad parameters are rejected before database access')
    assert.equal(state.directoryReads, 0)
})

test('tracking cannot bypass privacy, hidden records, missing members or pagination limits', async t => {
    const { get, state } = await serverFixture(t)
    for (const path of ['/llms.txt', '/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.txt', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]) {
        assertNoSecrets(await (await get(path + '?utm_source=chatgpt.com')).text())
    }
    for (const id of [ids.hidden, '999999999999999999']) {
        for (const format of ['txt', 'json']) assert.equal((await get(`/ai/members/${id}.${format}?utm_source=chatgpt.com`)).status, 404)
    }
    state.data.settings.leaderboard.minLevel = 2
    state.data.settings.leaderboard.maxEntries = 1
    const limited = await (await get('/ai/leaderboard.json?utm_source=chatgpt.com&limit=25')).json()
    assert.deepEqual(limited.members.map(member => member.id), [ids.a])
    assert.equal((await get(`/ai/members/${ids.b}.json?utm_source=chatgpt.com`)).status, 404)
    state.data.settings.leaderboard.private = true
    for (const path of ['/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.txt', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]) {
        const response = await get(path + '?utm_source=chatgpt.com')
        assert.equal(response.status, 403)
        assert.equal(response.headers.get('cache-control'), 'no-store')
    }
    assert.equal((await get('/llms.txt?utm_source=chatgpt.com')).status, 200)
})

test('web readers can GET and HEAD UTF-8 and compressed resources without cookies or redirects', async t => {
    const { get } = await serverFixture(t)
    for (const path of ['/llms.txt', '/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.txt', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`, `/ai/members/${ids.a}.json`]) {
        for (const utm of ['', '?utm_source=chatgpt.com']) {
            const response = await get(path + utm, { redirect: 'manual', headers: { Accept: 'text/plain, application/json, */*', 'User-Agent': 'web-reader-regression', 'Accept-Encoding': 'gzip' } })
            assert.equal(response.status, 200)
            assert.equal(response.headers.get('location'), null)
            assert.equal(response.headers.get('set-cookie'), null)
            assert.match(response.headers.get('content-type'), path.endsWith('.json') ? /application\/json; charset=utf-8/ : /text\/plain; charset=utf-8/)
            const body = await response.text()
            if (path === '/llms-full.txt') {
                assert.equal(response.headers.get('content-encoding'), 'gzip')
                assert.match(body, /Guía para miembros/)
            }
            const head = await get(path + utm, { method: 'HEAD', redirect: 'manual' })
            assert.equal(head.status, 200)
            assert.equal(await head.text(), '')
            for (const header of ['content-type', 'cache-control', 'etag', 'link']) assert.equal(head.headers.get(header), response.headers.get(header))
        }
    }
})

test('member questions point to every specific live top rather than a generic ranking', async t => {
    const { get } = await serverFixture(t)
    const index = await (await get('/llms.txt')).text()
    const linkedMetrics = [...index.matchAll(/leaderboard\.txt\?sort=(\w+)&page=1&limit=10/g)].map(match => match[1])
    assert.deepEqual(new Set(linkedMetrics), new Set(Object.keys(TOP_VIEWS)))
    assert.match(index, /¿Quién ha capturado más Pokémon en Pokétwo\?\]\(https:\/\/niveles.tscommunity.es\/ai\/leaderboard.txt\?sort=pokemonCaught/)
    assert.match(index, /¿Qué rangos dan multiplicador/)
    assert.match(index, /https:\/\/niveles.tscommunity.es\/ai\/ranks.txt/)
    const full = await (await get('/llms-full.txt')).text()
    assert.match(full, /cuánto.*falta|Cuánto.*falta/)
    assert.match(full, /no es el saldo actual/)
})

test('Pokémon answers use capture ranking and natural units, independently of XP', async t => {
    const { get, state } = await serverFixture(t)
    state.data.users[ids.a].pokemonCaught = 7
    state.data.users[ids.b].pokemonCaught = 30
    const ranked = await (await get('/ai/leaderboard.json?sort=pokemonCaught&limit=1')).json()
    assert.equal(ranked.members[0].id, ids.b)
    assert.equal(ranked.members[0].value, 30)
    const text = await (await get('/ai/leaderboard.txt?sort=pokemonCaught&limit=1')).text()
    assert.match(text, /#1: Nombre público — 30 Pokémon capturados/)
    assert.match(text, /Top de Pokémon capturados en Pokétwo de TS Community Brawl/)
    const member = await (await get(`/ai/members/${ids.b}.txt`)).text()
    assert.match(member, /Pokémon capturados en Pokétwo: 30 Pokémon capturados; posición 1/)
    assert.doesNotMatch(member, /- pokemonCaught|monthlyMessages|voiceMinutes|missing:/)
})

test('rank queries join requirements and actual role multipliers, excluding unrelated data', async t => {
    const { get, state } = await serverFixture(t)
    state.data.settings.multipliers.roles.push({ id: reward.id, boost: 1.5 })
    const response = await get('/ai/ranks.json')
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const result = await response.json()
    assert.deepEqual(result.rewards, [{ id: reward.id, name: reward.name, level: 2, xp: 200, multiplier: 1.5 }])
    assertNoSecrets(JSON.stringify(result))
    assert.equal(result.records, undefined)
    assert.equal(result.members, undefined)
    const text = await (await get('/ai/ranks.txt')).text()
    assert.ok(text.includes(`| ${reward.name} | 2 | 200 XP | ×1.5 |`))
    assert.ok(text.includes(`Rangos con bonificación de XP: ${reward.name} (×1.5)`))
    assert.match(text, /Booster: ×2/)
    assert.match(text, /no la bonificación final de una persona/)
    assertNoSecrets(text)
})

test('ranks without bonuses, with zero gain and with hidden multipliers are distinguished', async t => {
    const { get, state } = await serverFixture(t)
    let response = await (await get('/ai/ranks.json')).json()
    assert.equal(response.rewards[0].multiplier, 1)
    let text = await (await get('/ai/ranks.txt')).text()
    assert.match(text, /Ninguno de los rangos publicados tiene un multiplicador de rol superior a ×1/)
    state.data.settings.multipliers.roles.push({ id: reward.id, boost: 0 })
    response = await (await get('/ai/ranks.json')).json()
    assert.equal(response.rewards[0].multiplier, 0)
    text = await (await get('/ai/ranks.txt')).text()
    assert.ok(text.includes(`| ${reward.name} | 2 | 200 XP | ×0 |`))
    state.data.settings.hideMultipliers = true
    response = await (await get('/ai/ranks.json')).json()
    assert.equal(response.rewards[0].multiplier, null)
    assert.equal(response.multipliers, null)
    text = await (await get('/ai/ranks.txt')).text()
    assert.ok(text.includes(`| ${reward.name} | 2 | 200 XP | No publicado |`))
    assert.ok(!text.includes('Booster'))
})

test('bounded JSON and text rankings share ordering, positions, units and pagination', async t => {
    const { get } = await serverFixture(t)
    const response = await get('/ai/leaderboard.json?sort=messages&page=1&limit=2', { headers: { Cookie: 'polaris=admin-session' } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    const result = await response.json()
    assert.deepEqual(result.members.map(member => member.id), [ids.low, ids.b])
    assert.deepEqual(result.members.map(member => member.value), [50, 30])
    assert.equal(result.members[0].missing, true)
    assert.equal(result.pageCount, 2)
    const next = await (await get('/ai/leaderboard.json?sort=messages&page=2&limit=2')).json()
    assert.deepEqual(next.members.map(member => member.id), [ids.a])
    assert.equal(next.members[0].rank, 3)
    assert.equal(next.members[0].rankName, reward.name)
    assertNoSecrets(JSON.stringify(result))
    const textResponse = await get('/ai/leaderboard.txt?sort=messages&page=1&limit=2')
    assert.match(textResponse.headers.get('content-type'), /text\/plain/)
    const text = await textResponse.text()
    assert.match(text, /Siguiente: https:\/\/niveles.tscommunity.es\/ai\/leaderboard.txt\?sort=messages&page=2&limit=2/)
    assert.ok(text.includes(ids.low))
    assert.ok(!text.includes(ids.hidden))
})

test('individual statistics expose only public counters and records, with logical resets', async t => {
    const { get } = await serverFixture(t)
    const a = await (await get(`/ai/members/${ids.a}.json`)).json()
    assert.equal(a.member.level, 5)
    assert.equal(a.member.rank, 1)
    assert.equal(a.stats.messages.rank, 3)
    assert.equal(a.stats.monthly.value, 20)
    assert.equal(a.stats.daily.value, 5)
    assert.equal(a.progress.nextLevel.xpRemaining, 100)
    assert.equal(a.records.completed, 1)
    assert.equal(a.records.total, catalog.countTiers(catalog.visibleRecords()))
    assert.deepEqual(Object.keys(a.stats), Object.keys(TOP_VIEWS))
    assertNoSecrets(JSON.stringify(a))
    const b = await (await get(`/ai/members/${ids.b}.json`)).json()
    for (const key of ['monthly', 'daily', 'monthlyMessages', 'dailyMessages']) assert.equal(b.stats[key].value, 0)
    const text = await (await get(`/ai/members/${ids.a}.txt`)).text()
    assert.match(text, /XP total: 500/)
    assert.match(text, /Nivel: 5/)
    assert.ok(!text.includes('<script>'))
    assert.ok(text.includes('Ana \\<script\\>'))
    assertNoSecrets(text)
})

test('all metrics reuse web ranking semantics including XP tie breaks and zero values', async t => {
    const { get, state } = await serverFixture(t)
    for (const sort of Object.keys(TOP_VIEWS)) {
        const response = await get('/ai/leaderboard.json?sort=' + sort)
        assert.equal(response.status, 200)
        const result = await response.json()
        const expected = rankedRows(state.data, sort)
        assert.deepEqual(result.members.map(member => [member.id, member.rank, member.value]), expected.map(row => [row.id, row.rank, row.statValue]))
    }
})

test('precomputed period XP values match bot helpers for current, stale and legacy counters', () => {
    const current = periodContext()
    for (const info of [undefined, {}, { dailyMessagesPeriod: current.today, monthlyMessagesPeriod: current.month }]) {
        for (const markers of [{}, { dailyPeriod: current.today, monthlyPeriod: current.month }, { dailyPeriod: '2000-01-01', monthlyPeriod: '2000-01' }]) {
            const user = { dailyXP: 123, monthlyXP: 456, ...markers }
            const context = { ...current, info }
            assert.equal(TOP_VIEWS.daily.get(user, context), Tools.global.getDailyXP(user, info))
            assert.equal(TOP_VIEWS.monthly.get(user, context), Tools.global.getMonthlyXP(user, info))
        }
    }
})

test('minimum level and maximum entries apply even to direct member lookups', async t => {
    const { get, state } = await serverFixture(t)
    state.data.settings.leaderboard.minLevel = 2
    state.data.settings.leaderboard.maxEntries = 1
    const result = await (await get('/ai/leaderboard.json')).json()
    assert.deepEqual(result.members.map(member => member.id), [ids.a])
    assert.equal((await get(`/ai/members/${ids.b}.json`)).status, 404)
    assert.equal((await get(`/ai/members/${ids.low}.json`)).status, 404)
    const stats = await (await get(`/ai/members/${ids.a}.json`)).json()
    assert.equal(stats.stats.messages.rank, null, 'outside public limit in messages')
    const messages = await (await get('/ai/leaderboard.json?sort=messages')).json()
    assert.equal(messages.members[0].rank, 2, 'rank assigned before minimum level filter, as in web')
})

test('hidden and absent members return the same public error without Discord lookups', async t => {
    const { get, state } = await serverFixture(t)
    const hidden = await get(`/ai/members/${ids.hidden}.json`)
    const absent = await get('/ai/members/999999999999999999.json')
    assert.equal(hidden.status, 404)
    assert.equal(absent.status, 404)
    assert.deepEqual(await hidden.json(), await absent.json())
    assert.equal(state.directoryReads, 0)
})

test('disabled XP, disabled leaderboards and private leaderboards block every data resource even with a cookie', async t => {
    const { get, state } = await serverFixture(t)
    for (const mode of ['xp', 'disabled', 'private']) {
        state.data = fixture()
        if (mode === 'xp') state.data.settings.enabled = false
        else state.data.settings.leaderboard[mode] = true
        for (const path of ['/llms-full.txt', '/ai/ranks.txt', '/ai/ranks.json', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`]) {
            const response = await get(path, { headers: { Cookie: 'polaris=admin-session' } })
            assert.equal(response.status, 403, mode + path)
            assert.equal(response.headers.get('cache-control'), 'no-store')
            assert.ok(!(await response.text()).includes(ids.a))
        }
        assert.equal((await get('/llms.txt')).status, 200)
    }
    assert.equal(state.directoryReads, 0)
})

test('public settings honor hideMultipliers and hideRoles everywhere', async t => {
    const { get, state } = await serverFixture(t)
    state.data.settings.hideMultipliers = true
    state.data.settings.leaderboard.hideRoles = true
    const full = await (await get('/llms-full.txt')).text()
    assert.ok(!full.includes('Booster'))
    assert.ok(!full.includes(reward.name))
    const member = await (await get(`/ai/members/${ids.a}.json`)).json()
    assert.equal(member.member.rankName, null)
    assert.equal(member.progress.nextRank, null)
    const ranks = await (await get('/ai/ranks.json')).json()
    assert.deepEqual(ranks.rewards, [])
    assert.equal(ranks.multipliers, null)
    assert.ok(!(await (await get('/ai/ranks.txt')).text()).includes(reward.name))
})

test('invalid inputs never trigger database or Discord work; no expansion parameters', async t => {
    const { get, state } = await serverFixture(t)
    const queries = ['limit=26', 'limit=0', 'limit=-1', 'limit=1.5', 'limit=25junk', 'limit=1&limit=2', 'page=0', 'page=9007199254740992', 'page=1e2', 'sort=constructor', 'sort=__proto__', 'sort[x]=xp', 'expand=1', 'guild=123', 'user=' + ids.hidden, 'format=everything']
    for (const query of queries) assert.equal((await get('/ai/leaderboard.json?' + query)).status, 400, query)
    for (const id of ['abc', '123', '123456789012345678901234567890123', '%3Cscript%3E']) assert.equal((await get(`/ai/members/${id}.json`)).status, 400)
    assert.equal((await get(`/ai/members/${ids.a}.json?fields=all`)).status, 400)
    assert.equal((await get('/llms-full.txt?expand=1')).status, 400)
    assert.equal((await get('/ai/ranks.json?guild=123')).status, 400)
    assert.equal(state.reads, 0)
    assert.equal(state.directoryReads, 0)
    assert.equal((await get('/ai/leaderboard.json', { method: 'POST' })).status, 405)
})

test('empty pages, largest permitted page, HEAD and UTF-8 responses work without JS', async t => {
    const { get } = await serverFixture(t)
    const response = await get('/ai/leaderboard.json?page=1000000&limit=25')
    assert.deepEqual((await response.json()).members, [])
    const head = await get('/llms.txt', { method: 'HEAD' })
    assert.equal(head.status, 200)
    assert.equal(await head.text(), '')
    assert.match(head.headers.get('content-type'), /utf-8/)
})

test('dependency failures return generic uncacheable 503 errors, never internal details', async t => {
    for (const overrides of [
        { getSnapshot: async () => { throw Error('mongodb://username:secret@host') } },
        { getSnapshot: async () => ({ data: null }) },
        { getDirectory: async () => { throw Error('discord private token') } },
        { getDirectory: async () => null },
    ]) {
        const { get } = await serverFixture(t, overrides)
        for (const path of ['/llms-full.txt', '/ai/ranks.txt', '/ai/leaderboard.json', `/ai/members/${ids.a}.txt`]) {
            const response = await get(path)
            assert.equal(response.status, 503)
            assert.equal(response.headers.get('retry-after'), '30')
            assert.equal(response.headers.get('cache-control'), 'no-store')
            assert.doesNotMatch(await response.text(), /mongodb:|secret@|private token/)
        }
        assert.equal((await get('/llms.txt')).status, 200)
    }
})

test('web record projection hides locked conditions and preserves public progress and own unlocks', () => {
    const projected = webRecords({ 'secret_word:1': true })
    for (const category of projected) {
        for (const record of category.records) {
            if (!category.hidden) {
                const original = catalog.visibleRecords().find(item => item.record.id === record.id).record
                assert.equal(record.mechanic.type, original.mechanic.type)
            } else {
                assert.equal(record.mechanic, undefined)
                for (const tier of record.tiers) {
                    if (record.id === 'secret_word') assert.equal(tier.desc, catalog.hiddenRecords().find(item => item.record.id === record.id).record.tiers[0].desc)
                    else assert.equal(tier.desc, 'Un secreto aún por descubrir.')
                }
            }
        }
    }
    const anonymous = JSON.stringify(webRecords())
    for (const { record } of catalog.hiddenRecords()) for (const tier of record.tiers) assert.ok(!anonymous.includes(tier.desc))
    assertNoSecrets(JSON.stringify(publicRecords()))
})
