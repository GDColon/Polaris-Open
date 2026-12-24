const Drops = require('./Drops')
const { guild } = require('./ChristmasMissions')
const { eventRoleIds } = require('../config.json')
const roles = {
    elfo: { id: eventRoleIds[4], excludes: eventRoleIds.slice(0, 5), name: 'Elfo Navideño' },
    distintivo: { id: eventRoleIds[5], excludes: [eventRoleIds[5]], name: 'Distintivo Invernal' },
}
// Preserve access for any stickers already earned in the previous schedule.
const stickers = { pino: 'Feliz Navidad', bromista: '¡Inocente!', doce: 'Las doce', estrella: 'Estrella fugaz', corona: 'Corona de Reyes' }

function parse(row, prices) {
    const { monedas: coins = 0, roles: names = [], xp = 0, comodin: joker = false } = row
    if (!Array.isArray(names) || new Set(names).size !== names.length ||
        !Number.isSafeInteger(coins) || coins < 0 || !(coins || names.length || xp || joker) ||
        !Number.isSafeInteger(xp) || xp < 0 || typeof joker !== 'boolean') throw Error('Premio de Navidad incorrecto')
    const rewards = names.map(key => {
        if (!Object.hasOwn(roles, key) || !roles[key].id || !Number.isSafeInteger(prices[key]) || prices[key] < 0)
            throw Error('Revisa el rol de Navidad y su compensación')
        return { key, name: roles[key].name, value: prices[key] }
    })
    return { coins, roles: rewards, xp, joker }
}

async function prepare(client, user, prize, deps) {
    if (!prize.roles.length) return prize
    const member = await (deps.getMember || Drops.getStoreMember)(client, guild, user, client.user?.id)
    let coins = prize.coins
    const resolved = prize.roles.map(r => {
        const role = roles[r.key]
        if (role.excludes.some(id => member.roles.includes(id))) {
            coins += r.value
            return { ...r, replaced: true }
        }
        if (!member.allowedRoles.includes(role.id)) throw Error('role-unavailable')
        return r
    })
    return { ...prize, roles: resolved, coins }
}

async function deliver(client, collection, day, user, _id, deps) {
    const release = async () => {
        await collection.deleteOne({ _id, status: 'pending' })
        return 'offline'
    }
    let prize
    try {
        prize = await prepare(client, user, day.prize, deps)
    } catch (error) {
        console.error('[navidad] Revisar roles', _id, error.message)
        return release()
    }
    if (prize.coins && !deps.pay && !Drops.boatEnabled()) return release()
    await collection.updateOne({ _id }, { $set: { prize, coins: prize.coins } })
    if (prize.coins) {
        try {
            await (deps.pay || Drops.addBoatCoins)(guild, user, prize.coins, 'Navidad 2026 · ' + _id)
        } catch (error) {
            if (/^boat-(400|401|403|404|429|disabled)$/.test(error.message)) return release()
            console.error('[navidad] Revisar ingreso', _id, error.message)
            return 'pending'
        }
        await collection.updateOne({ _id }, { $set: { credited: true } })
    }
    // Never release after an external side effect. Keep a receipt of each step for staff.
    for (const role of prize.roles.filter(r => !r.replaced)) {
        try {
            await (deps.grant || Drops.grantEventRole)(client, guild, user, roles[role.key].id)
            await collection.updateOne({ _id }, { $addToSet: { delivered: role.key } })
        } catch (error) {
            console.error('[navidad] Revisar entrega', _id, role.key, error.message)
            return 'pending'
        }
    }
    if (prize.xp) {
        try {
            // As with /drops, increment all three totals in one operation.
            const prefix = 'users.' + user + '.'
            const updated = await client.db.update(guild, { $inc: {
                [prefix + 'xp']: prize.xp,
                [prefix + 'monthlyXP']: prize.xp,
                [prefix + 'dailyXP']: prize.xp,
            } }, { projection: { _id: 1 } }).exec()
            if (!updated) throw Error('guild-not-found')
        } catch (error) {
            console.error('[navidad] Revisar XP', _id, error.message)
            return 'pending'
        }
    }
    await collection.updateOne({ _id }, { $set: { status: 'paid' } })
    return 'paid'
}
module.exports = { parse, deliver, stickers }
