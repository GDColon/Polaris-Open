const Drops = require('./Drops')
const M = require('./ChristmasMissions')
const { guild, store, fmt } = M
const { siteURL } = require('../config.json')
const path = '/calendario-navidad'
const base = new URL(path, Drops.dropsBaseUrl(siteURL)).href
const payKey = (id, user) => 'pay:' + id + ':' + user
const dayMs = 86400000

function settings(source = require('../consts/navidad')) {
    const { hora: hour, dias, apertura, canal: channel } = source
    const end = Date.parse(source.cierre)
    const start = Date.parse('2026-12-24T' + hour + ':00+01:00')
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour) || !(start + 13 * dayMs < end) ||
        dias.length !== 13 || !/^\d{17,20}$/.test(channel)) throw Error('Revisa las fechas y el canal de Navidad')
    const code = apertura.codigo.trim().toUpperCase()
    if (code && !/^[A-Z0-9]{6,12}$/.test(code)) throw Error('Código del drop de Navidad incorrecto')
    const days = [apertura, ...dias].map((row, i) => {
        const { monedas: coins, titulo: title, dibujo: art } = row
        if (!Number.isSafeInteger(coins) || coins <= 0 || !title ||
            !['regalo','arbol','saco','inocentes','moneda','reloj','estrella','corona'].includes(art)) {
            throw Error('Casilla de Navidad incorrecta, día ' + (i + 1))
        }
        const tasks = i ? [row, row.alternativa].filter(Boolean).map(M.objective) : []
        if (tasks.length === 2 && tasks[0].type === tasks[1].type) throw Error('Objetivos repetidos')
        return {
            id: i + 1, coins, title, art, tasks, open: start + i * dayMs,
            close: i ? end : start + dayMs, date: i < 8 ? (24 + i) + ' dic' : (i - 7) + ' ene',
            ...(!i && { limit: apertura.plazas, link: code ? Drops.dropUrl(guild, code, siteURL)
                : `https://discord.com/channels/${guild}/${channel}` }),
        }
    })
    return { enabled: source.activo === true, notify: source.avisos === true, channel, days, hour, end }
}
const current = (cfg, now) => cfg.days.filter(d => M.open(d, now)).at(-1)

async function state(client, cfg, user, now = Date.now()) {
    const keys = cfg.days.slice(1).map(d => payKey(d.id, user))
    const [tracked, records] = await Promise.all([
        M.progress(client, cfg.days, user),
        user ? store(client).find({ _id: { $in: keys } }).toArray() : [],
    ])
    const days = tracked.map(day => {
        const record = records.find(r => r.day === day.id)
        let status = day.ready ? 'ready' : 'active'
        if (record?.status === 'paid') status = 'claimed'
        else if (record?.status === 'pending') status = 'pending'
        else if (day.open > now) status = 'locked'
        else if (day.close <= now) status = 'expired'
        else if (day.link) status = 'drop'
        return { ...day, status, coins: record?.coins ?? day.coins }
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
    // The opening day is only a link to a regular /drops pack.
    if (!cfg.enabled || !day || day.link || !M.open(day, clock())) return 'closed'
    if (!/^\d{17,20}$/.test(user) || !await (deps.member || member)(client, user)) return 'member'
    if (!Drops.boatEnabled() && !deps.pay) return 'offline'
    const [tracked] = await M.progress(client, [day], user)
    if (!tracked.ready) return 'mission'
    const collection = store(client)
    const _id = payKey(id, user)
    if (!M.open(day, clock())) return 'closed'
    try {
        await collection.insertOne({ _id, day: id, user, coins: day.coins, status: 'pending', at: new Date(clock()) })
    } catch (e) {
        if (e.code !== 11000) throw e
        return (await collection.findOne({ _id }))?.status === 'paid' ? 'already' : 'pending'
    }
    try {
        await (deps.pay || Drops.addBoatCoins)(guild, user, day.coins, 'Navidad 2026 · ' + _id)
    } catch (error) {
        if (/^boat-(400|401|403|404|429|disabled)$/.test(error.message)) {
            await collection.deleteOne({ _id, status: 'pending' })
            return 'offline'
        }
        console.error('[navidad] Revisar ingreso', _id, error.message)
        return 'pending'
    }
    // Never remove the reservation after a confirmed external credit.
    await collection.updateOne({ _id }, { $set: { status: 'paid' } })
    return 'paid'
}

module.exports = { settings, current, claim, state, member, guild, base, path, fmt }
