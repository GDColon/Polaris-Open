const LevelUpMessage = require("../../classes/LevelUpMessage.js")
const OvertakeMessage = require("../../classes/OvertakeMessage.js")
const Tools = require("../../classes/Tools.js")
const config = require("../../config.json")
const recordsConfig = require("../../config/records.js")
const tracker = require("../../classes/RecordTracker.js")
const { getTenureTimestamp } = require("../../classes/Tenure.js")

// Helpers compartidos (viven en RecordTracker para que grantRecord pueda
// comprobar level-up/adelantamiento sin ciclos de require).
const { isProRank, getOvertakenIds } = tracker
const MS_PER_YEAR = 365.25 * 24 * 3600 * 1000

// Candado por (servidor, autor): los eventos del mismo usuario se procesan
// en serie. Sin esto, dos mensajes (o dos /addxp) seguidos pueden leerse
// mutuamente antes de que el write del XP llegue a la DB y anunciar dos
// veces el mismo level-up o el mismo adelantamiento.
//
// Encadenado: cada llamada se registra en el Map ANTES de esperar su turno.
// Con el patrón "await prev y luego registrarse", una ráfaga de mensajes
// dejaba a todos los seguidores esperando AL MISMO previo; al liberarse,
// todos reanudaban a la vez (paralelos) y cada uno leía el XP antes de los
// $inc de los demás → 7 alertas seguidas del mismo cruce de rango, cada una
// citando su propio mensaje con el XP viejo.
const authorLocks = new Map()

async function withAuthorLock(guildId, userId, fn) {
    const key = `${guildId}:${userId}`
    const tail = authorLocks.get(key) || null
    let release
    const mine = new Promise(resolve => { release = resolve })
    authorLocks.set(key, mine)
    try {
        if (tail) { try { await tail } catch {} }
        return await fn()
    } finally {
        if (authorLocks.get(key) === mine) authorLocks.delete(key)
        release()
    }
}

module.exports = {

async run(client, message, tools) {
    return withAuthorLock(message.guild?.id, message.author?.id, () => module.exports.runInner(client, message, tools))
},

async runInner(client, message, tools) {

    if (config.lockBotToDevOnly && !tools.isDev(message.author)) return

    // fetch server xp settings fresh from the db on every message,
    // so settings changes always apply immediately (no caching here)
    const author = message.author.id
    let db = await tools.fetchSettings(author, message.guild.id)
    if (!db || !db.settings?.enabled) return

    // pass the full server document so monthly maintenance can compare
    // periods and snapshot all users without extra reads or spurious writes
    const fullServer = await client.db.fetch(message.guild.id).exec()
    await client.monthlyMaintenance(message.guild, fullServer)
    db = await tools.fetchSettings(author, message.guild.id)

    let settings = db.settings

    // fetch user's xp, or give them 0
    let userData = db.users[author] || { xp: 0, cooldown: 0 }

    // Sin miembro no hay roles ni XP que asignar (webhooks o usuarios que
    // ya no están en el servidor): se intenta una vez desde la API y si
    // sigue sin haberlo se ignora el mensaje antes de contar nada.
    if (!message.member && message.guild) {
        try { message.member = await message.guild.members.fetch(author).catch(() => null) } catch {}
    }
    if (!message.member) return

    // Reset lógico por usuario: si su marcador no es el periodo actual
    // (o de fallback el global), su valor es de ayer/el mes pasado y se
    // empieza en 1/0 en vez de incrementar lo viejo. El marcador se autocura
    // aquí, así el scheduler solo tiene que flipear el global.
    const todayDay = tracker.getMadridDay(new Date())
    const currentMonth = (() => {
        try {
            if (typeof tracker.getMadridMonth === "function") return tracker.getMadridMonth(new Date())
        } catch {}
        const parts = new Intl.DateTimeFormat("en", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit" }).formatToParts(new Date())
        const v = Object.fromEntries(parts.map(p => [p.type, p.value]))
        return `${v.year}-${v.month}`
    })()
    const dailyWasStale = userData.dailyPeriod
        ? String(userData.dailyPeriod) !== todayDay
        : true
    const monthlyWasStale = userData.monthlyPeriod
        ? String(userData.monthlyPeriod) !== currentMonth
        : true

    {
        const inc = { [`users.${author}.messages`]: 1 }
        const set = {}
        if (dailyWasStale) {
            set[`users.${author}.dailyMessages`] = 1
            set[`users.${author}.dailyXP`] = 0
            set[`users.${author}.dailyPeriod`] = todayDay
        } else {
            inc[`users.${author}.dailyMessages`] = 1
        }
        if (monthlyWasStale) {
            set[`users.${author}.monthlyMessages`] = 1
            set[`users.${author}.monthlyXP`] = 0
            set[`users.${author}.monthlyPeriod`] = currentMonth
        } else {
            inc[`users.${author}.monthlyMessages`] = 1
        }
        const counterUpdate = { $inc: inc }
        if (Object.keys(set).length) counterUpdate.$set = set
        counterUpdate.$max = {
            [`users.${author}.dailyMessagesMax`]: dailyWasStale ? 1 : (userData.dailyMessages || 0) + 1,
            [`users.${author}.monthlyMessagesMax`]: monthlyWasStale ? 1 : (userData.monthlyMessages || 0) + 1,
        }
        await client.db.update(message.guild.id, counterUpdate).exec()
        // Reflejar el flip en memoria para los checks de récords de abajo.
        if (dailyWasStale) {
            userData.dailyMessages = 1
            userData.dailyXP = 0
            userData.dailyPeriod = todayDay
        }
        if (monthlyWasStale) {
            userData.monthlyMessages = 1
            userData.monthlyXP = 0
            userData.monthlyPeriod = currentMonth
        }
    }

    // Progreso de récords (cuenta aunque el XP esté en cooldown).
    // No bloquea el XP si falla: todo va en try/catch.
    const pendingUnlocks = []
    try {
        const countingId = tracker.getRecordIds().countingChannelId
            || recordsConfig.allRecords().find(x => x.record.id === "counting")?.record.mechanic.channelId
        let previousCountingMessage = null
        if (String(message.channelId) === String(countingId) && message.channel?.messages?.fetch) {
            previousCountingMessage = await message.channel.messages.fetch({ limit: 1, before: message.id })
                .then(messages => messages.first?.() || null)
                .catch(() => null)
        }
        const isCounting = tracker.isCountingMessage(message, countingId, previousCountingMessage)
        const calendarEvent = type => client.emit?.('christmasRecord', {
            type, guild: message.guild.id, user: author, id: message.id, at: message.createdTimestamp,
        })
        if (isCounting) calendarEvent('counting')
        const streakUpdate = tracker.computeStreakUpdate(userData.streak)
        const channelKey = `users.${author}.channels.${message.channelId}`
        const progressUpdate = { $set: { [`users.${author}.streak`]: streakUpdate } }
        progressUpdate.$inc = { [channelKey]: 1 }
        if (isCounting) progressUpdate.$inc[`users.${author}.countingSent`] = 1
        client.db.update(message.guild.id, progressUpdate).exec().catch(() => {})

        // Snapshot en memoria para comprobar umbrales sin otra lectura.
        // Si era stale, userData ya es el valor post-flip (1): no sumar otra vez.
        const messagesNow = (userData.messages || 0) + 1
        const monthlyNow = monthlyWasStale ? 1 : (userData.monthlyMessages || 0) + 1
        const dailyNow = dailyWasStale ? 1 : (userData.dailyMessages || 0) + 1
        const countingNow = (userData.countingSent || 0) + (isCounting ? 1 : 0)
        const streakNow = streakUpdate.current
        const channelsNow = tracker.countDistinctChannels(userData.channels) +
            (userData.channels?.[message.channelId] ? 0 : 1)
        const tenureSince = getTenureTimestamp(userData, message.member)
        const tenureNow = tenureSince
            ? Math.max(0, Date.now() - tenureSince) / MS_PER_YEAR
            : 0
        const unlocked = tracker.unlockedIdSet(userData)
        const byId = Object.fromEntries(recordsConfig.allRecords().map(({ record }) => [record.id, record]))
        const counterChecks = [
            [byId.messages, messagesNow],
            [byId.monthly_messages, monthlyNow],
            [byId.daily_messages, dailyNow],
            [byId.counting, countingNow],
            [byId.streak, streakNow],
            [byId.distinct_channels, channelsNow],
            [byId.tenure, tenureNow],
        ]
        for (const [record, value] of counterChecks) {
            if (!record) continue
            for (const threshold of tracker.newlyReachedThresholds(record, value, unlocked)) {
                unlocked.add(`${record.id}:${threshold}`)
                const unlockInfo = await tracker.grantRecord(client, message.guild, message.guild.id, author, record.id, threshold)
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

        // Eventos puros por mensaje.
        const nightRecord = byId.night_owl
        if (nightRecord) {
            const hour = tracker.getMadridHour(new Date())
            const { startHour = 4, endHour = 5 } = nightRecord.mechanic || {}
            if (hour >= startHour && hour < endHour && !unlocked.has(`night_owl:${nightRecord.tiers[0].threshold}`)) {
                unlocked.add(`night_owl:${nightRecord.tiers[0].threshold}`)
                const unlockInfo = await tracker.grantRecord(client, message.guild, message.guild.id, author, "night_owl", nightRecord.tiers[0].threshold)
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

        const talkRecord = byId.talk_to
        const talkUnlocked = talkRecord && unlocked.has(`talk_to:${talkRecord.tiers[0].threshold}`)
        if (talkRecord && (!talkUnlocked || client.christmasNovaActive?.(message))) {
            const iaBotId = tracker.getRecordIds().iaBotId || talkRecord.mechanic?.userId
            let isTalk = tracker.didTalkToIA(message, iaBotId)
            if (!isTalk && message.reference?.messageId) {
                try {
                    const ref = await message.channel.messages.fetch(message.reference.messageId).catch(() => null)
                    if (ref && String(ref.author?.id) === String(iaBotId)) isTalk = true
                } catch {}
            }
            if (isTalk) calendarEvent('nova')
            if (isTalk && !talkUnlocked) {
                unlocked.add(`talk_to:${talkRecord.tiers[0].threshold}`)
                const unlockInfo = await tracker.grantRecord(client, message.guild, message.guild.id, author, "talk_to", talkRecord.tiers[0].threshold)
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

        // Comando escondido /roger
        const hiddenCmdRecord = byId.hidden_command
        if (hiddenCmdRecord && !unlocked.has(`hidden_command:${hiddenCmdRecord.tiers[0].threshold}`)) {
            if (message.content?.startsWith("/roger") || message.content?.startsWith("</roger:")) {
                unlocked.add(`hidden_command:${hiddenCmdRecord.tiers[0].threshold}`)
                const unlockInfo = await tracker.grantRecord(client, message.guild, message.guild.id, author, "hidden_command", hiddenCmdRecord.tiers[0].threshold)
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

        // Palabra secreta "lentejas"
        const secretRecord = byId.secret_word
        if (secretRecord && !unlocked.has(`secret_word:${secretRecord.tiers[0].threshold}`)) {
            const phrase = secretRecord.mechanic?.phrase?.toLowerCase()
            if (phrase && message.content?.toLowerCase().includes(phrase)) {
                unlocked.add(`secret_word:${secretRecord.tiers[0].threshold}`)
                const unlockInfo = await tracker.grantRecord(client, message.guild, message.guild.id, author, "secret_word", secretRecord.tiers[0].threshold)
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

        // Minijuegos: participar (escribir) en un hilo del canal de minijuegos.
        const minigameRecord = byId.minigame_participation
        if (minigameRecord) {
            const minigameChannelId = minigameRecord.mechanic?.channelId
                || tracker.getRecordIds().minigameChannelId
            const threshold = minigameRecord.tiers[0].threshold
            const key = `${minigameRecord.id}:${threshold}`
            if (!unlocked.has(key) && tracker.isMinigameThreadMessage(message, minigameChannelId)) {
                unlocked.add(key)
                const unlockInfo = await tracker.grantRecord(
                    client, message.guild, message.guild.id, author,
                    minigameRecord.id, threshold,
                )
                if (unlockInfo) pendingUnlocks.push(unlockInfo)
            }
        }

    } catch {}

    // Enviar todos los desbloqueos de golpe (batching)
    if (pendingUnlocks.length) {
        try {
            let avatarUrl = ""
            try {
                if (message.member && typeof message.member.displayAvatarURL === "function") {
                    avatarUrl = message.member.displayAvatarURL({ format: "png", dynamic: true })
                }
            } catch {}
            await tracker.sendBatchedUnlocks({ client, userId: author, avatarUrl, unlocks: pendingUnlocks })
        } catch {}
    }

    // La sincronización de economía puede tardar por la API externa. No debe
    // retrasar el aviso inmediato de récords, especialmente los ocultos.
    tracker.syncUserCoins({
        client, guild: message.guild, guildId: message.guild.id, userId: author, userData,
    }).then(async coinUnlocks => {
        if (!coinUnlocks?.length) return
        try {
            let avatarUrl = ""
            if (message.member && typeof message.member.displayAvatarURL === "function") {
                avatarUrl = message.member.displayAvatarURL({ format: "png", dynamic: true })
            }
            await tracker.sendBatchedUnlocks({ client, userId: author, avatarUrl, unlocks: coinUnlocks })
        } catch (error) {
            console.warn(`Could not send coin record unlocks for ${author}:`, error.message)
        }
    }).catch(error => {
        console.warn(`Could not sync coin records for ${author}:`, error.message)
    })

    // Rol de hitos a todo el que habla. AWAITS a propósito: si queda en
    // paralelo, el roles.set del sync de roles de nivel (más abajo) puede
    // haberse calculado con el cache anterior y borra el hitos recién
    // puesto — con eso el recién llegado no veía el hitos hasta su segundo
    // mensaje. Otros caminos (/addxp, récords) lo dan al dar roles de rango.
    await tools.ensureMilestoneRole(message.guild, message.member).catch(() => {})

    if (userData.cooldown > Date.now()) return // on cooldown, stop here

    // check role+channel multipliers, exit if 0x
    let multiplierData = tools.getMultiplier(message.member, settings, message.channel)
    if (multiplierData.multiplier <= 0) return

    // Obtener el XP actual de la DB (incluye XP de récords añadidos por grantRecord)
    // antes de calcular el XP del mensaje.
    const freshUser = await client.db.fetch(message.guild.id, [`users.${author}.xp`]).exec()
    let oldXP = freshUser?.users?.[author]?.xp ?? userData.xp
    
    // randomly choose an amount of XP to give
    let xpRange = [settings.gain.min, settings.gain.max].map(x => Math.round(x * multiplierData.multiplier))
    let xpGained = tools.rng(...xpRange) // number between min and max, inclusive

    if (xpGained > 0) userData.xp += Math.round(xpGained)
    else return

    const awardedXP = Math.round(xpGained)
    userData.xp = oldXP + awardedXP
    
    // set xp cooldown
    if (settings.gain.time > 0) userData.cooldown = Date.now() + (settings.gain.time * 1000)
    
    // if hidden from leaderboard, unhide since they're no longer inactive
    if (userData.hidden) userData.hidden = false

    // database update: usa $inc para el XP del mensaje, así se suma al XP
    // actual de la DB (incluyendo el XP de récords que pudo añadir grantRecord).
    // Con await: el siguiente mensaje del mismo autor (en serie por
    // withAuthorLock) ya lee este XP y no vuelve a anunciar el mismo cruce.
    await client.db.update(message.guild.id, {
        $inc: {
            [`users.${author}.xp`]: awardedXP,
            [`users.${author}.monthlyXP`]: awardedXP,
            [`users.${author}.dailyXP`]: awardedXP
        },
        $set: {
            [`users.${author}.cooldown`]: userData.cooldown,
            [`users.${author}.hidden`]: userData.hidden || false
        }
    }).exec().then(() => client.emit?.('christmasXpMessage', message)).catch(() => {});

    // Actualizar userData.xp en memoria para el level-up check
    userData.xp = oldXP + awardedXP

    // check for level up
    let oldLevel = tools.getLevel(oldXP, settings)
    let newLevel = tools.getLevel(userData.xp, settings)
    let levelUp = newLevel > oldLevel

    // userData viene de antes del $inc de este mensaje: sumar 1 en memoria
    // para que el contador de mensajes salga correcto en las tarjetas
    // (level up y adelantamiento comparten este userData). Si era stale ya
    // vale 1 tras el flip: no sumar otra vez.
    userData.messages = (userData.messages || 0) + 1
    userData.monthlyMessages = monthlyWasStale ? 1 : (userData.monthlyMessages || 0) + 1
    userData.dailyMessages = dailyWasStale ? 1 : (userData.dailyMessages || 0) + 1

    // auto sync roles on xp gain or level up
    let syncMode = settings.rewardSyncing.sync
    if (syncMode == "xp" || (syncMode == "level" && levelUp)) { 
        let roleCheck = tools.checkLevelRoles(message.guild.roles.cache, message.member.roles.cache, newLevel, settings.rewards, null, oldLevel)
        tools.syncLevelRoles(message.member, roleCheck).catch(() => {})
    }

    // level up message (solo se muestra al conseguir nuevo rol: LevelUpMessage
    // se marca invalido si el salto no da rol; el texto custom del dashboard
    // ya no se renderiza)
    if (levelUp && settings.levelUp.enabled) {
        let useMultiple = (settings.levelUp.multiple > 1 && (settings.levelUp.multipleUntil == 0 || (newLevel < settings.levelUp.multipleUntil)))
        if (!useMultiple || (newLevel % settings.levelUp.multiple == 0)) {
            // ranking con datos frescos (igual que /rank): allUsers es previo
            // al XP de este mensaje y al desocultado, parchearlo en memoria
            let rankUsers = fullServer?.users || null
            if (rankUsers) {
                rankUsers = { ...rankUsers, [author]: { ...rankUsers[author], xp: userData.xp, hidden: false } }
            }
            let lvlMessage = new LevelUpMessage(settings, message, { oldLevel, level: newLevel, userData, allUsers: rankUsers, client })
            lvlMessage.send()
        }
    }

    // Aviso de adelantamiento: si el autor es rango Pro y con el XP de este
    // mensaje ha subido puestos en la clasificacion global, se anuncia en el
    // mismo canal de level up. Da juego/pique en la parte alta del top.
    // Sin cooldowns: cada adelantamiento se anuncia en el momento.
    if (settings.levelUp?.enabled && fullServer?.users && isProRank(message.member, newLevel, settings)) {
        try {
            const oldUsers = fullServer.users
            const newUsers = { ...oldUsers, [author]: { ...oldUsers[author], xp: userData.xp, hidden: false } }
            const overtake = getOvertakenIds(oldUsers, newUsers, author, settings)
            if (overtake) {
                const overtakeMsg = new OvertakeMessage(settings, message, {
                    oldPos: overtake.oldPos,
                    newPos: overtake.newPos,
                    overtakenIds: overtake.overtakenIds,
                    level: newLevel,
                    userData,
                    client,
                })
                overtakeMsg.send()
            }
        } catch {}
    }

}}

module.exports.isProRank = isProRank
module.exports.getOvertakenIds = getOvertakenIds
module.exports.withAuthorLock = withAuthorLock
