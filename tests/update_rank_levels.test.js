const { test } = require('node:test')
const assert = require('node:assert/strict')
const { targets, planRewards } = require('../scripts/update-rank-levels.js')
const Tools = require('../classes/Tools.js')

test('actualiza los cinco umbrales, conserva las opciones y es idempotente', () => {
    const rewards = [{ id: 'otro', level: 80 }, ...targets.map((role, index) => ({
        id: role.id, level: 85 + index * 5, keep: false, noSync: true,
    }))]
    const original = structuredClone(rewards)
    const updated = planRewards(rewards)
    assert.deepEqual(updated.map(role => role.level), [80, 85, 95, 105, 115, 125])
    assert.deepEqual(updated.map(role => [role.keep, role.noSync]), rewards.map(role => [role.keep, role.noSync]))
    assert.deepEqual(rewards, original)
    assert.deepEqual(planRewards(updated), updated)
})

test('rechaza recompensas ausentes o duplicadas', () => {
    assert.throws(() => planRewards(targets.slice(1)), /exactamente una/)
    assert.throws(() => planRewards([...targets, targets[0]]), /exactamente una/)
})

test('el selector de roles del bot respeta cada frontera nueva', () => {
    const tools = new Tools({})
    const rewards = planRewards(targets.map(({ id, level }) => ({ id, level })))
    for (let index = 1; index < targets.length; index++) {
        const target = targets[index]
        assert.equal(tools.getRolesForLevel(target.level - 1, rewards)[0].id, targets[index - 1].id)
        assert.equal(tools.getRolesForLevel(target.level, rewards)[0].id, target.id)
    }
})
