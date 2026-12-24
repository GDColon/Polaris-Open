require('dotenv').config()
const Discord = require("discord.js")
const fs = require("fs")

const config = require("./config.json")
const mongoose = require("mongoose")

const Tools = require("./classes/Tools.js")
const Model = require("./classes/DatabaseModel.js")
const MonthlyTop = require("./classes/MonthlyTop.js")

// automatic files: these handle discorad status and version number, manage them with the dev commands
const autoPath = "./json/auto/"
if (!fs.existsSync(autoPath)) fs.mkdirSync(autoPath)
if (!fs.existsSync(autoPath + "status.json")) fs.copyFileSync("./json/default_status.json", autoPath + "status.json")
if (!fs.existsSync(autoPath + "version.json")) fs.writeFileSync(autoPath + "version.json", JSON.stringify({ version: "1.0.0", updated: Date.now() }, null, 2))

const rawStatus = require("./json/auto/status.json")
const version = require("./json/auto/version.json")

const startTime = Date.now()

const RESTART_NOTIFY_CHANNEL_ID = "1569786641910857930"

const memberCleanupInterval = 6 * 60 * 60 * 1000
const memberCleanupBatchSize = 500
const memberFetchCacheTime = 6 * 60 * 60 * 1000
const memberFetchSpacing = 5000
const memberFetchBatchSize = 1000
const memberRetentionMinLevel = 15
const memberFetchState = new Map()
let memberFetchQueue = Promise.resolve()
let lastMemberFetch = 0

function getMemberScan(guildId) {
    return memberFetchState.get(guildId)?.members || null
}
function getMemberScanStatus(guildId) {
    const state = memberFetchState.get(guildId)
    return {
        complete: Boolean(state?.complete),
        scanning: Boolean(state?.promise)
    }
}

// create client
const client = new Discord.Client({
    allowedMentions: { parse: ["users"] },
    makeCache: Discord.Options.cacheWithLimits({ MessageManager: 0 }),
    intents: ['Guilds', 'GuildMembers', 'GuildMessages', 'MessageContent', 'DirectMessages', 'GuildVoiceStates', 'GuildMessageReactions'].map(i => Discord.GatewayIntentBits[i]),
    partials: ['Channel', 'Message', 'Reaction', 'User'].map(p => Discord.Partials[p]),
    failIfNotExists: false
})

if (!client.shard) {
    console.error("No sharding info found!\nMake sure you start the bot from polaris.js, not index.js")
    return process.exit()
}

client.shard.id = client.shard.ids[0]

client.getMemberScan = getMemberScan
client.getMemberScanStatus = getMemberScanStatus

client.globalTools = new Tools(client);

// connect to db
client.db = new Model("servers", require("./database_schema.js").schema)

function wait(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds))
}

function hasRetainedProgress(userData, settings) {
    const xp = Number(userData?.xp)
    const minimumXp = client.globalTools.xpForLevel(memberRetentionMinLevel, settings)
    return xp >= minimumXp
}

function fetchMembersForMaintenance(guild, { force = false } = {}) {
    const cached = memberFetchState.get(guild.id)
    if (!force && cached?.complete && cached?.members && Date.now() - cached.timestamp < memberFetchCacheTime) return Promise.resolve(cached.members)
    if (cached?.promise) return cached.promise

    const state = cached || {}
    state.members = new Map()
    state.complete = false
    const request = memberFetchQueue.then(async () => {
        const spacing = memberFetchSpacing - (Date.now() - lastMemberFetch)
        if (spacing > 0) await wait(spacing)
        const members = state.members
        let after = "0"
        let batchCount = 0

        while (true) {
            batchCount++
            const batch = await guild.members.list({ limit: memberFetchBatchSize, after })
            batch.forEach((member, id) => members.set(id, member))
            client.emit("memberScanProgress", guild.id)
            if (batch.size < memberFetchBatchSize) break

            const nextAfter = batch.lastKey()
            if (!nextAfter || nextAfter === after) throw new Error("Member pagination did not advance")
            after = nextAfter
            await wait(500)
        }

        lastMemberFetch = Date.now()
        state.timestamp = lastMemberFetch
        state.complete = members.size >= guild.memberCount
        return members
    }).catch(error => {
        console.warn(`Could not fetch members for maintenance in ${guild.id}:`, error.message)
        return null
    }).finally(() => {
        state.promise = null
    })

    state.promise = request
    memberFetchState.set(guild.id, state)
    memberFetchQueue = request.then(() => undefined, () => undefined)
    return request
}

function getMadridMonth() {
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: "Europe/Madrid",
        year: "numeric",
        month: "2-digit"
    }).formatToParts(new Date())
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
    return `${values.year}-${values.month}`
}

function getMadridParts(date) {
    const parts = new Intl.DateTimeFormat("en", {
        timeZone: "Europe/Madrid",
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    }).formatToParts(date)
    return Object.fromEntries(parts.map(part => [part.type, part.value]))
}

function getNextMadridMonthStart() {
    const current = getMadridParts(new Date())
    let year = Number(current.year)
    let month = Number(current.month) + 1
    if (month === 13) {
        month = 1
        year++
    }

    const utcEstimate = Date.UTC(year, month - 1, 1)
    for (let offset = -12; offset <= 14; offset++) {
        const candidate = new Date(utcEstimate - offset * 60 * 60 * 1000)
        const parts = getMadridParts(candidate)
        if (parts.year === String(year) && parts.month === String(month).padStart(2, "0") && parts.day === "01" && parts.hour === "00" && parts.minute === "00") return candidate
    }

    return new Date(utcEstimate)
}

function getMadridDateAt(year, month, day, hour = 0, minute = 0) {
    const utcGuess = Date.UTC(year, month - 1, day, hour, minute)
    for (let offset = -14; offset <= 14; offset++) {
        const candidate = new Date(utcGuess - offset * 60 * 60 * 1000)
        const parts = getMadridParts(candidate)
        if (Number(parts.year) === year &&
            Number(parts.month) === month &&
            Number(parts.day) === day &&
            Number(parts.hour) === hour &&
            Number(parts.minute) === minute) return candidate
    }
    return new Date(utcGuess)
}

function getStaffVoteWindow(now = new Date()) {
    const parts = getMadridParts(now)
    const year = Number(parts.year)
    const month = Number(parts.month)
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const openDay = Math.max(1, daysInMonth - (MonthlyTop.STAFF_VOTE_DAYS_BEFORE_END - 1))
    return {
        period: `${year}-${String(month).padStart(2, "0")}`,
        openAt: getMadridDateAt(year, month, openDay, 0, 0),
        closeAt: new Date(getMadridDateAt(year, month, daysInMonth, 23, 59).getTime() + 59_999),
    }
}

function scheduleMadridMonthlyRollover() {
    const target = getNextMadridMonthStart()
    const delay = Math.max(target.getTime() - Date.now(), 1000)
    const checkDelay = Math.min(delay, 24 * 60 * 60 * 1000)
    setTimeout(async () => {
        if (Date.now() >= target.getTime()) await processMonthlyAllGuilds()
        scheduleMadridMonthlyRollover()
    }, checkDelay)
}

function getNextMadridMidnight(after = new Date()) {
    const parts = getMadridParts(after)
    // Medianoche siguiente en Madrid: iterar candidatos hasta dar con el
    // día siguiente a las 00:00 (cubre DST sin aritmética manual).
    const baseUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))
    for (let dayOffset = 1; dayOffset <= 2; dayOffset++) {
        for (let offset = -12; offset <= 14; offset++) {
            const candidate = new Date(baseUtc + dayOffset * 24 * 3600 * 1000 - offset * 3600 * 1000)
            if (candidate.getTime() <= after.getTime()) continue
            const c = getMadridParts(candidate)
            if (c.hour === "00" && c.minute === "00") return candidate
        }
    }
    return new Date(after.getTime() + 24 * 3600 * 1000)
}

function scheduleMadridDailyRollover() {
    const target = getNextMadridMidnight(new Date())
    const delay = Math.max(target.getTime() - Date.now(), 1000)
    const checkDelay = Math.min(delay, 24 * 60 * 60 * 1000)
    setTimeout(async () => {
        if (Date.now() >= target.getTime()) await processDailyAllGuilds()
        scheduleMadridDailyRollover()
    }, checkDelay)
}

const staffVoteStartLocks = new Set()

async function maybeStartStaffVote(guild, server, knownMembers) {
    if (guild.id !== MonthlyTop.MAIN_GUILD_ID || !server) return null
    const window = getStaffVoteWindow()
    const now = Date.now()
    if (now < window.openAt.getTime() || now >= window.closeAt.getTime()) return null
    const existing = server.info?.monthlyStaffVote
    if (existing?.period === window.period &&
        (existing.source === "web" && existing.messageId || existing.winnerId)) return null

    const lockKey = `${guild.id}:${window.period}`
    if (staffVoteStartLocks.has(lockKey)) return null
    staffVoteStartLocks.add(lockKey)

    try {
        const members = knownMembers || await fetchMembersForMaintenance(guild)
        if (!members) return null

        const result = await MonthlyTop.startStaffVote(client, guild, server, members, window.period, window.closeAt)
        if (result?.error) console.warn(`Could not start monthly staff vote for ${guild.id}: ${result.error}`)
        return result
    } finally {
        staffVoteStartLocks.delete(lockKey)
    }
}

async function ensureMonthlyStaffVote() {
    const guild = client.guilds.cache.get(MonthlyTop.MAIN_GUILD_ID)
    if (!guild) return
    try {
        const server = await client.db.fetch(guild.id).exec()
        await maybeStartStaffVote(guild, server)
    } catch (error) {
        console.warn(`Could not ensure monthly staff vote for ${guild.id}:`, error.message)
    }
}

function getMonthlySnapshot(server, members, period) {
    return MonthlyTop.buildMonthlySnapshot(server, members, period,
        (xp, settings) => client.globalTools.getLevel(xp, settings))
}

const monthlyMaintenanceLocks = new Set()
// Mantenimiento de periodos (diario + mensual, hora española).
// Reset LÓGICO: no se pone a 0 a todos los usuarios (caro y con carreras).
// Solo se avanza el marcador global de periodo; cada lectura trata como 0
// lo de un periodo viejo (Tools.getDailyMessages/... con `info`) y cada
// write autocura su propio marcador (dailyPeriod/monthlyPeriod en message.js
// y grantRecord). Así el reset es exacto vía scheduler y barato.
async function processMonthlyMessages(guild, knownServer, knownMembers) {
    if (monthlyMaintenanceLocks.has(guild.id)) return { dailyReset: false, monthlyReset: false, skipped: true }
    monthlyMaintenanceLocks.add(guild.id)

    try {
        const currentPeriod = getMadridMonth()
        const currentDay = recordTracker.getMadridDay(new Date())

        // Fast path sin lecturas extra: el snapshot que trae message.js/top
        // ya dice que todo está al día.
        if (knownServer?.info?.dailyMessagesPeriod === currentDay &&
            knownServer?.info?.monthlyMessagesPeriod === currentPeriod) {
            return { dailyReset: false, monthlyReset: false }
        }

        // El snapshot puede venir viejo (dos mensajes seguidos en el cambio
        // de día/mes): revalidar con lectura fresca antes de flipear para no
        // hacer doble reset ni comerse el +1 del primero.
        const server = await client.db.fetch(guild.id).exec()
        if (!server) return { dailyReset: false, monthlyReset: false }
        await maybeStartStaffVote(guild, server, knownMembers).catch(error => {
            console.warn(`Could not start monthly staff vote for ${guild.id}:`, error.message)
        })
        let dailyReset = false
        let monthlyReset = false

        // Flip diario ligero: solo el marcador global, sin mass-zero.
        try {
            if (server.info?.dailyMessagesPeriod !== currentDay) {
                await client.db.update(guild.id, {
                    $set: { "info.dailyMessagesPeriod": currentDay }
                }).exec()
                dailyReset = true
            }
        } catch (e) {
            console.warn(`Could not flip daily period for ${guild.id}:`, e.message)
        }

        const previousPeriod = server.info?.monthlyMessagesPeriod
        if (previousPeriod === currentPeriod) return { dailyReset, monthlyReset }

        if (!previousPeriod) {
            await client.db.update(guild.id, {
                $set: { "info.monthlyMessagesPeriod": currentPeriod }
            }).exec()
            return { dailyReset, monthlyReset }
        }

        // Snapshot del mes que acaba (valores guardados = mes anterior, aún
        // sin flipear: son los correctos para el top).
        // El premio requiere roles actuales, no un escaneo de hace seis horas.
        const members = await fetchMembersForMaintenance(guild, { force: true })
        if (!members || !getMemberScanStatus(guild.id).complete) return { dailyReset, monthlyReset }
        const monthlyTop = getMonthlySnapshot(server, members, previousPeriod)

        if (guild.id === MonthlyTop.MAIN_GUILD_ID) {
            const staffVote = await MonthlyTop.resolveStaffVote(client, guild, server, previousPeriod)
            if (staffVote?.error) {
                console.warn(`Could not resolve monthly staff vote for ${guild.id}: ${staffVote.error}`)
                return { dailyReset, monthlyReset, error: staffVote.error }
            }
            if (!staffVote) {
                const error = `No monthly staff vote found for ${previousPeriod} in ${guild.id}`
                console.warn(error)
                return { dailyReset, monthlyReset, error }
            }
            if (staffVote?.winnerId) {
                const winnerData = server.users?.[staffVote.winnerId] || {}
                monthlyTop.staff = [MonthlyTop.buildStaffWinnerEntry(
                    server,
                    previousPeriod,
                    staffVote.winnerId,
                    client.globalTools.getLevel(winnerData.xp || 0, server.settings),
                )]
                monthlyTop.staffVote = {
                    winnerId: staffVote.winnerId,
                    winnerLabel: staffVote.winnerLabel,
                    votes: staffVote.winnerVotes,
                    tieBreak: staffVote.tieBreak === true,
                    totalVotes: (staffVote.results || []).reduce((sum, item) => sum + (Number(item.votes) || 0), 0),
                }
            } else {
                monthlyTop.staff = []
            }
        } else {
            monthlyTop.staff = []
        }

        // El reset NO depende del log: se guarda siempre y el anuncio es
        // best-effort (antes, si fallaba un destino, el mes no reseteaba
        // nunca y se acumulaba).
        await client.db.update(guild.id, {
            $set: {
                "info.monthlyMessagesPeriod": currentPeriod,
                "info.monthlyTop": { period: previousPeriod, ...monthlyTop }
            }
        }).exec()
        monthlyReset = true

        if (guild.id === MonthlyTop.MAIN_GUILD_ID) {
            try {
                const roles = await MonthlyTop.assignTopRoles(guild, monthlyTop, previousPeriod)
                if (roles.error) console.warn(`Could not assign monthly top roles for ${guild.id}: ${roles.error}`)

                const rewards = await MonthlyTop.giveMonthlyCoins(client, guild, monthlyTop, previousPeriod)
                if (rewards.error) console.warn(`Could not give monthly coins for ${guild.id}: ${rewards.error}`)

                const sent = await MonthlyTop.sendMonthlyTop(client, guild, monthlyTop, previousPeriod, { rewards: rewards.rewards })
                if (!sent.public) console.warn(`Monthly top for ${guild.id} (${previousPeriod}) could not be sent to the public channel`)
                if (!sent.admin) console.warn(`Monthly top for ${guild.id} (${previousPeriod}) could not be sent to the admin channel`)
            } catch (e) {
                console.warn(`Could not send monthly top for ${guild.id}:`, e.message)
            }
        }
        return { dailyReset, monthlyReset }
    } finally {
        monthlyMaintenanceLocks.delete(guild.id)
    }
}

client.monthlyMaintenance = processMonthlyMessages

async function processMonthlyAllGuilds() {
    for (const guild of client.guilds.cache.values()) {
        try {
            await processMonthlyMessages(guild)
        } catch (error) {
            console.warn(`Could not process monthly leaderboard for ${guild.id}:`, error.message)
        }
    }
}

async function processDailyAllGuilds() {
    for (const guild of client.guilds.cache.values()) {
        try {
            await processMonthlyMessages(guild)
        } catch (error) {
            console.warn(`Could not process daily rollover for ${guild.id}:`, error.message)
        }
    }
}

async function cleanZeroXpMembers(guild) {
    const members = await fetchMembersForMaintenance(guild)
    if (!members || !members.size) {
        console.warn(`Skipping cleanup for ${guild.id}: Discord returned no members`)
        return
    }
    const memberScan = memberFetchState.get(guild.id)
    if (!memberScan?.complete) {
        console.warn(`Skipping cleanup for ${guild.id}: member scan was incomplete (${members.size}/${guild.memberCount})`)
        return
    }

    await processMonthlyMessages(guild, null, members)
    const server = await client.db.fetch(guild.id).exec()
    if (!server?.users) return

    const zeroXpUsers = Object.entries(server.users)
        .filter(([userId, userData]) => !members.has(userId) && !hasRetainedProgress(userData, server.settings))
        .map(([userId]) => userId)

    if (memberFetchState.get(guild.id) !== memberScan) {
        console.warn(`Skipping cleanup for ${guild.id}: membership changed during scan`)
        return
    }

    for (let index = 0; index < zeroXpUsers.length; index += memberCleanupBatchSize) {
        const batch = zeroXpUsers.slice(index, index + memberCleanupBatchSize)
        const unsetUsers = Object.fromEntries(batch.map(userId => [`users.${userId}`, 1]))
        await client.db.update(guild.id, { $unset: unsetUsers }).exec()
    }

}

let memberCleanupRunning = false
async function cleanAllGuilds() {
    if (memberCleanupRunning) return
    memberCleanupRunning = true

    try {
        for (const guild of client.guilds.cache.values()) {
            try {
                await cleanZeroXpMembers(guild)
            } catch (error) {
                console.warn(`Could not clean zero-XP users from ${guild.id}:`, error.message)
            }
        }
    } finally {
        memberCleanupRunning = false
    }
}

// Récords/estadísticas de monedas: refresca el saldo de UnbelievaBoat de
// todos los usuarios con XP cada cierto tiempo. El refresco "al hablar"
// (message.js) solo cubre a los activos; esto mantiene fresco /top y
// /records para el resto. Se espacian las llamadas para respetar el rate
// limit de la API.
const coinSyncInterval = 30 * 60 * 1000
const coinSyncSpacing = 500
let coinSyncRunning = false
async function syncAllCoins() {
    if (coinSyncRunning) return
    coinSyncRunning = true
    try {
        const Drops = require("./classes/Drops.js")
        if (!Drops.boatEnabled()) return
        for (const guild of client.guilds.cache.values()) {
            try {
                const server = await client.db.fetch(guild.id).exec().catch(() => null)
                const users = server?.users || {}
                for (const userId of Object.keys(users)) {
                    if (!(Number(users[userId]?.xp) > 0)) continue
                    const unlocks = await recordTracker.syncUserCoins({
                        client, guild, guildId: guild.id, userId, userData: users[userId], force: true,
                    })
                    if (unlocks?.length) await announceRecordUnlocks(client, guild, userId, unlocks)
                    await wait(coinSyncSpacing)
                }
            } catch (error) {
                console.warn(`Could not sync coins for ${guild.id}:`, error.message)
            }
        }
    } finally {
        coinSyncRunning = false
    }
}

// command files
const dir = "./commands/"
client.commands = new Discord.Collection()
fs.readdirSync(dir).forEach(type => {
    fs.readdirSync(dir + type).filter(x => x.endsWith(".js")).forEach(file => {
        let command = require(dir + type + "/" + file)
        if (!command.metadata) command.metadata = { name: file.split(".js")[0] }
        command.metadata.type = type
        client.commands.set(command.metadata.name, command)
    })
})

const activities = [
    { name: "/rank" },
    { name: "/top" },
    { name: "/records" }
]

let activityIndex = 0

client.statusData = rawStatus

client.updateStatus = function() {
    const activity = activities[activityIndex]

    client.user.setPresence({
        activities: [{
            name: "Custom Status",
            type: Discord.ActivityType.Custom,
            state: activity.name
        }],
        status: rawStatus.status
    })

    activityIndex = (activityIndex + 1) % activities.length
}

// when online
client.on("clientReady", () => {
    if (client.shard.id == client.shard.count - 1) console.log(`Bot online! (${+process.uptime().toFixed(2)} secs)`)
    client.startupTime = Date.now() - startTime
    client.version = version

    client.commands.get('navidad').register(client)
        .catch(error => console.error('[navidad] Registro del comando', error.message))
    client.application.commands.fetch() // cache slash commands
    .then(cmds => {
        if (cmds.size < 1) { // no commands!! deploy to test server
            console.info("!!! No global commands found, deploying dev commands to test server (Use /deploy global=true to deploy global commands)")
            client.commands.get("deploy").run(client, null, client.globalTools)
        }
    })

    client.updateStatus()
    setInterval(client.updateStatus, 15 * 60 * 1000)

    for (const guild of client.guilds.cache.values()) {
        fetchMembersForMaintenance(guild).catch(error => {
            console.warn(`Could not warm member cache for ${guild.id}:`, error.message)
        })
    }

    const cleanupDelay = 30_000 + Math.floor(Math.random() * 90_000)
    setTimeout(() => {
        cleanAllGuilds()
        setInterval(cleanAllGuilds, memberCleanupInterval)
    }, cleanupDelay)
    const coinSyncDelay = 60_000 + Math.floor(Math.random() * 60_000)
    setTimeout(() => {
        syncAllCoins()
        setInterval(syncAllCoins, coinSyncInterval)
    }, coinSyncDelay)
    scheduleMadridMonthlyRollover()
    scheduleMadridDailyRollover()
    ensureMonthlyStaffVote()
    if (config.enableWebServer) require("./classes/ChristmasReminders").start(client)

    // run the web server
    if (client.shard.id == 0 && config.enableWebServer) require("./web_app.js")(client)

    // aviso de reinicio
    if (client.shard.id == 0) {
        client.channels.fetch(RESTART_NOTIFY_CHANNEL_ID)
            .then(channel => {
                if (channel?.isSendable()) {
                    return channel.send(`🔄 Bot reiniciado correctamente - <t:${Math.floor(Date.now() / 1000)}:F>`)
                }
            })
            .catch(error => {
                console.warn('No se pudo enviar el aviso de reinicio', {
                    reason: error instanceof Error ? error.message : 'Unknown error'
                })
            })
    }
})

// Records: sesiones de voz en memoria (sin DB hasta salir/cambiar de canal).
const voiceSessions = new Map()
const recordTracker = require("./classes/RecordTracker.js")
const recordsCatalog = require("./config/records.js")

// Envía el anuncio V2 de los desbloqueos recién concedidos (uno solo aunque
// sean varios). Silencioso si no hay canal o permisos.
async function announceRecordUnlocks(client, guild, userId, unlocks) {
    try {
        if (!unlocks?.length) return
        let avatarUrl = ""
        try {
            const member = await guild?.members?.fetch(String(userId)).catch(() => null)
            if (member && typeof member.displayAvatarURL === "function") {
                avatarUrl = member.displayAvatarURL({ format: "png", dynamic: true })
            }
        } catch {}
        await recordTracker.sendBatchedUnlocks({ client, userId: String(userId), avatarUrl, unlocks })
    } catch {}
}

// Starboard: los posts los pone tu bot (starboardBotId) en starboardChannelId.
// El texto trae el ID del mensaje original (editable a gusto): se extrae de
// forma tolerante (link discord.com/channels/... o primer ID suelto) y se le
// da el récord al autor original.
async function handleStarboardPost(message) {
    try {
        const ids = recordTracker.getRecordIds()
        if (!message.guild || message.author?.id !== ids.starboardBotId) return
        const channelId = ids.starboardChannelId
            || recordsCatalog.allRecords().find(x => x.record.id === "starboard")?.record.mechanic.channelId
        if (!channelId || String(message.channelId) !== String(channelId)) return

        const text = [message.content || ""]
        for (const e of message.embeds || []) {
            if (e.description) text.push(e.description)
            if (e.footer?.text) text.push(e.footer.text)
            if (e.url) text.push(e.url)
            for (const f of e.fields || []) if (f.value) text.push(f.value)
        }
        const joined = text.join("\n")
        const link = joined.match(/discord\.com\/channels\/\d+\/(\d+)\/(\d+)/)
        let original = null
        if (link) {
            const originChannel = await message.guild.channels.fetch(link[1]).catch(() => null)
            original = await originChannel?.messages?.fetch(link[2]).catch(() => null)
        }
        if (!original) {
            const messageId = recordTracker.parseStarboardMessageId(joined, message.embeds)
            if (!messageId) return
            for (const channel of message.guild.channels.cache.values()) {
                if (!channel?.messages?.fetch || !channel.isTextBased?.()) continue
                original = await channel.messages.fetch(messageId).catch(() => null)
                if (original) break
            }
        }
        if (!original || original.author?.bot) return
        const unlock = await recordTracker.grantRecord(client, message.guild, message.guild.id, original.author.id, "starboard", 1).catch(() => null)
        if (unlock) await announceRecordUnlocks(client, message.guild, original.author.id, [unlock])
    } catch {}
}

// Pokétwo: las capturas las anuncia su bot en #poketwo con
// "Congratulations <@id>! You caught a ...". El autor es el bot, así que
// este handler corre antes del filtro de bots y el contador va al mencionado.
async function handlePoketwoCatch(message) {
    try {
        if (!message.guild || message.system) return
        const ids = recordTracker.getRecordIds()
        const channelId = ids.poketwoChannelId
            || recordsCatalog.allRecords().find(x => x.record.id === "pokemon")?.record.mechanic.channelId
        const botId = ids.poketwoBotId
            || recordsCatalog.allRecords().find(x => x.record.id === "pokemon")?.record.mechanic.botId
        const catcherId = recordTracker.isPoketwoCatchMessage(message, channelId, botId)
        if (!catcherId) return

        // El mencionado manda: se ignora si es un bot.
        let catcher = null
        try {
            catcher = message.mentions?.users?.get(String(catcherId)) || null
            if (!catcher) catcher = await client.users.fetch(String(catcherId)).catch(() => null)
        } catch {}
        if (catcher?.bot) return
        client.emit('christmasRecord', { type: 'pokemon', user: catcherId, guild: message.guild.id,
            id: message.id, at: message.createdTimestamp })

        await client.db.update(message.guild.id, {
            $inc: { [`users.${catcherId}.pokemonCaught`]: 1 }
        }).exec().catch(() => null)

        const fresh = await client.db.fetch(message.guild.id).exec().catch(() => null)
        const userData = fresh?.users?.[catcherId] || { pokemonCaught: 1 }
        const caughtNow = Number(userData.pokemonCaught) || 1
        const pokemonRecord = recordsCatalog.allRecords().find(x => x.record.id === "pokemon")?.record
        if (!pokemonRecord) return
        const unlocked = recordTracker.unlockedIdSet(userData)
        const pending = []
        for (const threshold of recordTracker.newlyReachedThresholds(pokemonRecord, caughtNow, unlocked)) {
            const unlock = await recordTracker.grantRecord(client, message.guild, message.guild.id, catcherId, pokemonRecord.id, threshold).catch(() => null)
            if (unlock) {
                pending.push(unlock)
                unlocked.add(`${pokemonRecord.id}:${threshold}`)
            }
        }
        if (pending.length) await announceRecordUnlocks(client, message.guild, catcherId, pending)
    } catch {}
}

// on message
client.on("messageCreate", async message => {
    handleStarboardPost(message).catch(() => {})
    handlePoketwoCatch(message).catch(() => {})
    if (message.system || message.author.bot) return
    else if (!message.guild || !message.member) return // dm stuff
    else if (/^,navidad +stats$/i.test(message.content?.trim())) {
        return require('./classes/ChristmasReminders').report(client, message)
            .catch(error => console.error('[navidad] Estadísticas', error.message))
    }
    else client.commands.get("message").run(client, message, client.globalTools)
})

// Reacciones: cuenta las enviadas y las recibidas en mensajes propios.
client.on("messageReactionAdd", async (reaction, user) => {
    const received = Date.now()
    try {
        if (user?.bot) return
        if (reaction.partial) await reaction.fetch().catch(() => null)
        const full = reaction.message?.partial ? await reaction.message.fetch().catch(() => null) : reaction.message
        const msgUser = user.partial ? await client.users.fetch(user.id).catch(() => null) : user
        if (!full?.guild || !recordTracker.isValidRecordReaction({ message: full }, msgUser)) return

        client.emit('christmasReaction', full, msgUser, received, reaction.emoji?.id || reaction.emoji?.name)
        const guildId = full.guild.id
        await client.db.update(guildId, { $inc: { [`users.${user.id}.reactionsSent`]: 1 } }).exec().catch(() => {})
        try {
            const server = await client.db.fetch(guildId).exec().catch(() => null)
            const userData = server?.users?.[user.id] || { reactionsSent: 1 }
            const sentNow = Number(userData.reactionsSent) || 1
            const byId = Object.fromEntries(recordsCatalog.allRecords().map(({ record }) => [record.id, record]))
            const unlocked = recordTracker.unlockedIdSet(userData)
            const pending = []
            for (const threshold of recordTracker.newlyReachedThresholds(byId.reactions_sent, sentNow, unlocked)) {
                const unlock = await recordTracker.grantRecord(client, reaction.message.guild, guildId, user.id, "reactions_sent", threshold).catch(() => null)
                if (unlock) {
                    pending.push(unlock)
                    unlocked.add(`reactions_sent:${threshold}`)
                }
            }
            if (pending.length) await announceRecordUnlocks(client, reaction.message.guild, user.id, pending)
        } catch {}

        // Reacciones recibidas: se acumulan para el autor del mensaje.
        // Las auto-reacciones no cuentan (igual que en enviadas).
        try {
            if (!recordTracker.isValidReceivedReaction(full, user)) return
            const authorId = String(full.author.id)
            await client.db.update(guildId, { $inc: { [`users.${authorId}.reactionsReceived`]: 1 } }).exec().catch(() => {})
            const fresh = await client.db.fetch(guildId).exec().catch(() => null)
            const receivedNow = Number(fresh?.users?.[authorId]?.reactionsReceived) || 1
            const receivedRecord = recordsCatalog.allRecords().find(x => x.record.id === "reactions_received")?.record
            if (!receivedRecord) return
            const unlocked = recordTracker.unlockedIdSet(fresh?.users?.[authorId] || {})
            const pending = []
            for (const threshold of recordTracker.newlyReachedThresholds(receivedRecord, receivedNow, unlocked)) {
                const unlock = await recordTracker.grantRecord(client, full.guild, guildId, authorId, receivedRecord.id, threshold).catch(() => null)
                if (unlock) {
                    pending.push(unlock)
                    unlocked.add(`${receivedRecord.id}:${threshold}`)
                }
            }
            if (pending.length) await announceRecordUnlocks(client, full.guild, authorId, pending)
        } catch {}
    } catch {}
})

// Voz: minutos (sin AFK/eventos/solo) + fijos visitados.
client.on("voiceStateUpdate", async (oldState, newState) => {
    try {
        const member = newState.member || oldState.member
        const guild = newState.guild || oldState.guild
        if (!member || member.user?.bot || !guild) return
        const userId = member.id
        const key = `${guild.id}:${userId}`
        const now = Date.now()

        const voiceRecords = Object.fromEntries(recordsCatalog.allRecords().map(({ record }) => [record.id, record]))
        const allFixed = voiceRecords.voice_all_fixed?.mechanic?.fixedChannelIds || []
        const excluded = new Set(voiceRecords.voice_time?.mechanic?.excludedChannelIds || [])

        const oldChannelId = oldState.channelId
        const newChannelId = newState.channelId
        if (oldChannelId === newChannelId) return
        const pending = []

        // Salida del canal anterior: acumular minutos si contaba.
        if (oldChannelId) {
            const session = voiceSessions.get(key)
            const storedServer = await client.db.fetch(guild.id).exec().catch(() => null)
            const storedStartedAt = Number(storedServer?.users?.[userId]?.voiceStartedAt) || 0
            const joinedAt = session?.channelId === oldChannelId
                ? session.joinedAt
                : storedStartedAt || null
            voiceSessions.delete(key)
            if (joinedAt && !excluded.has(String(oldChannelId))) {
                try {
                    // Cuenta en solitario: cada minuto en voz (salvo AFK) suma.
                    const minutes = Math.floor(Math.min(now - joinedAt, 12 * 60 * 60 * 1000) / 60000)
                    const update = { $unset: { [`users.${userId}.voiceStartedAt`]: 1 } }
                    if (minutes > 0) update.$inc = { [`users.${userId}.voiceMinutes`]: minutes }
                    await client.db.update(guild.id, update).exec().catch(() => {})
                    if (minutes > 0) {
                        const server = await client.db.fetch(guild.id).exec().catch(() => null)
                        const total = Number(server?.users?.[userId]?.voiceMinutes) || minutes
                        const unlocked = recordTracker.unlockedIdSet(server?.users?.[userId])
                        for (const t of recordTracker.newlyReachedThresholds(voiceRecords.voice_time, total, unlocked)) {
                            const unlock = await recordTracker.grantRecord(client, guild, guild.id, userId, "voice_time", t).catch(() => null)
                            if (unlock) {
                                pending.push(unlock)
                                unlocked.add(`voice_time:${t}`)
                            }
                        }
                    }
                } catch {}
            }
            else {
                await client.db.update(guild.id, { $unset: { [`users.${userId}.voiceStartedAt`]: 1 } }).exec().catch(() => {})
            }
        }

        // Entrada al canal nuevo: sesión + fijos.
        if (newChannelId) {
            voiceSessions.set(key, { channelId: newChannelId, joinedAt: now })
            try {
                await client.db.update(guild.id, {
                    $addToSet: { [`users.${userId}.voiceJoined`]: String(newChannelId) },
                    $set: { [`users.${userId}.voiceStartedAt`]: now },
                }).exec().catch(() => {})
                const server = await client.db.fetch(guild.id).exec().catch(() => null)
                const joined = new Set([].concat(server?.users?.[userId]?.voiceJoined || []))
                joined.add(String(newChannelId))
                const unlocked = recordTracker.unlockedIdSet(server?.users?.[userId])
                const generalId = voiceRecords.voice_general?.mechanic?.channelId
                if (generalId && String(newChannelId) === String(generalId) && !unlocked.has("voice_general:1")) {
                    const unlock = await recordTracker.grantRecord(client, guild, guild.id, userId, "voice_general", 1).catch(() => null)
                    if (unlock) {
                        pending.push(unlock)
                        unlocked.add("voice_general:1")
                    }
                }
                if (allFixed.length && allFixed.every(id => joined.has(String(id))) && !unlocked.has("voice_all_fixed:1")) {
                    const unlock = await recordTracker.grantRecord(client, guild, guild.id, userId, "voice_all_fixed", 1).catch(() => null)
                    if (unlock) {
                        pending.push(unlock)
                        unlocked.add("voice_all_fixed:1")
                    }
                }
            } catch {}
        }

        if (pending.length) await announceRecordUnlocks(client, guild, userId, pending)
    } catch {}
})

client.on("guildMemberRemove", async member => {
    memberFetchState.delete(member.guild.id)
    try {
        const server = await client.db.fetch(member.guild.id).exec()
        const userData = server?.users?.[member.id]
        if (!userData || hasRetainedProgress(userData, server.settings)) return

        await client.db.update(member.guild.id, {
            $unset: { [`users.${member.id}`]: 1 }
        }).exec()
    } catch (error) {
        console.warn(`Could not clean zero-XP data for ${member.id}:`, error)
    }
})

client.on("guildMemberAdd", member => {
    memberFetchState.delete(member.guild.id)
})

// on interaction
client.on("interactionCreate", async int => {
    
    if (!int.guild) return int.reply("¡No puedes usar comandos por MD!")

    if ((int.isButton?.() || int.isStringSelectMenu?.()) && int.customId.startsWith('navidad-canjes:')) {
        return client.commands.get('navidad').run(client, int)
            .catch(error => console.error('[navidad] Panel de canjes', error.message))
    }
    if (int.isButton?.() && int.customId.startsWith('navidad26:')) {
        return require('./classes/ChristmasReminders').interact(client, int)
    }

    // autocompletado de opciones (p. ej. objetos de la tienda en /drops):
    // cada comando expone command.autocomplete(client, int).
    if (typeof int.isAutocomplete === "function" && int.isAutocomplete()) {
        const autoCommand = client.commands.get(int.commandName)
        if (autoCommand?.autocomplete) {
            try {
                await autoCommand.autocomplete(client, int)
            } catch {
                try { await int.respond([]) } catch {}
            }
        }
        return
    }
        
    // for setting changes (solo quien abrió los ajustes puede usar el menú)
    if (int.isStringSelectMenu()) {
        if (int.customId.startsWith("configmenu_")) {
            if (int.customId.split("_")[1] != int.user.id) {
                return new Tools(client, int).denyButton(int)
            }
            let configData = int.values[0].split("_").slice(1)
            let configCmd = (configData[0] == "dir" ? "button:settings_list" : "button:settings_view")
            client.commands.get(configCmd).run(client, int, new Tools(client, int), configData)
        }
        return;
    }

    // also for setting changes (solo quien abrió el ajuste puede enviar el modal)
    else if (int.isModalSubmit()) {
        if (int.customId.startsWith("configmodal")) {
            let modalData = int.customId.split("~")
            if (modalData[2] != int.user.id) {
                return new Tools(client, int).denyButton(int)
            }
            client.commands.get("button:settings_edit").run(client, int, new Tools(client, int), modalData[1])
        }
        return;
    }

    // general commands and buttons
    let foundCommand = client.commands.get(int.isButton() ? `button:${int.customId.split("~")[0]}` : int.commandName)
    if (!foundCommand) return
    else if (foundCommand.metadata.slashEquivalent) foundCommand = client.commands.get(foundCommand.metadata.slashEquivalent) || null
    if (!foundCommand) return

    let tools = new Tools(client, int)

    // dev perm check
    if (foundCommand.metadata.dev && !tools.isDev()) return tools.warn("¡Solo los desarrolladores pueden usar esto!")
    else if (config.lockBotToDevOnly && !tools.isDev()) return tools.warn("¡Solo los desarrolladores pueden usar este bot!")

    try {
        await foundCommand.run(client, int, tools)

        // Logro oculto "Comando escondido": el uso real como slash no pasa por
        // messageCreate, así que se concede aquí (message.js lo cubre si se escribe).
        try {
            if (int.isChatInputCommand?.()) {
                const hiddenCmd = recordsCatalog.allRecords()
                    .find(x => x.record.mechanic?.type === "hidden_command")?.record
                if (hiddenCmd && int.commandName === hiddenCmd.mechanic.commandName) {
                    const unlock = await recordTracker.grantRecord(
                        client, int.guild, int.guild.id, int.user.id,
                        hiddenCmd.id, hiddenCmd.tiers[0].threshold
                    ).catch(() => null)
                    if (unlock) await announceRecordUnlocks(client, int.guild, int.user.id, [unlock])
                }
            }
        } catch {}
    } catch (e) {
    if (e?.code === 10062 || e?.rawError?.code === 10062) return
        console.error(e)

        const errorReply = {
            content: "¡Ha habido un error! Inténtalo de nuevo.",
            ephemeral: true
        }

        try {
            if (int.deferred) await int.editReply(errorReply)
            else if (int.replied) await int.followUp(errorReply)
            else await int.reply(errorReply)
        } catch (replyError) {
            console.error("Could not send interaction error reply:", replyError)
        }
    }
})

client.on('error', e => console.warn(e))
client.on('warn', e => console.warn(e))

process.on('uncaughtException', e => console.warn(e))
process.on('unhandledRejection', (e, p) => console.warn(e))

// graceful shutdown: disconnect db and client before exiting
function shutdown(signal) {
    console.info(`Received ${signal}, shutting down gracefully...`)
    Promise.all([
        client.destroy().catch(() => {}),
        Promise.resolve().then(() => mongoose.disconnect()).catch(() => {})
    ]).finally(() => process.exit(0))
    setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

client.login(process.env.DISCORD_TOKEN)
