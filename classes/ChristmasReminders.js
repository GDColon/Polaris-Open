const { existsSync } = require('node:fs')
const { join } = require('node:path')
const Calendar = require('./ChristmasCalendar')
const { STAFF_ROLE_IDS } = require('../config/staff')
const M = require('./ChristmasMissions')
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder,
    TextDisplayBuilder, SeparatorBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js')

const colors = {
    verde: 0x55df74, azul: 0x469fff, morado: 0xd577ff, rojo: 0xff524b, oro: 0xffbf22,
    saco: 0xffab29, arbol: 0xffd457, inocentes: 0xaf65ff, reloj: 0xffad43,
    fuegos: 0xffdb55, estrella: 0xffbb39, corona: 0xffdb66,
}
function buttons(day) {
    return new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
        .setEmoji('🎁').setLabel('Abrir misión').setURL(Calendar.base + '?dia=' + day.id))
}

function poster(day) {
    const { coins, xp, roles, joker } = day.prize
    const prizes = [
        coins && M.fmt(coins) + (coins === 1 ? ' moneda' : ' monedas'),
        xp && M.fmt(xp) + ' XP', ...roles.map(r => r.name), joker && 'Comodín de Navidad',
    ].filter(Boolean)
    const alt = `${day.date} - ${day.title}. Premio: ${prizes.join(' + ')}`
    return { alt, prizes, color: colors[day.art], art: day.art }
}

function description(t) {
    return t.label + (t.channel ? ` en <#${t.channel}>` : '')
}

function message(day) {
    const task = day.tasks.map(description).join('\n> **o** ')
    const { alt, prizes, color, art } = poster(day)
    const panel = new ContainerBuilder().setAccentColor(color)
    const files = []
    const name = 'calendario-' + day.id + '.jpg'
    const attachment = join(__dirname, '../assets/navidad', name)
    const saved = require('../assets/navidad/carteles.json')[day.id]
    // Never advertise a stale prize when the staff edits the calendar.
    const picture = day.photo && saved?.alt === alt && saved.art === art && existsSync(attachment)
    panel.addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `## 🎄 Calendario de Navidad - ${day.date}\n> **Misión** - ${task}.`))
    panel.addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    if (picture) {
        files.push({ attachment, name })
        panel.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL('attachment://' + name).setDescription(alt)))
    } else {
        panel.addTextDisplayComponents(new TextDisplayBuilder().setContent(`🎁 **${day.title}** - ${prizes.join(' + ')}`))
    }
    panel.addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    panel.addActionRowComponents(buttons(day))
    return {
        components: [panel], files, allowedMentions: { parse: [] }, flags: MessageFlags.IsComponentsV2,
        nonce: 'navidad2026-' + day.id, enforceNonce: true,
    }
}

async function interact(client, int, cfg = Calendar.settings(), deps = {}) {
    try {
        await int.deferReply({ flags: MessageFlags.Ephemeral })
        const [, , id] = int.customId.split(':')
        const now = deps.now || Date.now
        const day = cfg.days.find(d => String(d.id) === id)
        if (!cfg.enabled || int.guildId !== Calendar.guild || !day || !M.open(day, now())) {
            return await int.editReply('Esta misión no está activa. Consulta el calendario para ver las disponibles.')
        }
        const user = int.user.id
        let warning = ''
        if (day.tasks.some(t => t.type === 'saldo')) {
            try { await M.refresh(client, cfg, user, now(), deps.read) }
            catch { warning = '\nNo se ha podido actualizar el saldo.' }
        }
        const data = (await Calendar.state(client, cfg, user, now())).days[day.id - 1]
        if (data.status === 'locked') return await int.editReply('Todavía no se ha abierto esta misión.')
        const note = { claimed: '✅ Regalo reclamado', pending: 'Entrega en revisión', ready: '¡Ya puedes reclamar tu regalo en la web!' }
        const progress = data.tasks.map(t => `${description(t)} - **${M.fmt(t.value)}/${M.fmt(t.goal)}**`).join('\n**o** ')
        await int.editReply({
            content: `### 🎯 ${day.title} - ${day.date}\n${note[data.status] || progress}${warning}`,
            components: [buttons(day)], allowedMentions: { parse: [] },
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
        } },
    ]).toArray()
    const lines = cfg.days.map(d => {
        const r = rows.find(row => row._id === d.id)
        return `**${d.date}** - ${r?.paid || 0}${r?.pending ? ' - ' + r.pending + ' en revisión' : ''}`
    })
    await msg.author.send('### 🎄 Navidad - Canjes confirmados por día\n' + lines.join('\n')).catch(() =>
        msg.reply('Activa los mensajes privados para recibir el resumen.'))
}
module.exports = { start, tick, message, interact, report, poster }
