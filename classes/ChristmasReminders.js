const Calendar = require('./ChristmasCalendar')
const { describe } = require('./ChristmasRewards')
const { STAFF_ROLE_IDS } = require('../config/staff')
const M = require('./ChristmasMissions')
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js')

function buttons(day, claim = false) {
    const action = (id, label, style) => new ButtonBuilder().setStyle(style).setCustomId(`navidad26:${id}:${day.id}`).setLabel(label)
    const row = new ActionRowBuilder().addComponents(action('view', 'Ver mi misión', ButtonStyle.Primary))
    if (claim) row.addComponents(action('claim', 'Reclamar regalo', ButtonStyle.Success))
    return [row.addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Calendario').setURL(Calendar.base))]
}

function description(t) {
    return t.label + (t.channel ? ` en <#${t.channel}>` : '')
}

function message(day) {
    const task = day.tasks.map(description).join(' **o** ')
    return {
        content: `### 🎁 Calendario de Navidad · ${day.date}\n**${day.title}** · ¡Ya podéis abrir el regalo de hoy!\n\n🎯 ${task}.\n-# Podéis completar esta misión y las anteriores hasta <t:${day.close / 1000}:f>.`,
        components: buttons(day), allowedMentions: { parse: [] }, flags: MessageFlags.SuppressEmbeds,
        nonce: 'navidad2026-' + day.id, enforceNonce: true,
    }
}

async function interact(client, int, cfg = Calendar.settings(), deps = {}) {
    try {
        await int.deferReply({ flags: MessageFlags.Ephemeral })
        const [, action, id] = int.customId.split(':')
        const now = deps.now || Date.now
        const day = cfg.days.find(d => String(d.id) === id)
        if (!cfg.enabled || int.guildId !== Calendar.guild || !day || !M.open(day, now())) {
            return await int.editReply('Esta misión no está activa. Consulta el calendario para ver las disponibles.')
        }
        const user = int.user.id
        let warning = ''
        if (action === 'view' && day.tasks.some(t => t.type === 'saldo')) {
            try { await M.refresh(client, cfg, user, now(), deps.read) }
            catch { warning = '\nNo se ha podido actualizar el saldo. Se muestra el último progreso guardado.' }
        }
        const result = action === 'claim' ? await Calendar.claim(client, cfg, day.id, user, deps) : null
        const data = (await Calendar.state(client, cfg, user, now())).days[day.id - 1]
        const reward = data.special && data.special.remaining
            ? `Primeros ${data.special.limit} · ${describe(data.special.prize)} (${data.special.remaining} disponibles)\nDespués · ${describe(data.prize)}`
            : describe(data.prize)
        const note = data.status === 'claimed' ? `✅ Regalo reclamado${data.prize.sticker ? " · Descarga el sticker en el calendario" : ""}`
            : data.status === 'pending' || result === 'pending' ? 'Ingreso en revisión. El equipo puede comprobarlo sin repetir el pago.'
            : result && result !== 'mission' ? 'No se ha podido confirmar la entrega. Comprueba el calendario.'
            : data.ready ? '¡Misión completada! Ya puedes reclamar tu regalo.' : 'Pulsa «Ver mi misión» para actualizar.'
        const progress = data.tasks.map(t => `${description(t)} · **${M.fmt(t.value)}/${M.fmt(t.goal)}**`).join('\n**o** ')
        await int.editReply({
            content: `### 🎯 ${day.title} · ${day.date}\n${progress}\n🎁 ${reward}\n${note}${warning}`,
            components: buttons(day, data.status === 'ready' && !result),
            allowedMentions: { parse: [] },
        })
    } catch (e) {
        console.error('[navidad] Botón', e.message)
        if (int.deferred) await int.editReply('No se ha podido consultar el regalo. Revisa el calendario.').catch(() => {})
    }
}

async function tick(client, cfg, now = Date.now()) {
    const day = Calendar.current(cfg, now)
    if (!cfg.enabled || !cfg.notify || !day || now - day.open >= 3600000 || !client.guilds.cache.has(Calendar.guild) || (day.prize.coins && !require('./Drops').boatEnabled())) return
    const collection = M.store(client)
    const key = 'notice:' + day.id
    if (await collection.findOne({ _id: key })) return
    const channel = await client.channels.fetch(cfg.channel)
    if (channel?.guildId !== Calendar.guild || !channel.isSendable()) throw Error('Canal de avisos de Navidad no válido')
    try {
        await collection.insertOne({ _id: key, at: new Date(now), channel: cfg.channel, status: 'pending' })
    } catch (e) {
        if (e.code === 11000) return
        throw e
    }
    try {
        const sent = await channel.send(message(day))
        await collection.updateOne({ _id: key }, { $set: { status: 'sent', message: sent.id } })
    } catch (e) {
        // Only retry a definite rejection. A timeout may already have published the message.
        if ([403, 404, 429].includes(e.status)) await collection.deleteOne({ _id: key, status: 'pending' })
        throw e
    }
}

function start(client) {
    const cfg = Calendar.settings()
    if (!cfg.enabled || client.christmasNovaActive || Date.now() >= cfg.end) return
    client.christmasNovaActive = msg => msg.guild?.id === M.guild &&
        cfg.days.some(d => M.open(d, msg.createdTimestamp) && d.tasks.some(t => t.type === 'nova'))
    M.listen(client, cfg)
    if (!cfg.notify) return
    let lastDay, busy = false
    const run = async () => {
        const day = Calendar.current(cfg, Date.now())
        if (!day || busy || lastDay === day.id || !client.guilds.cache.has(Calendar.guild)) return
        busy = true
        try {
            if (day.prize.coins && !require('./Drops').boatEnabled()) throw Error('Falta la conexión con UnbelievaBoat')
            await tick(client, cfg)
            lastDay = day.id
        } catch (error) {
            console.error('[navidad] Aviso', day.id, error.message)
        } finally { busy = false }
    }
    client.christmasTimer = setInterval(run, 30000)
    client.christmasTimer.unref()
    void run()
}
async function report(client, msg, cfg = Calendar.settings()) {
    if (msg.guild?.id !== Calendar.guild || msg.author.bot || msg.webhookId ||
        !(msg.member?.permissions?.has('Administrator') || STAFF_ROLE_IDS.slice(0, 3).some(id => msg.member?.roles?.cache?.has(id)))) return
    const rows = await M.store(client).aggregate([
        { $match: { _id: /^pay:/, status: { $in: ['paid','pending'] } } },
        { $group: { _id: '$day', paid: { $sum: { $cond: [{ $eq: ['$status','paid'] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $eq: ['$status','pending'] }, 1, 0] } },
            special: { $sum: { $cond: [{ $and: ['$special', { $eq: ['$status','paid'] }] }, 1, 0] } } } },
    ]).toArray()
    const lines = cfg.days.map(d => {
        const r = rows.find(row => row._id === d.id)
        return `**${d.date}** · ${r?.paid || 0}${r?.special ? ' (' + r.special + ' especiales)' : ''}${r?.pending ? ' · ' + r.pending + ' en revisión' : ''}`
    })
    await msg.author.send('### 🎄 Navidad · Canjes confirmados por día\n' + lines.join('\n')).catch(() =>
        msg.reply('Activa los mensajes privados para recibir el resumen.'))
}
module.exports = { start, tick, message, interact, report }
