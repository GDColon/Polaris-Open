const { 
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    AttachmentBuilder, 
    ContainerBuilder, 
    TextDisplayBuilder, 
    MediaGalleryBuilder, 
    MediaGalleryItemBuilder, 
    ThumbnailBuilder, 
    SectionBuilder, 
    SeparatorBuilder, 
    MessageFlags 
} = require('discord.js')
const multiplierModes = require("../../json/multiplier_modes.json")
const ranks = require("../../consts/ranks.js")
const recordsConfig = require("../../config/records.js")
const path = require("path")

// El catálogo de récords es estático en tiempo de ejecución: el total se
// calcula una vez al cargar el módulo en vez de en cada /rank.
const RECORDS_TOTAL = recordsConfig.countTiers(recordsConfig.allRecords())

module.exports = {
    metadata: {
        name: "rank",
        description: "Ver tu XP, nivel y cooldown.",
        args: [
            { type: "user", name: "member", description: "De qué miembro ver la tarjeta", required: false },
            { type: "string", name: "view", description: "Vista Predeterminada o Legacy. Por defecto: Predeterminada.", required: false, choices: [
                { name: "Vista Predeterminada", value: "new" },
                { name: "Vista Legacy", value: "old" },
            ] },
        ]
    },

    async run(client, int, tools, view = {}) {
        // Los bots no tienen XP: respuesta efímera antes del defer (después
        // ya no se puede hacer efímero).
        if (tools.getTargetUser()?.bot) return int.reply({ content: tools.errors.noBotView, ephemeral: true })
        if (view.update) { if (!int.deferred) await int.deferUpdate() }
        else await int.deferReply()
        // Igual que la opción member, pero desde el menú de contexto (Ver XP).
        const selectedMember = view.targetId
            ? await int.guild.members.fetch(view.targetId).catch(() => null)
            : null
        const target = view.targetId
            ? { member: selectedMember, user: selectedMember?.user }
            : await tools.resolveTargetMember()
        let member = target.member
        if (!member) return tools.warn("No se ha encontrado a ese miembro en el servidor.")

        // ---- FIX: necesitamos todos los usuarios para calcular el rank correctamente
        let db = await tools.fetchAll()

        if (!db) return tools.warn("*noData")
        else if (!db.settings.enabled) return tools.warn("*xpDisabled")

        let currentXP = db.users[member.id]
        if (db.settings.rankCard.disabled) return tools.warn("Las tarjetas de rango están desactivadas en este servidor.")
        if (!currentXP || !currentXP.xp) return tools.noXPYet(target.user || int.user)

        // Opción view de /rank: solo cambia esta tarjeta, no la preferencia guardada.
        // Sin elección se usa siempre la vista Predeterminada.
        const viewOption = int.options?.getString?.("view")
        const style = view.style || (viewOption === 'old' ? 'old' : 'new')
        const modern = style === 'new'
        let xp = currentXP.xp
        let levelData = tools.getLevel(xp, db.settings, true)
        let totalMsgs = tools.commafy(tools.getMessages(currentXP))
        let monthlyMsgs = tools.commafy(tools.getMonthlyMessages(currentXP, db.info))
        let recordsTotal = RECORDS_TOTAL
        let maxLevel = levelData.level >= db.settings.maxLevel

        const levelRoles = tools.getRolesForLevel(levelData.level, db.settings.rewards)
        const levelRole = levelRoles[0] || null
        const levelRoleId = levelRole?.id
        const rank = ranks.find(r => r.roles.some(role => role.id === levelRoleId)) || null

        let role = null
        let nextRole = null

        if (rank) {
            const currentRoleIndex = rank.roles.findIndex(r => r.id === levelRoleId)
            if (currentRoleIndex !== -1) {
                role = rank.roles[currentRoleIndex]
                if (currentRoleIndex + 1 < rank.roles.length) {
                    nextRole = rank.roles[currentRoleIndex + 1]
                } else {
                    const nextRankIndex = ranks.findIndex(r => r.rank === rank.rank) + 1
                    if (nextRankIndex < ranks.length) {
                        nextRole = ranks[nextRankIndex].roles[0]
                    }
                }
            }
        }

        // -----------------------------------------------------------------
        // Compute user's rank **excluding hidden users** (and respecting minLevel)
        // -----------------------------------------------------------------
        let userRank = null
        let rankingsArr = null
        try {
            rankingsArr = tools.getLeaderboard(db.users || {}, db.settings)

            const idx = rankingsArr.findIndex(u => u.id === member.id)
            userRank = idx !== -1 ? idx + 1 : null
        } catch (err) {
            // fallback: si algo falla usamos la función que tenías
            userRank = await tools.getRank(member.id, int.guild.id)
        }

        // ─── Determinar estado: top 1, rol máximo, o normal ─────────────────
        // Es top 1 SOLO si realmente es el primero entre usuarios NO hidden
        let isTopOne = false
        if (userRank === 1 && rankingsArr && rankingsArr.length) {
            isTopOne = rankingsArr[0].id === member.id
        }
        let isMaxRole = !nextRole // no existe siguiente reward role → tiene el más alto

        // traer datos de overtake una sola vez si los necesitamos (sobre el
        // `db` ya leído: sin segundo fetchAll a la DB, mismo cálculo).
        let overtakeData = null
        if (isMaxRole && !isTopOne) {
            overtakeData = tools.getXPToOvertakeFromData(db.users, db.settings, member.id)
        }

        // ─── Barra de progreso ────────────────────────────────────────────────
        // El multiplicador solo depende de (member, settings): se calcula una
        // vez para todo el run en vez de una por rama.
        const multiplierData = tools.getMultiplier(member, db.settings)
        let progressBar = ""
        let progressPercent = 0
        let messagesToNextRole = 0

        const barSize = 19
        const segmentCount = 4
        let segmentPositions = [];
        let step = 4
        for (let i = 1; i <= segmentCount; i++) {
            segmentPositions.push(Math.round(i * step));
        }

        // emojis
        const DROP         = "<:star_drop:1467144088779489311>"
        const DROP_GHOST   = "<:star_drop_ghost:1467145846973010185>"
        const HYPER        = "<:hypercharge_drop:1467236546317914349>"
        const CHAOS        = "<:chaos_drop:1467279550701375660>"
        const CHAOS_GHOST  = "<:chaos_drop_ghost:1467279548621263052>"
        const TARGET_USER  = "<:member:1467596629787021415>"
        const BELOW_USER   = "<:member:1467596629787021415>"

        // ─── CASO 1: Top 1 del servidor ───────────────────────────────────────
        if (isTopOne) {
            // barra llena de chaos sólidos, sin ghost, sin emoji al final
            progressBar = `${BELOW_USER}${CHAOS.repeat(11)}\n${CHAOS.repeat(12)}`
            progressPercent = 100
            messagesToNextRole = 0

        // ─── CASO 2: tiene el rol máximo pero NO es top 1 → modo overtake ─────
        } else if (isMaxRole && overtakeData && overtakeData.targetUserID) {

            let barStart = overtakeData.belowXP   // XP del usuario de abajo (ancla inicio)
            let barEnd   = overtakeData.targetXP  // XP del usuario de arriba (meta)
            let myXP     = overtakeData.myXP

            let rangeXP    = barEnd - barStart
            let progressXP = rangeXP > 0 ? Math.min(Math.max(myXP - barStart, 0), rangeXP) : 0
            progressPercent = rangeXP > 0 ? (progressXP / rangeXP) * 100 : 0

            // mensajes estimados
            const avgGain = (db.settings.gain.min + db.settings.gain.max) / 2 * multiplierData.multiplier
            messagesToNextRole = avgGain > 0 ? Math.ceil(overtakeData.xpNeeded / avgGain) : 0

            // construir barra con chaos drops
            const completedBars = rangeXP > 0 ? Math.round((progressXP / rangeXP) * barSize) : 0
            let barStr = ""
            for (let i = 0; i < barSize; i++) {
                if (i === 11) barStr += '\n'
                barStr += i < completedBars ? CHAOS : CHAOS_GHOST
            }

            let initialEmoji = BELOW_USER
            try {
                if (role && rankingsArr && rankingsArr.length) {
                    const myXP = xp
                    const existsLowerSameRole = rankingsArr.some(u => {
                        if (u.id === member.id) return false
                        if ((u.xp || 0) >= myXP) return false
                        // obtener level role para ese usuario
                        const otherLevel = tools.getLevel(u.xp || 0, db.settings, true)
                        const otherLevelRoles = tools.getRolesForLevel(otherLevel.level, db.settings.rewards)
                        const otherLevelRole = otherLevelRoles[0] || null
                        return otherLevelRole && otherLevelRole.id === role.id
                    })
                    initialEmoji = existsLowerSameRole ? BELOW_USER : role.emoji
                }
            } catch (e) {
                initialEmoji = BELOW_USER
            }

            progressBar = `${initialEmoji}${barStr}${TARGET_USER} (${progressPercent.toFixed(2)}%)`

        // ─── CASO 3: rol normal → barra estándar hacia el siguiente reward role ─
        } else if (nextRole && role) {
            const currentRoleData = db.settings.rewards.find(r => r.id === role.id)
            const nextRoleData   = db.settings.rewards.find(r => r.id === nextRole.id)

            const startXP = currentRoleData ? tools.xpForLevel(currentRoleData.level, db.settings) : 0
            const endXP   = nextRoleData   ? tools.xpForLevel(nextRoleData.level, db.settings)   : (db.settings.maxXP || 0)

            const rangeXP    = endXP - startXP
            const progressXP = rangeXP > 0 ? Math.min(Math.max(xp - startXP, 0), rangeXP) : 0
            progressPercent  = rangeXP > 0 ? (progressXP / rangeXP) * 100 : 0

            const avgGain = (db.settings.gain.min + db.settings.gain.max) / 2 * multiplierData.multiplier
            messagesToNextRole = avgGain > 0 ? Math.ceil((rangeXP - progressXP) / avgGain) : 0

            const completedBars = rangeXP > 0 ? Math.round((progressXP / rangeXP) * barSize) : 0
            let barStr = ""
            for (let i = 0; i < barSize; i++) {
                if (i === 11) barStr += '\n'
                if (segmentPositions.includes(i + 1)) {
                    barStr += HYPER
                } else {
                    barStr += i < completedBars ? DROP  : DROP_GHOST
                }
            }

            progressBar = `${role.emoji}${barStr}${nextRole.emoji} (${progressPercent.toFixed(2)}%)`

        // ─── CASO fallback: isMaxRole pero sin overtakeData válido ────────────
        } else if (role) {
            progressBar = `${role.emoji}${CHAOS.repeat(barSize)} (MAX)`
            progressPercent = 100
        // ─── Sin rol de rango (sin rewards o nivel sin rol): barra neutra ───
        } else {
            // progreso hacia el siguiente nivel (sin rol al que apuntar)
            const rangeXP = Math.max(1, (levelData.xpRequired || 1) - (levelData.previousLevel || 0))
            const progressXP = Math.min(Math.max(xp - (levelData.previousLevel || 0), 0), rangeXP)
            progressPercent = (progressXP / rangeXP) * 100
            const completedBars = Math.round((progressPercent / 100) * barSize)
            let barStr = ""
            for (let i = 0; i < barSize; i++) {
                if (i === 11) barStr += '\n'
                barStr += i < completedBars ? DROP : DROP_GHOST
            }
            progressBar = `${BELOW_USER}${barStr} (${progressPercent.toFixed(2)}%)`
        }

        // ─── Texto debajo de la barra ─────────────────────────────────────────
        let nextLevelXP
        if (isTopOne) {
            nextLevelXP = `Eres el primero del servidor, ¡no hay nadie que adelantar!`
        } else if (isMaxRole && overtakeData?.targetUserID) {
            nextLevelXP = `${tools.commafy(messagesToNextRole)} mensajes para adelantar a <@${overtakeData.targetUserID}> (lvl. ${tools.commafy(overtakeData.targetLevel)})`
        } else if (!role || !nextRole) {
            nextLevelXP = `${tools.commafy(Math.max(0, (levelData.xpRequired || 0) - xp))} XP para subir al nivel ${levelData.level + 1}`
        } else {
            nextLevelXP = `${tools.commafy(messagesToNextRole)} mensajes para el siguiente rango`
        }

        // ─── resto del comando (avatar, cooldown, formateo) ──────────────────
        let memberAvatar = member.displayAvatarURL()
        let foundCooldown = currentXP.cooldown || 0
        let cooldown = foundCooldown > Date.now() ? tools.timestamp(foundCooldown - Date.now()) : "¡Sin Cooldown!"

        function formatMessagesLine(total, monthly) {
            const maxLength = 28
            let text = `**${total} ${Number(total) === 1 ? 'mensaje' : 'mensajes'}** (${monthly} este mes)`
            if (text.length <= maxLength) return text
            text = `**${total} ${Number(total) === 1 ? 'msg' : 'msgs'}** (${monthly} este mes)`
            if (text.length <= maxLength) return text
            text = `**${total} ${Number(total) === 1 ? 'msg' : 'msgs'}** (${monthly} mes)`
            if (text.length <= maxLength) return text
            text = `**${total} m** (${monthly} m)`
            if (text.length <= maxLength) return text
            return `**${total}** (${monthly})`
        }

        // Sin rank/role (sin rewards o nivel sin rol): tarjeta sin banner ni rol.
        const hasRankCard = Boolean(rank && role)
        const bannerUrl = hasRankCard && (modern ? rank.banner.url : rank.banner.legacyUrl || rank.banner.url)
        const bannerAttachment = hasRankCard
            ? new AttachmentBuilder(path.join(__dirname, "../../assets/banners/", bannerUrl), { name: bannerUrl })
            : null
        const headerEmoji = modern ? role?.emoji : (role?.legacyEmoji || role?.emoji)
        const headerLine = hasRankCard
            ? `## ${headerEmoji} <@&${role.id}>  <:top:1467967277251956887> #${userRank || "?"}`
            : `## <:top:1467967277251956887> #${userRank || "?"}`

        let container = new ContainerBuilder()
            .setAccentColor(parseInt((modern ? rank?.color : rank?.legacyColor)?.replace('#', ''), 16) || 3447003)
        if (bannerAttachment) {
            container.addMediaGalleryComponents([
                new MediaGalleryBuilder()
                    .setId(1)
                    .addItems([
                        new MediaGalleryItemBuilder()
                            .setURL(`attachment://${bannerUrl}`)
                            .setDescription(rank.banner.alt)
                    ])
            ])
        }
        container
            .addSeparatorComponents(new SeparatorBuilder())
            .addSectionComponents(new SectionBuilder()
                .addTextDisplayComponents(
                    new TextDisplayBuilder().setContent([
                        headerLine,
                        `**<:XP:1467192533812645939>** **Nivel ${levelData.level}** (${tools.commafy(xp)} XP)`,
                        `**<:messages:1467163578699354235>** ${formatMessagesLine(totalMsgs, monthlyMsgs)}`,
                        `**${recordsConfig.RECORDS_EMOJI}** **${tools.getRecordsCompleted(currentXP)}/${recordsTotal} Records** completados`,
                        `**<:next_level:1452305752390766633>** ${tools.commafy(Math.max(0, (levelData.xpRequired || 0) - xp))} XP para subir`,
                        `**<:cooldown:1452305790495887515>** ${cooldown}`
                    ].join('\n'))
                )
                .setThumbnailAccessory(new ThumbnailBuilder({ media: { url: memberAvatar } }))
            )

        // Buffies / multiplicadores (reutiliza el multiplierData calculado arriba)
        let hideMult = db.settings.hideMultipliers
        let multData = multiplierData
        let multRoles = multData.roleList?.reverse()
        let multiplierInfo = []

        if ((!hideMult || multData.role === 0) && multRoles.length) {
            let i = 0
            for (const r of multRoles) {
                const roleBoost = tools.getIndividualRoleMultiplier(r.id, db.settings)
                const xpStr = roleBoost > 0
                    ? `${roleBoost}x XP`
                    : "No puede ganar XP"
                const keys = ['<:key_1:1467191504677240949>', '<:key_2:1467191508011581440>', '<:key_3:1467191509064351989>', '<:key_4:1467191992004907211>']
                const key = keys[i % keys.length]
                const roleStr = int.guild.id !== r.id ? `- ${key} <@&${r.id}> - ${xpStr}` : `- **Everyone** • ${xpStr}`
                multiplierInfo.push(roleStr)
                i++
            }
        }

        const multChannels = multData.channelList
        if ((!hideMult || multData.channel === 0) && multChannels.length) {
            for (const channel of multChannels) {
                const chXPStr = channel.boost > 0 ? `${multData.channel}x XP` : "No se puede ganar XP!"
                multiplierInfo.push(`- <#${channel.id}> - ${chXPStr}`)
            }
        }

        if (multiplierInfo.length) {
            container.addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(`**<:buffies:1452368720608366653> Buffies - ${multData.multiplier}x XP:**`))
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(multiplierInfo.join('\n')))
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(progressBar))
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(nextLevelXP))
        } else {
            container.addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(progressBar))
                .addSeparatorComponents(new SeparatorBuilder())
                .addTextDisplayComponents(new TextDisplayBuilder().setContent(nextLevelXP))
        }

        container.addSeparatorComponents(new SeparatorBuilder())

        const styleButton = new ButtonBuilder()
            .setCustomId(`rank_style~${int.user.id}~${member.id}~${modern ? 'old' : 'new'}`)
            .setLabel(modern ? 'Cambiar a Vista Legacy' : 'Cambiar a Vista Predeterminada')
            .setStyle(ButtonStyle.Secondary)
        const destinationEmoji = modern ? (role?.legacyEmoji || role?.emoji) : role?.emoji
        if (destinationEmoji) styleButton.setEmoji(destinationEmoji)
        container.addActionRowComponents(new ActionRowBuilder().addComponents(styleButton))

        const payload = {
            components: [container],
            attachments: [],
            files: bannerAttachment ? [bannerAttachment] : [],
            flags: MessageFlags.IsComponentsV2,
            allowedMentions: { parse: [] },
        }
        return view.update ? int.message.edit(payload) : int.editReply(payload)
    }
}
