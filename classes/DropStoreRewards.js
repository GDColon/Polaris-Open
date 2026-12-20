// Entrega de objetos de tienda sin convertir acciones de uso en compras.
const unavailable = message => Object.assign(new Error(message), { code: 'item-unavailable' })
const onBuy = value => (Number(value.trigger_flags ?? 1) & 1) !== 0
const ids = value => Array.isArray(value.ids) ? value.ids.map(String) : []
const quantity = (value, id) => Number(value.quantities?.[id] ?? 1)

function configurationError(item) {
    if (item.is_inventory) return null
    if (item.outcome_pools?.some(onBuy)) return 'Los premios aleatorios de este objeto necesitan una entrega específica.'
    // No ignorar extensiones desconocidas: podrían ser temporizadores.
    const known = ['type', 'trigger_flags', 'ids', 'message', 'balance', 'quantities']
    for (const action of (item.actions || []).filter(onBuy)) {
        if (![1, 2, 3, 4, 5, 6, 7].includes(Number(action.type))) return 'Este objeto incluye una acción desconocida.'
        if (Object.keys(action).some(k => !known.includes(k) && action[k] != null && action[k] !== false && action[k] !== 0 && action[k] !== '')) return 'Este objeto incluye opciones de acción especiales o temporales que todavía no se pueden reproducir.'
        if ([2, 3, 6, 7].includes(Number(action.type)) && !ids(action).length) return 'Este objeto tiene una acción sin destinos.'
        if ([6, 7].includes(Number(action.type)) && ids(action).some(id => !Number.isSafeInteger(quantity(action, id)) || quantity(action, id) < 1)) return 'Este objeto tiene cantidades de acción no válidas.'
        if ([4, 5].includes(Number(action.type)) && (!Number.isSafeInteger(Number(action.balance)) || Number(action.balance) < 0)) return 'Este objeto tiene un importe de acción no válido.'
    }
    for (const requirement of (item.requirements || []).filter(onBuy)) {
        if (![1, 2, 3].includes(Number(requirement.type))) return 'Este objeto incluye un requisito desconocido.'
        if (Number(requirement.type) === 2) {
            if (!Number.isFinite(Number(requirement.balance)) || Number(requirement.balance) < 0) return 'El saldo requerido no es válido.'
        } else if (![1, 2, 3].includes(Number(requirement.match_type)) || !ids(requirement).length) return 'La condición de roles u objetos no es válida.'
        if (Number(requirement.type) === 3 && ids(requirement).some(id => !Number.isSafeInteger(quantity(requirement, id)) || quantity(requirement, id) < 1)) return 'La cantidad requerida no es válida.'
    }
    if (!Number.isSafeInteger(Number(item.price)) || Number(item.price) < 0) return 'El objeto no tiene un precio válido para su alternativa en monedas.'
    return null
}

async function requirementFailure(item, context) {
    for (const requirement of (item.requirements || []).filter(onBuy)) {
        const type = Number(requirement.type)
        if (type === 2) {
            if (await context.balance() < Number(requirement.balance)) return `tu saldo total no alcanza las ${Number(requirement.balance).toLocaleString('es-ES')} monedas requeridas`
            continue
        }
        const matches = []
        for (const id of ids(requirement)) matches.push(type === 1
            ? context.roles.has(id)
            : await context.inventory(id) >= quantity(requirement, id))
        const match = Number(requirement.match_type)
        const passed = match === 1 ? matches.every(Boolean) : match === 2 ? matches.some(Boolean) : !matches.some(Boolean)
        if (!passed) {
            const condition = match === 1 ? 'tener todos los' : match === 2 ? 'tener al menos uno de los' : 'no tener ninguno de los'
            const targets = ids(requirement).map(id => type === 1 ? context.roleNames?.[id] || id : `${quantity(requirement, id)} × ${id}`).join(', ')
            return `no cumples el requisito de ${condition} ${type === 1 ? 'roles' : 'objetos y cantidades'} configurados en la tienda (${targets})`
        }
    }
    return null
}

// Los recibos contienen solo datos serializables. Las compensaciones se
// mantienen en memoria y solo deshacen cambios de esta entrega.
async function prepare({ client, guildId, userId, code, reward, actorId, deps }) {
    const item = await deps.getItem(guildId, reward.id)
    if (typeof item?.is_inventory !== 'boolean') throw unavailable('No se puede determinar cómo se entrega el objeto.')
    const receipt = { itemId: reward.id, name: item.name || reward.name || 'Objeto', qty: reward.qty, kind: item.is_inventory ? 'inventory' : 'actions', details: [] }
    const undo = []
    const revert = async () => {
        const failures = []
        for (const action of [...undo].reverse()) {
            try { await action() } catch (error) { failures.push(error) }
        }
        if (failures.length) throw new AggregateError(failures, 'No se pudieron compensar todas las acciones de tienda.')
    }
    if (item.is_inventory) {
        return async () => {
            await deps.addItem(guildId, userId, reward.id, reward.qty)
            undo.push(() => deps.removeItem(guildId, userId, reward.id, reward.qty))
            return { receipt, revert }
        }
    }
    const error = configurationError(item)
    if (error) throw unavailable(error)
    if (item.expires_at && (!Number.isFinite(Date.parse(item.expires_at)) || Date.parse(item.expires_at) <= Date.now())) throw unavailable('El objeto ha caducado o tiene una caducidad no válida.')
    if (item.max_quantity != null && reward.qty > Number(item.max_quantity)) throw unavailable('La cantidad supera el máximo del objeto.')
    const member = await deps.getMember(client, guildId, userId, actorId)
    const roles = new Set(member.roles)
    const inventory = new Map()
    let balance
    const context = {
        roles, roleNames: member.roleNames,
        balance: async () => balance ??= await deps.getBalance(guildId, userId),
        inventory: async id => {
            if (!inventory.has(id)) inventory.set(id, await deps.getInventory(guildId, userId, id))
            return inventory.get(id)
        },
    }
    const failure = await requirementFailure(item, context)
    if (failure) {
        const coins = Number(item.price) * reward.qty
        if (!Number.isSafeInteger(coins)) throw unavailable('El importe de la alternativa no es válido.')
        return async () => {
            if (coins) {
                await deps.addCoins(guildId, userId, coins, `Alternativa drop ${code}`)
                undo.push(() => deps.addCoins(guildId, userId, -coins, `Reembolso drop ${code}`))
            }
            Object.assign(receipt, { kind: 'coins', coins, reason: failure })
            return { receipt, revert }
        }
    }
    // Todas las lecturas y comprobaciones preceden a las acciones; una caída
    // de Discord/API no se interpreta como incumplimiento de requisitos.
    const actions = (item.actions || []).filter(onBuy)
    let remainingCash = actions.some(a => [4, 5].includes(Number(a.type))) ? await deps.getCash(guildId, userId) : 0
    const remainingItems = new Map()
    for (const action of actions) {
        const type = Number(action.type)
        if ([2, 3].includes(type)) for (const id of ids(action)) {
            if (!member.allowedRoles.includes(id)) throw new Error('role-unsafe')
        }
        if ([4, 5].includes(type)) {
            remainingCash += Number(action.balance) * reward.qty * (type === 4 ? 1 : -1)
            if (!Number.isSafeInteger(remainingCash) || remainingCash < 0) throw unavailable('No hay efectivo suficiente para ejecutar la acción de retirada de monedas.')
        }
        if ([6, 7].includes(type)) for (const id of ids(action)) {
            if (!remainingItems.has(id)) remainingItems.set(id, await context.inventory(id))
            const remaining = remainingItems.get(id) + quantity(action, id) * reward.qty * (type === 6 ? 1 : -1)
            if (!Number.isSafeInteger(remaining) || remaining < 0) throw unavailable('Faltan objetos para ejecutar la acción de retirada.')
            remainingItems.set(id, remaining)
        }
    }
    return async () => {
        try {
            for (const action of actions) {
                const type = Number(action.type)
                if (type === 1 && action.message?.content) receipt.details.push(String(action.message.content).slice(0, 1000))
                if ([2, 3].includes(type)) for (const id of ids(action)) {
                    const adding = type === 2
                    if (roles.has(id) === adding) continue
                    await (adding ? deps.grantRole : deps.revokeRole)(client, guildId, userId, id)
                    undo.push(() => (adding ? deps.revokeRole : deps.grantRole)(client, guildId, userId, id))
                    if (adding) roles.add(id)
                    else roles.delete(id)
                    receipt.details.push(`${adding ? 'Rol recibido' : 'Rol retirado'}: ${member.roleNames[id] || id}`)
                }
                if ([4, 5].includes(type)) {
                    const amount = Number(action.balance) * reward.qty * (type === 4 ? 1 : -1)
                    await deps.addCash(guildId, userId, amount, `Acción drop ${code}`)
                    undo.push(() => deps.addCash(guildId, userId, -amount, `Reembolso drop ${code}`))
                    receipt.details.push(`${amount >= 0 ? '+' : ''}${amount.toLocaleString('es-ES')} monedas en efectivo`)
                }
                if ([6, 7].includes(type)) for (const id of ids(action)) {
                    const amount = quantity(action, id) * reward.qty
                    const adding = type === 6
                    await (adding ? deps.addItem : deps.removeItem)(guildId, userId, id, amount)
                    undo.push(() => (adding ? deps.removeItem : deps.addItem)(guildId, userId, id, amount))
                    receipt.details.push(`${adding ? 'Objetos recibidos' : 'Objetos retirados'}: ${amount} × ${id}`)
                }
            }
        } catch (error) {
            try { await revert() } catch (rollbackError) { console.error('[drops:rollback-store]', rollbackError.message) }
            throw error
        }
        return { receipt, revert }
    }
}

async function deliver(options) { return (await prepare(options))() }
module.exports = { configurationError, requirementFailure, prepare, deliver }
