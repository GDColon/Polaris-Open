const createAsyncCache = require('./AsyncCache')

// Shared bounded cache; resolve only members needed by the requested page.
module.exports = function createPublicDirectory(client) {
    const cache = createAsyncCache({ ttl: 60000, max: 256 })
    return (guildID, memberList = [], importantRoles = []) => {
        const key = JSON.stringify([guildID, memberList, importantRoles])
        return cache.get(key, async () => {
            return client.shard.broadcastEval(async (cl, xd) => {
                let guild = cl.guilds.cache.get(xd.guildID)
                if (!guild) return null

                let server = {
                    name: guild.name,
                    icon: guild.iconURL({format: "png", dynamic: true}),
                    members: guild.memberCount,
                    owner: guild.ownerId,
                }

                let roles = guild.roles.cache.filter(r => xd.importantRoles.includes(r.id)).sort((a, b) => b.position - a.position).map(x => ({
                    id: x.id,
                    name: x.name,
                    color: x.hexColor
                }))

                // Solo pedimos a Discord los miembros que no estén ya en caché (antes se pedían los 100 cada vez)
                // Los que ya se fueron del servidor nunca entran en caché y se volvían a pedir a Discord en
                // cada carga (~500 ms). Se recuerda 10 min que no están para no preguntar otra vez.
                const gone = cl.__goneMembers || (cl.__goneMembers = new Map())
                const now = Date.now()
                let missing = xd.members.filter(id => !guild.members.cache.has(id) && !((gone.get(id) || 0) > now))
                if (missing.length) {
                    await guild.members.fetch({ user: missing, time: 4000 }).catch(() => null)
                    missing.forEach(id => { if (!guild.members.cache.has(id)) gone.set(id, now + 10 * 60 * 1000) })
                }
                let members = await Promise.resolve(xd.members.map(id => guild.members.cache.get(id)).filter(Boolean)).then(list => list.map(x => ({
                    id: x.user.id,
                    username: x.user.username,
                    displayName: x.user.displayName,
                    discriminator: x.user.discriminator || "0",
                    nickname: x.nickname,
                    avatar: x.displayAvatarURL({ extension: "webp", forceStatic: true, size: 128 }),
                    color: x.displayHexColor,
                    roles: x.roles.cache.filter(r => xd.importantRoles.includes(r.id)).map(r => r.id),
                    topRole: (x.roles.hoist || x.roles.highest)?.id == guild.id ? null : (x.roles.hoist || x.roles.highest)?.name || null,
                    isOwner: x.id == guild.ownerId
                }) )).catch((() => []))

                return { server, roles, members }

            }, { context: { members: memberList, guildID, importantRoles } })
            .then(x => x.find(r => r)) // filter out empty shards
        })
    }
}
