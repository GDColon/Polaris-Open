const { test } = require('node:test')
const assert = require('node:assert/strict')
const Drops = require('../classes/Drops')
const Staff = require('../classes/DropStaff')
const command = require('../commands/slash/drops')

const pending = () => {
    let resolve
    const promise = new Promise(done => { resolve = done })
    return { promise, resolve }
}
const flush = () => new Promise(resolve => setImmediate(resolve))

function interaction(id, { button = false, values = [] } = {}) {
    const events = []
    const i = {
        customId: id, user: { id: '123456789' }, guildId: Drops.MAIN_GUILD_ID,
        values, deferred: false, replied: false, events,
        isButton: () => button,
        isStringSelectMenu: () => !button,
        isUserSelectMenu: () => false,
        deferUpdate: async () => { assert.equal(i.replied || i.deferred, false); i.deferred = true; events.push(['defer']) },
        showModal: async modal => { assert.equal(i.replied || i.deferred, false); i.replied = true; events.push(['modal', modal.toJSON()]) },
        update: async () => { throw new Error('Already acknowledged: use editReply') },
        editReply: async data => { assert.equal(i.deferred, true); events.push(['edit', data]) },
        reply: async data => { assert.equal(i.replied || i.deferred, false); i.replied = true; events.push(['reply', data]) },
        followUp: async data => { assert.equal(i.replied || i.deferred, true); events.push(['followUp', data]) },
    }
    return i
}

async function wizard(t, guard = async () => true) {
    t.mock.method(Staff, 'guard', guard)
    t.mock.method(Drops, 'boatEnabled', () => true)
    t.mock.method(Drops, 'fetchBoatStore', async () => [{ id: 'item', name: 'Premio', is_inventory: true }])
    const handlers = {}
    const writes = []
    const collector = { on: (name, handler) => { handlers[name] = handler }, stop: () => {} }
    const int = {
        user: { id: '123456789' }, guild: { id: Drops.MAIN_GUILD_ID },
        options: { get: () => null, getInteger: () => null },
        editReply: async () => ({ createMessageComponentCollector: () => collector }),
    }
    const client = { db: {
        fetch: () => ({ exec: async () => ({ drops: {}, settings: {} }) }),
        update: (g, data) => ({ exec: async () => writes.push(data) }),
    } }
    await command.runCreate(client, int, { commafy: String }, {})
    return { collect: i => handlers.collect(i), writes }
}

test('opening the quantity modal precedes permission I/O, and its submission is acknowledged before the check', async t => {
    const permission = pending()
    const checks = []
    const w = await wizard(t, async i => {
        assert.equal(i.deferred, true, 'permission check starts only after acknowledging submission')
        checks.push(i)
        return permission.promise
    })
    const submitted = interaction('dropw:qty:item')
    submitted.fields = { getTextInputValue: () => '2' }
    const submit = pending()
    const select = interaction(command.MK.ITEM, { values: ['item'] })
    select.awaitModalSubmit = () => submit.promise
    const processing = w.collect(select)
    assert.equal(select.events[0][0], 'modal', 'the select opens the form immediately')
    assert.deepEqual(checks, [], 'no external permission request delays showModal')
    submit.resolve(submitted)
    await flush()
    assert.deepEqual(submitted.events.map(e => e[0]), ['defer'])
    assert.deepEqual(checks, [submitted])
    permission.resolve(true)
    await processing
    assert.deepEqual(submitted.events.map(e => e[0]), ['defer', 'edit'])
    assert.match(JSON.stringify(submitted.events[1][1]), /Premio/)
    assert.deepEqual(w.writes, [], 'changing a draft never creates the drop')
})

test('ordinary selections are acknowledged before a slow permission lookup', async t => {
    const permission = pending()
    const w = await wizard(t, async i => {
        assert.equal(i.deferred, true)
        return permission.promise
    })
    const select = interaction(command.MK.MENU, { values: ['item'] })
    const processing = w.collect(select)
    assert.deepEqual(select.events.map(e => e[0]), ['defer'])
    permission.resolve(true)
    await processing
    assert.deepEqual(select.events.map(e => e[0]), ['defer', 'edit'])
})

test('losing staff access while the form is open prevents all draft changes', async t => {
    const w = await wizard(t, async i => {
        assert.equal(i.deferred, true)
        await i.followUp({ content: 'Permiso insuficiente' })
        return false
    })
    const submitted = interaction('dropw:qty:item')
    submitted.fields = { getTextInputValue: () => { throw new Error('unauthorized draft access') } }
    const select = interaction(command.MK.ITEM, { values: ['item'] })
    select.awaitModalSubmit = async () => submitted
    await w.collect(select)
    assert.deepEqual(submitted.events.map(e => e[0]), ['defer', 'followUp'])
    assert.deepEqual(w.writes, [])
})

test('a stale item selection receives an error instead of silently timing out', async t => {
    const w = await wizard(t)
    const select = interaction(command.MK.ITEM, { values: ['missing-item'] })
    await w.collect(select)
    assert.equal(select.events[0][0], 'reply')
    assert.match(select.events[0][1].content, /ya no está disponible/)
})

test('invalid quantity errors follow up after acknowledging the modal submission', async t => {
    const w = await wizard(t)
    const submitted = interaction('dropw:qty:item')
    submitted.fields = { getTextInputValue: () => '0' }
    const select = interaction(command.MK.ITEM, { values: ['item'] })
    select.awaitModalSubmit = async () => submitted
    await w.collect(select)
    assert.deepEqual(submitted.events.map(e => e[0]), ['defer', 'followUp'])
    assert.match(submitted.events[1][1].content, /entre 1 y 100/)
})

test('Staff.guard uses a follow-up when a denied interaction has already been acknowledged', async t => {
    const previous = process.env.STAFF_DROP_POLICY_ENABLED
    process.env.STAFF_DROP_POLICY_ENABLED = '0'
    t.after(() => {
        if (previous === undefined) delete process.env.STAFF_DROP_POLICY_ENABLED
        else process.env.STAFF_DROP_POLICY_ENABLED = previous
    })
    const i = interaction('denied')
    i.guild = { id: Drops.MAIN_GUILD_ID, members: { fetch: async () => ({ roles: { cache: new Set() } }) } }
    await i.deferUpdate()
    assert.equal(await Staff.guard(i), false)
    assert.deepEqual(i.events.map(e => e[0]), ['defer', 'followUp'])
    assert.equal(i.events[1][1].ephemeral, true)
})
