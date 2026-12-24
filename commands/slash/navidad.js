const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, PermissionFlagsBits,
    SlashCommandBuilder, StringSelectMenuBuilder } = require('discord.js')
const Calendar = require('../../classes/ChristmasCalendar')
const { store } = require('../../classes/ChristmasMissions')
const { canReport, totals } = require('../../classes/ChristmasReminders')

const metadata = { name: 'navidad', guildOnly: Calendar.guild, permission: 'Administrator',
    description: 'Consulta los canjes del Calendario Navideño' }
const pageSize = 15
const prefix = 'navidad-canjes:'

function definition(cfg = Calendar.settings()) {
    return new SlashCommandBuilder().setName(metadata.name).setDescription(metadata.description)
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addSubcommand(sub => sub.setName('canjes').setDescription('Ver los totales o quién ha reclamado un regalo')
            .addIntegerOption(opt => opt.setName('dia').setDescription('Fecha del regalo. Omítela para ver el resumen.')
                .addChoices(...cfg.days.map(day => ({ name: `${day.date} - ${day.title}`.slice(0, 100), value: day.id })))))
        .toJSON()
}

// Only upsert this one guild command. Never replace the guild's command list on startup.
async function register(client) {
    const guild = client.guilds.cache.get(Calendar.guild)
    if (!guild) return
    const data = definition()
    const commands = await guild.commands.fetch()
    const installed = commands.find(cmd => cmd.type === 1 && cmd.name === metadata.name)
    if (!installed) await guild.commands.create(data)
    else if (!installed.equals(data)) await guild.commands.edit(installed.id, data)
}

function picker(days, dayId) {
    const menu = new StringSelectMenuBuilder().setCustomId(prefix + 'dia').setPlaceholder('Elige un día')
        .addOptions({ label: 'Resumen del calendario', value: '0', default: !dayId },
            ...days.map(d => ({ label: `${d.date} - ${d.title}`.slice(0, 100), value: String(d.id), default: d.id === dayId })))
    return new ActionRowBuilder().addComponents(menu)
}

async function view(client, cfg, dayId, page) {
    const day = cfg.days.find(d => d.id === dayId)
    if (dayId !== 0 && !day) return { content: 'Ese día no existe.', components: [] }
    const rows = await totals(client)
    const components = [picker(cfg.days, dayId)]
    const counts = id => {
        const { paid = 0, pending = 0 } = rows.find(row => row._id === id) || {}
        return `${paid} confirmados${pending ? ` - ${pending} en revisión` : ''}`
    }
    const payload = { components, allowedMentions: { parse: [] } }
    if (!day) {
        const lines = cfg.days.map(d => `**${d.date}** - ${counts(d.id)}`)
        return { ...payload, content: '### 📅 Canjes del Calendario Navideño\n' + lines.join('\n') }
    }
    const row = rows.find(r => r._id === day.id)
    const pages = Math.ceil(((row?.paid || 0) + (row?.pending || 0)) / pageSize) || 1
    page = Math.min(page, pages - 1)
    const offset = page * pageSize
    const entries = await store(client).find({ _id: /^pay:/, day: dayId, status: { $in: ['paid', 'pending'] } },
        { projection: { user: 1, status: 1, at: 1 } }).sort({ at: 1, _id: 1 }).skip(offset).limit(pageSize).toArray()
    const lines = entries.map(({ user, status, at }, i) => {
        const time = at instanceof Date ? ` - <t:${Math.floor(at.getTime() / 1000)}:f>` : ''
        return `${offset + i + 1}. <@${user}>${time}${status === 'pending' ? ' - ⏳ En revisión' : ''}`
    })
    if (pages > 1) {
        const button = (label, target) => new ButtonBuilder().setStyle(ButtonStyle.Secondary).setLabel(label)
            .setCustomId(prefix + dayId + ':' + target)
            .setDisabled(target < 0 || target >= pages)
        components.push(new ActionRowBuilder().addComponents(button('Anterior', page - 1), button('Siguiente', page + 1)))
    }
    const content = [`### 🎁 ${day.title} - ${day.date}`, counts(day.id), '',
        ...(lines.length ? lines : ['Todavía no hay canjes.']), `-# Página ${page + 1} de ${pages}`].join('\n')
    return { ...payload, content }
}

async function run(client, int) {
    if (!canReport(int.guildId, int.member)) {
        return int.reply({ content: 'Solo la administración de TS puede consultar los canjes.', flags: MessageFlags.Ephemeral })
    }
    const component = !!int.customId
    let dayId, page = 0
    if (component) {
        if (int.customId === prefix + 'dia') dayId = Number(int.values[0])
        else {
            const match = /^navidad-canjes:(\d{1,2}):(\d{1,8})$/.exec(int.customId)
            if (!match) return int.reply({ content: 'Vuelve a abrir /navidad canjes.', flags: MessageFlags.Ephemeral })
            dayId = Number(match[1])
            page = Number(match[2])
        }
        await int.deferUpdate()
    } else {
        dayId = int.options.getInteger('dia') ?? 0
        await int.deferReply({ flags: MessageFlags.Ephemeral })
    }
    try {
        return await int.editReply(await view(client, Calendar.settings(), dayId, page))
    } catch (error) {
        console.error('[navidad] Consulta de canjes', error.message)
        return int.editReply({ content: 'No se han podido consultar los canjes. Vuelve a intentarlo.', components: [] })
    }
}

module.exports = { metadata, definition, register, run }
