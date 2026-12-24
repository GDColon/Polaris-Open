const { CHANNELS } = require('../config/records')
const Drops = require('./Drops')
const guild = Drops.MAIN_GUILD_ID
const store = client => client.db.model.db.collection('christmas_2026')
const fmt = n => Number(n).toLocaleString('es-ES', { useGrouping: true })
const labels = {
    regalos: n => n === 1 ? 'Reclama un regalo de un día anterior' : `Reclama ${n} regalos de días anteriores`,
    mensajes: n => n === 1 ? 'Envía un mensaje' : `Envía ${n} mensajes`,
    canales: n => `Escribe en ${n} canales distintos`,
    reacciones: n => `Reacciona a ${n} mensajes distintos de otros miembros`,
    ahorro: n => `Aumenta tu saldo en ${fmt(n)} monedas`,
    saldo: n => `Alcanza ${fmt(n)} monedas entre efectivo y banco`,
    nova: n => 'Menciona a Nova Navideña o responde a uno de sus mensajes' + (n > 1 ? ` (${n} veces)` : ''),
    counting: n => `Añade ${n} números válidos al canal de contar`,
    pokemon: n => n === 1 ? 'Captura un Pokémon en el canal de Pokétwo' : `Captura ${n} Pokémon en el canal de Pokétwo`,
}
const channels = { nova: CHANNELS.iaChannelId, counting: CHANNELS.countingChannelId,
    pokemon: CHANNELS.poketwoChannelId, saldo: CHANNELS.economyChannelId }
function objective({ tipo: type, objetivo: goal }) {
    if (!Object.hasOwn(labels, type) || !Number.isSafeInteger(goal) || goal <= 0 ||
        (!['saldo', 'ahorro'].includes(type) && goal > 1000)) throw Error('Misión de Navidad no válida')
    return { type, goal, label: labels[type](goal), channel: channels[type] }
}
const key = (day, type, user) => `mission:${day.id}:${type}:${user}`
const open = (day, now) => day.open <= now && now < day.close

// Each open mission has its own counter. An event can advance older missions,
// but never a future one. No message bodies or pre-event records are copied.
async function track(client, cfg, event) {
    if (!cfg.enabled || event.guild !== guild || !event.user || !Number.isFinite(event.at)) return
    const writes = []
    for (const day of cfg.days) {
        if (!open(day, event.at)) continue
        const task = day.tasks.find(t => t.type === event.type || (event.type === 'saldo' && t.type === 'ahorro'))
        if (!task || task.type === 'regalos') continue
        const _id = key(day, task.type, event.user)
        let update
        if (event.type === 'saldo') {
            if (!Number.isSafeInteger(event.total) || event.total < 0) continue
            // A first sample establishes the baseline atomically, even on parallel checks.
            update = task.type === 'saldo' ? { $max: { peak: event.total } } : [
                { $set: { base: { $ifNull: ['$base', event.total] } } },
                { $set: { peak: { $max: [{ $ifNull: ['$peak', 0] }, { $subtract: [event.total, '$base'] }] } } },
            ]
        } else {
            if (!event.id) continue
            const ids = { $setUnion: [{ $ifNull: ['$ids', []] }, [String(event.id)]] }
            update = [{ $set: { ids: { $slice: [ids, task.goal] } } }]
        }
        const table = store(client)
        writes.push(table.updateOne({ _id }, update, { upsert: true }).catch(e => {
            if (e.code !== 11000) throw e
            return table.updateOne({ _id }, update)
        }))
    }
    await Promise.all(writes)
}

async function progress(client, days, user) {
    const keys = days.flatMap(d => d.tasks.map(t => key(d, t.type, user)))
    const rows = user ? await store(client).find({ _id: { $in: keys } }).toArray() : []
    const records = new Map(rows.map(r => [r._id, r]))
    // Read confirmed receipts only. This also runs when claiming a single day.
    const needsReceipts = days.some(d => d.tasks.some(t => t.type === 'regalos'))
    const receipts = user && needsReceipts ? await store(client)
        .find({ user, status: 'paid', day: { $gte: 1, $lt: Math.max(...days.map(d => d.id)) } })
        .project({ day: 1 }).toArray() : []
    return days.map(d => {
        const tasks = d.tasks.map(t => {
            if (t.type === 'regalos') {
                const count = new Set(receipts.filter(r => r.day < d.id).map(r => r.day)).size
                return { ...t, value: Math.min(t.goal, count) }
            }
            const r = records.get(key(d, t.type, user))
            if (t.type === 'ahorro') return { ...t, base: r?.base, value: Math.min(t.goal, r?.peak || 0) }
            return { ...t, value: Math.min(t.goal, r?.peak ?? r?.ids?.length ?? 0) }
        })
        return { ...d, tasks, ready: tasks.every(t => t.value >= t.goal) }
    })
}

// A balance can be checked on demand without waiting for /records to sync.
async function refresh(client, cfg, user, now, read = Drops.getBoatBalance) {
    if (!cfg.enabled || !cfg.days.some(d => open(d, now) && d.tasks.some(t => ['saldo', 'ahorro'].includes(t.type)))) return
    const balance = await read(guild, user)
    if (!balance || !['bank', 'cash', 'total'].some(k => Number.isFinite(balance[k]))) throw Error('Saldo no disponible')
    await track(client, cfg, { type: 'saldo', total: Drops.boatBalanceTotal(balance), user, guild, at: now })
}

function listen(client, cfg) {
    const save = event => track(client, cfg, event).catch(e => console.error('[navidad] Progreso', e.message))
    client.on('christmasRecord', save)
    client.on('messageCreate', msg => {
        if (msg.guild?.id !== guild || msg.system || msg.author.bot || msg.webhookId || /^[,./!]/.test(msg.content?.trim())) return
        const base = { guild: msg.guild.id, user: msg.author.id, at: msg.createdTimestamp }
        return Promise.all([
            save({ ...base, type: 'mensajes', id: msg.id }),
            save({ ...base, type: 'canales', id: msg.channelId }),
        ])
    })
    client.on('christmasReaction', (msg, user, at) => {
        const author = msg.author
        if (!author || author.bot || user.bot || author.id === user.id || msg.webhookId) return
        save({ guild: msg.guild.id, user: user.id, at, type: 'reacciones', id: msg.id })
    })
}
module.exports = { key, objective, track, progress, refresh, listen, guild, store, fmt, open }
