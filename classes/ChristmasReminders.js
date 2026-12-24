const { poster, render } = require('./ChristmasPoster')
const Calendar = require('./ChristmasCalendar')
const { STAFF_ROLE_IDS } = require('../config/staff')
const M = require('./ChristmasMissions')
const { CHANNELS } = require('../config/records')
const { SectionBuilder, ThumbnailBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ContainerBuilder,
    TextDisplayBuilder, SeparatorBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } = require('discord.js')

function buttons(day) {
    return new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link)
        .setEmoji('🎯').setLabel('Abrir misión').setURL(Calendar.base + '?dia=' + day.id),
        new ButtonBuilder().setStyle(ButtonStyle.Link).setEmoji('📅').setLabel('Abrir calendario').setURL(Calendar.base))
}

function description(t) {
    return t.label + (t.channel ? ` - <#${t.channel}>` : '')
}

function guidance(task) {
    const channel = `<#${task.channel}>`
    switch (task.type) {
        case 'nova': return `Habla con <@${CHANNELS.iaBotId}> en ${channel}.`
        case 'counting': return `Continúa la cuenta en ${channel}.`
        case 'pokemon': return `Captura Pokémon en ${channel}.`
        case 'saldo': return `Consulta tu saldo en ${channel}.`
        default: return ''
    }
}

async function novaAvatar(client, day) {
    if (!day.tasks.some(t => t.type === 'nova')) return
    try {
        const nova = client.guilds.cache.get(Calendar.guild)?.members.cache.get(CHANNELS.iaBotId)
            ?? await client.users.fetch(CHANNELS.iaBotId)
        return nova.displayAvatarURL({ extension: 'png', size: 128 })
    } catch {
        // The user mention still works if Discord can't resolve the avatar.
        return undefined
    }
}

async function message(day, draw = render, avatar) {
    const task = day.tasks.length === 1 ? `> **Misión** - ${description(day.tasks[0])}.` :
        '> **Completa ambos objetivos**\n' + day.tasks.map((t, i) => `> ${i + 1}. ${description(t)}.`).join('\n')
    const { alt, prizes, color } = poster(day)
    const panel = new ContainerBuilder().setAccentColor(color)
    const files = []
    const name = 'calendario-' + day.id + '.jpg'
    if (day.photo) {
        try {
            files.push({ attachment: await draw(day), name })
        } catch (error) {
            // A missing native binding must not block a live announcement.
            console.error('[navidad] Cartel del día', day.id, error.message)
        }
    }
    const hints = day.tasks.filter(t => t.channel).map(guidance).filter(Boolean)
    const header = new TextDisplayBuilder().setContent(
        [`## 📅 Calendario Navideño - ${day.date}`, ...hints].join('\n'))
    if (avatar && day.tasks.some(t => t.type === 'nova')) {
        panel.addSectionComponents(new SectionBuilder().addTextDisplayComponents(header)
            .setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar).setDescription('Nova Navideña')))
    } else panel.addTextDisplayComponents(header)
    panel.addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    if (files.length) {
        panel.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder()
            .setURL('attachment://' + name).setDescription(alt)))
    } else {
        panel.addTextDisplayComponents(new TextDisplayBuilder().setContent(`**${day.title}**\n${task}` + (prizes.length ? '\n🎁 ' + prizes.join(' + ') : '')))
    }
    panel.addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    panel.addActionRowComponents(buttons(day))
    return {
        components: [new TextDisplayBuilder().setContent('¡Nuevo día, nueva misión! 🎁'), panel],
        files, allowedMentions: { parse: [] }, flags: MessageFlags.IsComponentsV2,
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
        if (day.tasks.some(t => ['ahorro', 'saldo'].includes(t.type))) {
            try { await M.refresh(client, cfg, user, now(), deps.read) }
            catch { warning = '\nNo se ha podido actualizar el saldo.' }
        }
        const data = (await Calendar.state(client, cfg, user, now())).days[day.id - 1]
        if (data.status === 'locked') return await int.editReply('Todavía no se ha abierto esta misión.')
        const note = { claimed: '✅ Regalo reclamado', pending: 'Entrega en revisión', ready: '¡Ya puedes reclamar tu regalo en la web!' }
        const progress = data.tasks.map(t => `${description(t)} - **${M.fmt(t.value)}/${M.fmt(t.goal)}**`).join('\n')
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
    if (!cfg.enabled || !cfg.notify || !day || now - day.open >= 3600000 || !client.guilds.cache.has(Calendar.guild) || ((day.prize.coins || day.prize.item) && !require('./Drops').boatEnabled())) return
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
        const sent = await channel.send(await message(day, render, await novaAvatar(client, day)))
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
            if ((day.prize.coins || day.prize.item) && !require('./Drops').boatEnabled()) throw Error('Falta la conexión con UnbelievaBoat')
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
