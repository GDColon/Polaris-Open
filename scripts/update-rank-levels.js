// node scripts/update-rank-levels.js          -> vista previa
// node scripts/update-rank-levels.js --apply  -> guardar los nuevos umbrales
// Añade --sync para reasignar también los roles afectados en Discord.
const ranks = require('../consts/ranks.js')

const targets = [
    { ...ranks.find(rank => rank.rank === 'legendary').roles[2], level: 85 },
    ...ranks.find(rank => rank.rank === 'masters').roles.map((role, index) => ({
        ...role, level: 95 + index * 10,
    })),
    { ...ranks.find(rank => rank.rank === 'pro').roles[0], level: 125 },
]

function planRewards(rewards) {
    if (!Array.isArray(rewards)) throw new Error('No hay roles de recompensa configurados.')
    for (const target of targets) {
        if (rewards.filter(role => role.id === target.id).length !== 1) {
            throw new Error(`Debe existir exactamente una recompensa para ${target.name}.`)
        }
    }
    return rewards.map(role => {
        const target = targets.find(target => target.id === role.id)
        return target ? { ...role, level: target.level } : { ...role }
    })
}

async function main() {
    const args = process.argv.slice(2)
    if (args.some(arg => !['--apply', '--sync'].includes(arg))) throw new Error('Uso: node scripts/update-rank-levels.js [--apply] [--sync]')
    require('dotenv').config()
    const { MongoClient } = require('mongoose').mongo
    const uri = process.env.MONGO_DB_URI || (process.env.MONGO_DB_IP && `mongodb://${process.env.MONGO_DB_IP}`)
    if (!uri) throw new Error('Falta la configuración de MongoDB en .env.')
    const options = { serverSelectionTimeoutMS: 8000, connectTimeoutMS: 8000 }
    if (!process.env.MONGO_DB_URI) options.auth = {
        username: process.env.MONGO_DB_USERNAME, password: process.env.MONGO_DB_PASSWORD,
    }
    const client = new MongoClient(uri, options)
    try {
        await client.connect()
        const collection = client.db(process.env.MONGO_DB_NAME || 'polaris').collection('servers')
        const docs = await collection.find({
            'settings.rewards.id': { $all: targets.map(role => role.id) },
        }, { projection: { settings: 1, ...(args.includes('--sync') ? { users: 1 } : {}) } }).toArray()
        if (docs.length !== 1) throw new Error(`Se esperaba un único servidor con estos roles; encontrados: ${docs.length}.`)
        const doc = docs[0]
        const previous = doc.settings.rewards
        const next = planRewards(previous)
        console.log(`Servidor: ${doc._id}`)
        console.table(targets.map(target => ({
            rango: target.name,
            anterior: previous.find(role => role.id === target.id).level,
            nuevo: target.level,
        })))
        if (JSON.stringify(previous) === JSON.stringify(next)) {
            console.log('Los umbrales ya están actualizados.')
            if (args.includes('--sync')) await syncRanks(doc, args.includes('--apply'))
            return
        }
        if (!args.includes('--apply')) {
            console.log('Vista previa. Ejecuta con --apply para guardar.')
            return
        }
        const result = await collection.updateOne({
            _id: doc._id, 'settings.rewards': previous,
        }, { $set: { 'settings.rewards': next, 'info.lastUpdate': Date.now() } })
        if (result.modifiedCount !== 1) throw new Error('La configuración cambió durante la actualización. Vuelve a ejecutar el script.')
        const saved = await collection.findOne({ _id: doc._id }, { projection: { 'settings.rewards': 1 } })
        if (targets.some(target => saved.settings.rewards.find(role => role.id === target.id)?.level !== target.level)) {
            throw new Error('No se pudieron verificar los umbrales guardados.')
        }
        console.log('Umbrales guardados y verificados.')
        if (args.includes('--sync')) await syncRanks({ ...doc, settings: { ...doc.settings, rewards: next } }, true)
        else console.log('Ejecuta con --apply --sync, o usa /syncall en Discord, para reasignar los roles existentes.')
    } finally {
        await client.close()
    }
}

async function syncRanks(doc, apply) {
    const { REST, Routes } = require('discord.js')
    const Tools = require('../classes/Tools.js')
    if (!process.env.DISCORD_TOKEN) throw new Error('Falta DISCORD_TOKEN para sincronizar los roles.')
    const rest = new REST({ version: '10', retries: 2, timeout: 15000 }).setToken(process.env.DISCORD_TOKEN)
    const tools = new Tools({})
    const allRoles = await rest.get(Routes.guildRoles(doc._id))
    for (const target of targets) {
        if (!allRoles.some(role => role.id === target.id)) throw new Error(`No existe el rol ${target.name} en Discord.`)
    }
    let updated = 0
    let unchanged = 0
    let absent = 0
    let failed = 0
    for (const [userId, data] of Object.entries(doc.users || {})) {
        const xp = Number(data?.xp)
        if (!Number.isFinite(xp) || xp <= 0) continue
        const level = tools.getLevel(xp, doc.settings)
        if (level < 85 || level >= 125) continue
        try {
            const member = await rest.get(Routes.guildMember(doc._id, userId))
            if (member.user.bot) continue
            const check = tools.checkLevelRoles(allRoles, member.roles.map(id => ({ id })), level, doc.settings.rewards)
            // Limitar los cambios a los cinco roles de esta migración.
            const missing = check.missing.filter(role => targets.some(target => target.id === role.id))
            const incorrect = check.incorrect.filter(role => targets.some(target => target.id === role.id))
            if (!missing.length && !incorrect.length) { unchanged++; continue }
            if (apply) {
                for (const role of missing) await rest.put(Routes.guildMemberRole(doc._id, userId, role.id), { reason: 'Ajuste de rangos: 85 / 95 / 105 / 115 / 125' })
                for (const role of incorrect) await rest.delete(Routes.guildMemberRole(doc._id, userId, role.id), { reason: 'Ajuste de rangos: 85 / 95 / 105 / 115 / 125' })
            }
            updated++
        } catch (error) {
            if (error.code === 10007) absent++
            else { failed++; console.error(`Miembro ${userId}: ${error.message}`) }
        }
    }
    console.log(JSON.stringify({ modo: apply ? 'aplicado' : 'vista previa', actualizados: updated, sinCambios: unchanged, fueraDelServidor: absent, fallidos: failed }))
    if (failed) throw new Error(`No se pudieron sincronizar ${failed} miembros. Vuelve a ejecutar --apply --sync.`)
}

if (require.main === module) main().catch(error => {
    console.error(`${error.name}: ${error.message}`.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/g, '[URI oculta]'))
    process.exitCode = 1
})

module.exports = { targets, planRewards }
