const Drops = require('./Drops')
const Rewards = require('./ChristmasRewards')
const M = require('./ChristmasMissions')
const { guild, store, fmt } = M
const { siteURL } = require('../config.json')
const path = '/calendario-navideno'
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
        const { titulo: title, icono, rareza } = row
        const art = icono ?? rareza
        const allowed = icono == null ? ['rojo','verde','azul','morado','oro']
            : ['saco','arbol','inocentes','reloj','fuegos','estrella','corona']
        if (!title || !allowed.includes(art)) {
            throw Error('Casilla de Navidad incorrecta, día ' + (i + 1))
        }
        if (row.alternativa) throw Error('Usa tambien para el segundo objetivo obligatorio')
        const tasks = [row, row.tambien].filter(Boolean).map(M.objective)
        if (tasks.length === 2 && tasks[0].type === tasks[1].type) throw Error('Objetivos repetidos')
        if (tasks.some(t => t.type === 'regalos' && t.goal > i)) throw Error('No hay suficientes regalos anteriores')
        const prize = Rewards.parse(row, source.compensacion)
        return {
            id: i + 1, title, art, photo: row.foto !== false, tasks, open: start + i * dayMs,
            close: end, date: i < 8 ? (24 + i) + ' dic' : (i - 7) + ' ene',
            prize,
        }
    })
    if (days.filter(d => d.prize.joker).length > 1) throw Error('Solo se admite un comodín por calendario')
    return { enabled: source.activo === true, notify: source.avisos === true, channel, days, hour, end }
}
const current = (cfg, now) => cfg.days.filter(d => M.open(d, now)).at(-1)

// Only the selected objective is covered. Old receipts were granted only
// when one task was left and carry no usedTask field.
function applyJoker(day, joker) {
    if (joker?.usedOn !== day.id) return day
    const tasks = day.tasks.map(t => {
        if (joker.usedTask ? joker.usedTask !== t.type : t.value >= t.goal) return t
        return { ...t, value: t.goal, skipped: true }
    })
    return { ...day, tasks, skipped: true, ready: tasks.every(t => t.value >= t.goal) }
}

async function state(client, cfg, user, now = Date.now()) {
    const visible = cfg.days.filter(d => d.open <= now)
    const keys = visible.map(d => payKey(d.id, user))
    const [tracked, records] = await Promise.all([
        M.progress(client, visible, user),
        keys.length && user ? store(client).find({ _id: { $in: keys } }).toArray() : [],
    ])
    const joker = records.find(r => r.status === 'paid' && r.prize?.joker)
    const days = cfg.days.map(({ id, open, close, art, title, date }) => {
        // Only send public artwork and dates before unlock, even inside HTML templates.
        if (open > now) return { id, open, close, art, title, date, status: 'locked' }
        const day = applyJoker(tracked.find(d => d.id === id), joker)
        const record = records.find(r => r._id === payKey(id, user))
        let status = day.ready ? 'ready' : 'active'
        if (record?.status === 'paid') status = 'claimed'
        else if (record?.status === 'pending') status = 'pending'
        else if (close <= now) status = 'expired'
        const canSkip = !!joker && !joker.usedOn && status === 'active' && !day.prize.joker
        return { ...day, status, prize: art === 'inocentes' && status !== 'claimed' ? undefined : record?.prize || day.prize, canSkip,
            jokerUsed: !!record?.usedOn }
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

// The paid receipt is itself the single-use token. Do not mark the skipped
// task as completed in the activity logs, or count it towards other days.
async function useJoker(client, cfg, id, user, deps = {}) {
    const clock = deps.now || Date.now
    const day = cfg.days.find(d => d.id === id)
    if (!cfg.enabled || !day || !M.open(day, clock()) || day.prize.joker) return 'closed'
    if (!/^\d{17,20}$/.test(user) || !await (deps.member || member)(client, user)) return 'member'
    const stateDay = (await state(client, cfg, user, clock())).days[id - 1]
    if (!stateDay.canSkip || !M.open(day, clock())) return 'unavailable'
    const remaining = stateDay.tasks.filter(t => t.value < t.goal)
    const type = deps.task === undefined && remaining.length === 1 ? remaining[0].type : deps.task
    if (!remaining.some(t => t.type === type)) return 'unavailable'
    const used = await store(client).updateOne({ user, status: 'paid', 'prize.joker': true, usedOn: { $exists: false } },
        { $set: { usedOn: id, usedTask: type } })
    return used.modifiedCount ? 'updated' : 'unavailable'
}

async function claim(client, cfg, id, user, deps = {}) {
    const clock = deps.now || Date.now
    const day = cfg.days.find(d => d.id === id)
    if (!cfg.enabled || !day || !M.open(day, clock())) return 'closed'
    if (!/^\d{17,20}$/.test(user) || !await (deps.member || member)(client, user)) return 'member'
    const [tracked] = await M.progress(client, [day], user)
    const collection = store(client)
    if (!tracked.ready) {
        const token = await collection.findOne({ user, status: 'paid', 'prize.joker': true, usedOn: id })
        if (!applyJoker(tracked, token).ready) return 'mission'
    }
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

module.exports = { settings, current, claim, useJoker, state, member, guild, base, path, fmt, payKey }
