const config = require('../config/records')

const isHidden = category => category.hidden || category.id === 'hidden'
const tierFields = tier => ({ threshold: tier.threshold, xp: tier.xp, name: tier.name, desc: tier.desc })

// Allowlist: mechanics and future internal fields never leave the server.
function categoryFields(category, unlocked, includeHidden) {
    return {
        id: category.id, name: category.name, emoji: category.emoji, desc: category.desc,
        hidden: !!isHidden(category),
        records: category.records.map(record => ({
            id: record.id, label: record.label, emoji: record.emoji,
            unit: record.unit, unitOne: record.unitOne, suffix: record.suffix,
            // The browser needs only the public type for its progress bars.
            mechanic: includeHidden && !isHidden(category) ? { type: record.mechanic?.type } : undefined,
            tiers: record.tiers.map(tier => isHidden(category) && includeHidden && !unlocked[`${record.id}:${tier.threshold}`]
                ? { threshold: tier.threshold, xp: tier.xp, name: 'Record oculto', desc: 'Un secreto aún por descubrir.' }
                : tierFields(tier)),
        })),
    }
}

function publicRecords() {
    return config.categories.filter(category => !isHidden(category)).map(category => categoryFields(category, {}, false))
}

// Conditions are returned only for the signed-in member's own unlocked records.
function webRecords(unlocked = {}) {
    return config.categories.map(category => categoryFields(category, unlocked, true))
}

module.exports = { publicRecords, webRecords }
