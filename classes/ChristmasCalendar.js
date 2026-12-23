const Drops = require('./Drops')
const Rewards = require('./ChristmasRewards')
const M = require('./ChristmasMissions')
const { guild, store, fmt } = M
const { siteURL } = require('../config.json')
const path = '/calendario-navidad'
const base = new URL(path, Drops.dropsBaseUrl(siteURL)).href
const payKey = (id, user) => 'pay:' + id + ':' + user
const dayMs = 86400000

function settings(source = require('../consts/navidad')) {
    const { hora: hour, dias, canal: channel } = source
    const end = Date.parse(source.cierre)
    const start = Date.parse('2026-12-24T' + hour + ':00+01:00')
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour) || !(start + 13 * dayMs < end) ||
        dias.length !== 14 || !/^\d{17,20}$/.test(channel)) throw Error('Revisa las fechas y el canal de Navidad')
    const days = dias.map((row, i) => {
        const { titulo: title, dibujo: art, especial } = row
        if (!title || !['rojo','verde','azul','rosa','oro','arbol','saco','inocentes','reloj','estrella','corona'].includes(art) ||
            especial && (!Number.isSafeInteger(especial.plazas) || especial.plazas <= 0 || especial.plazas > 10000)) {
            throw Error('Casilla de Navidad incorrecta, día ' + (i + 1))
        }
        const tasks = [row, row.alternativa].filter(Boolean).map(M.objective)
        if (tasks.length === 2 && tasks[0].type === tasks[1].type) throw Error('Objetivos repetidos')
        const prize = Rewards.parse(row, source.compensacion)
        return {
            id: i + 1, title, art, golden: row.dorado === true, tasks, open: start + i * dayMs,
            close: end, date: i < 8 ? (24 + i) + ' dic' : (i - 7) + ' ene',
            prize, special: especial && { limit: especial.plazas, prize: Rewards.parse(especial, source.compensacion) },
        }
    })
    return { enabled: source.activo === true, notify: source.avisos === true, channel, days, hour, end }
}
const current = (cfg, now) => cfg.days.filter(d => M.open(d, now)).at(-1)

async function state(client, cfg, user, now = Date.now()) {
    const visible = cfg.days.filter(d => d.open <= now)
    const keys = visible.flatMap(d => [payKey(d.id, user), ...(d.special ? [Rewards.pool(d.id)] : [])])
    const [tracked, records] = await Promise.all([
        M.progress(client, visible, user),
        keys.length && user ? store(client).find({ _id: { $in: keys } }).toArray() : [],
    ])
    const days = cfg.days.map(({ id, open, close, art, golden, date }) => {
        // Only send public artwork and dates before unlock, even inside HTML templates.
        if (open > now) return { id, open, close, art, golden, date, status: 'locked' }
        const day = tracked.find(d => d.id === id)
        const record = records.find(r => r._id === payKey(id, user))
        let status = day.ready ? 'ready' : 'active'
        if (record?.status === 'paid') status = 'claimed'
        else if (record?.status === 'pending') status = 'pending'
        else if (close <= now) status = 'expired'
        const special = day.special && !record ? { ...day.special } : undefined
        if (special && user) {
            const reserved = records.find(r => r._id === Rewards.pool(id))?.users.length || 0
            special.remaining = Math.max(0, special.limit - reserved)
        }
        return { ...day, status, prize: record?.prize || day.prize, special }
    })
    return { days, now, enabled: cfg.enabled, signedIn: !!user, hour: cfg.hour, end: cfg.end }
}

async function member(client, user) {
    const results = await client.shard.broadcastEval(async (c, data) => {
        const server = c.guilds.cache.get(data.guild)
        if (!server) return null
        try {
            const m = await server.members.fetch({ user: data.user, force: true })
            return !m.user.bot
        } catch (e) {
            if (e.code === 10007) return false
            throw e
        }
    }, { context: { guild, user } })
    if (!results.some(v => v !== null)) throw Error('Servidor no disponible')
    return results.includes(true)
}

async function claim(client, cfg, id, user, deps = {}) {
    const clock = deps.now || Date.now
    const day = cfg.days.find(d => d.id === id)
    if (!cfg.enabled || !day || !M.open(day, clock())) return 'closed'
    if (!/^\d{17,20}$/.test(user) || !await (deps.member || member)(client, user)) return 'member'
    const [tracked] = await M.progress(client, [day], user)
    if (!tracked.ready) return 'mission'
    const collection = store(client)
    const _id = payKey(id, user)
    if (!M.open(day, clock())) return 'closed'
    try {
        await collection.insertOne({ _id, day: id, user, status: 'pending', at: new Date(clock()) })
    } catch (e) {
        if (e.code !== 11000) throw e
        return (await collection.findOne({ _id }))?.status === 'paid' ? 'already' : 'pending'
    }
    return Rewards.deliver(client, collection, day, user, _id, deps)
}

module.exports = { settings, current, claim, state, member, guild, base, path, fmt, payKey }
