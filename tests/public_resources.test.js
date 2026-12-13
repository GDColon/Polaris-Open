const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const express = require('express')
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
    registerPublicResources(app, {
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
