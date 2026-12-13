const test = require('node:test')
const assert = require('node:assert/strict')
const createCache = require('../classes/LeaderboardCache')
const createDirectory = require('../classes/PublicDirectory')

test('snapshot cache coalesces cold and expired reads; fresh mode waits while the web keeps SWR', async () => {
    let now = 0, calls = 0, release
    const cache = createCache({ now: () => now, load: async () => { calls++; return new Promise(resolve => { release = resolve }) } })
    const first = cache.get('guild')
    const concurrent = cache.get('guild', { fresh: true })
    assert.equal(first, concurrent)
    await Promise.resolve()
    assert.equal(calls, 1)
    const original = { settings: { public: true } }
    release(original)
    assert.equal(await first, original)
    now = 59999
    assert.equal(await cache.get('guild', { fresh: true }), original)
    assert.equal(calls, 1)
    now = 60000
    const waiting = cache.get('guild', { fresh: true })
    const web = await cache.get('guild')
    assert.equal(web, original)
    assert.equal(calls, 2)
    const privateData = { settings: { public: false } }
    release(privateData)
    assert.equal(await waiting, privateData)
    assert.equal(cache.peek('guild').at, 60000)
})

test('expired failures never return stale snapshots to fresh callers and remain retryable', async () => {
    let now = 0, failing = false, calls = 0
    const original = { public: true }
    const cache = createCache({ now: () => now, onError() {}, load: async () => { calls++; if (failing) throw Error('database offline'); return original } })
    assert.equal(await cache.get('guild', { fresh: true }), original)
    now = 60001
    failing = true
    await assert.rejects(cache.get('guild', { fresh: true }), /database offline/)
    await assert.rejects(cache.get('guild', { fresh: true }), /database offline/)
    assert.equal(cache.peek('guild').at, 0, 'failures do not extend freshness')
    assert.equal(await cache.get('guild'), original, 'web preserves its existing background refresh behavior')
    await new Promise(resolve => setImmediate(resolve))
    failing = false
    assert.equal(await cache.get('guild', { fresh: true }), original)
    assert.ok(calls >= 4)
})

test('snapshot cache bounds settled guilds and isolates keys', async () => {
    const counts = {}
    const cache = createCache({ max: 2, load: async key => { counts[key] = (counts[key] || 0) + 1; return { key } } })
    for (const key of ['a', 'b', 'c']) assert.equal((await cache.get(key)).key, key)
    assert.equal(cache.peek('a'), undefined)
    assert.equal((await cache.get('a')).key, 'a')
    assert.equal(counts.a, 2)
})

test('directory batches share Discord work and isolate guilds, requested members and visible roles', async () => {
    const contexts = []
    const directory = createDirectory({ shard: { broadcastEval: async (_fn, { context }) => { contexts.push(context); return [null, { members: context.members.map(id => ({ id })), roles: context.importantRoles }] } } })
    const result = await Promise.all([directory('a', ['u'], ['role']), directory('a', ['u'], ['role'])])
    assert.equal(contexts.length, 1)
    assert.equal(result[0], result[1])
    await directory('b', ['u'], ['role'])
    await directory('a', ['v'], ['role'])
    await directory('a', ['u'], [])
    assert.equal(contexts.length, 4)
    assert.deepEqual(contexts[0], { guildID: 'a', members: ['u'], importantRoles: ['role'] })
})

test('directory shard failures are retryable and are not cached', async () => {
    let failing = true, calls = 0
    const directory = createDirectory({ shard: { broadcastEval: async () => { calls++; if (failing) throw Error('offline'); return [{ members: [], roles: [] }] } } })
    await assert.rejects(directory('a'), /offline/)
    failing = false
    assert.deepEqual(await directory('a'), { members: [], roles: [] })
    assert.equal(calls, 2)
})
