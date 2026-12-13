const { TOP_VIEWS, periodContext, rankedRows } = require('../classes/WebLeaderboard')
const { publicRecords } = require('../classes/PublicRecords')
const ranks = require('../consts/ranks')

class PublicError extends Error {
    constructor(status, code, message) { super(message); this.status = status; this.code = code }
}

function createPublicData({ tools, getSnapshot, getDirectory }) {
    const indexes = new WeakMap()
    async function snapshot() {
        const { data, updatedAt } = await getSnapshot()
        if (!data?.settings) throw new PublicError(503, 'unavailable', 'Datos temporalmente no disponibles.')
        const settings = data.settings
        if (!settings.enabled || settings.leaderboard?.disabled || settings.leaderboard?.private) {
            throw new PublicError(403, 'not_public', 'La clasificación no está disponible públicamente.')
        }
        return { data, updatedAt: new Date(updatedAt).toISOString(), context: { ...periodContext(), info: data.info } }
    }

    function ranking({ data, context }, sort) {
        const settings = data.settings
        let cached = indexes.get(data)
        if (!cached) { cached = new Map(); indexes.set(data, cached) }
        const key = `${sort}|${context.today}|${context.month}|${settings.leaderboard.minLevel}|${settings.leaderboard.maxEntries}`
        if (cached.has(key)) return cached.get(key)
        const minimum = settings.leaderboard.minLevel > 1 ? tools.xpForLevel(settings.leaderboard.minLevel, settings) : 0
        const eligible = rankedRows(data, sort, context).filter(row => row.xp > minimum)
        const rows = settings.leaderboard.maxEntries > 0 ? eligible.slice(0, settings.leaderboard.maxEntries) : eligible
        const result = { rows, byId: new Map(rows.map(row => [row.id, row])) }
        cached.set(key, result)
        return result
    }

    function roleIds(settings) {
        return [...new Set([
            ...(settings.leaderboard.hideRoles ? [] : settings.rewards.filter(role => role.level <= settings.maxLevel)),
            ...(settings.hideMultipliers ? [] : settings.multipliers.roles),
        ].map(role => role.id))]
    }

    async function directory(ids, settings) {
        const result = await getDirectory(ids, roleIds(settings))
        if (!result) throw new PublicError(503, 'unavailable', 'Datos de Discord temporalmente no disponibles.')
        return result
    }

    function rewards(settings, roles) {
        if (settings.leaderboard.hideRoles) return []
        return settings.rewards.filter(role => role.level <= settings.maxLevel && roles.some(item => item.id === role.id))
            .map(role => ({
                id: role.id,
                name: ranks.flatMap(rank => rank.roles).find(item => item.id === role.id)?.name || roles.find(item => item.id === role.id).name,
                level: role.level,
                xp: tools.xpForLevel(role.level, settings),
                multiplier: settings.hideMultipliers ? null : tools.getIndividualRoleMultiplier(role.id, settings),
            })).sort((a, b) => a.level - b.level)
    }

    function identity(id, members) {
        const member = members.find(item => item.id === id)
        return { id, username: member?.username ?? null, displayName: member?.nickname || member?.displayName || member?.username || null, missing: !member }
    }

    function summary(row, settings, members, rewardList) {
        const level = tools.getLevel(row.xp, settings)
        return { ...identity(row.id, members), xp: row.xp, level, rank: row.rank, rankName: rewardList.filter(role => role.level <= level).at(-1)?.name ?? null }
    }

    async function documentation() {
        const state = await snapshot()
        const settings = state.data.settings
        const { roles } = await directory([], settings)
        return {
            updatedAt: state.updatedAt,
            gain: { min: settings.gain.min, max: settings.gain.max, cooldownSeconds: settings.gain.time },
            maxLevel: settings.maxLevel,
            rewardsHidden: !!settings.leaderboard.hideRoles,
            rewards: rewards(settings, roles),
            multipliers: settings.hideMultipliers ? null : {
                rolePriority: settings.multipliers.rolePriority,
                roles: settings.multipliers.roles.filter(role => roles.some(item => item.id === role.id))
                    .map(role => ({ id: role.id, name: roles.find(item => item.id === role.id).name, boost: role.boost })),
            },
            records: publicRecords(),
            metrics: Object.entries(TOP_VIEWS).map(([key, view]) => ({ key, label: view.label, unit: view.unit || '' })),
        }
    }

    async function rankGuide() {
        const guide = await documentation()
        return {
            updatedAt: guide.updatedAt, rewardsHidden: guide.rewardsHidden,
            rewards: guide.rewards, multipliers: guide.multipliers,
        }
    }

    async function leaderboard({ sort, page, limit }) {
        const state = await snapshot()
        const ranked = ranking(state, sort).rows
        const selected = ranked.slice((page - 1) * limit, page * limit)
        const { members, roles } = await directory(selected.map(row => row.id), state.data.settings)
        const rewardList = rewards(state.data.settings, roles)
        return {
            updatedAt: state.updatedAt, timeZone: 'Europe/Madrid',
            sort: { key: sort, label: TOP_VIEWS[sort].label, unit: TOP_VIEWS[sort].unit || '' },
            page, limit, total: ranked.length, pageCount: Math.ceil(ranked.length / limit),
            members: selected.map(row => ({ ...summary(row, state.data.settings, members, rewardList), value: row.statValue })),
        }
    }

    async function member(id) {
        const state = await snapshot()
        const row = ranking(state, 'xp').byId.get(id)
        if (!row) throw new PublicError(404, 'not_found', 'Miembro sin ficha pública disponible.')
        const settings = state.data.settings
        const { members, roles } = await directory([id], settings)
        const rewardList = rewards(settings, roles)
        const user = state.data.users[id]
        const stats = Object.fromEntries(Object.entries(TOP_VIEWS).map(([key, view]) => [key, {
            label: view.label, unit: view.unit || '', value: Number(view.get(user, state.context)) || 0,
            rank: ranking(state, key).byId.get(id)?.rank ?? null,
        }]))
        const level = tools.getLevel(row.xp, settings)
        const nextRank = rewardList.find(role => role.level > level)
        const catalog = publicRecords().flatMap(category => category.records.flatMap(record => record.tiers.map(tier => ({ record, tier }))))
        const completed = catalog.filter(({ record, tier }) => user.records?.[`${record.id}:${tier.threshold}`])
            .map(({ record, tier }) => ({ id: record.id, threshold: tier.threshold, name: tier.name }))
        return {
            updatedAt: state.updatedAt, timeZone: 'Europe/Madrid',
            member: summary(row, settings, members, rewardList), stats,
            progress: {
                nextLevel: level < settings.maxLevel ? { level: level + 1, xpRemaining: tools.xpForLevel(level + 1, settings) - row.xp } : null,
                nextRank: nextRank ? { name: nextRank.name, level: nextRank.level, xpRemaining: nextRank.xp - row.xp } : null,
            },
            records: { completed: completed.length, total: catalog.length, achievements: completed },
        }
    }

    return { documentation, rankGuide, leaderboard, member }
}

module.exports = { createPublicData, PublicError }
