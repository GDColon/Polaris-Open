// Shared snapshots: the interactive web can refresh in the background, while
// machine resources wait for an expired snapshot to refresh (fail closed).
module.exports = function createLeaderboardCache({ load, onLoad = () => {}, onError = console.error, ttl = 60000, max = 100, now = Date.now }) {
    const entries = new Map()
    function refresh(key) {
        const entry = entries.get(key) || {}
        if (entry.pending) return entry.pending
        entry.pending = Promise.resolve().then(() => load(key)).then(data => {
            entry.data = data
            entry.at = now()
            onLoad(key, data)
            return data
        }).finally(() => { entry.pending = null })
        if (!entries.has(key) && entries.size >= max) {
            const removable = [...entries].find(([, item]) => !item.pending)
            if (removable) entries.delete(removable[0])
        }
        entries.set(key, entry)
        return entry.pending
    }
    return {
        refresh,
        peek: key => entries.get(key),
        get(key, { fresh = false } = {}) {
            const entry = entries.get(key)
            if (!entry || entry.data === undefined || entry.at === undefined) return refresh(key)
            if (now() - entry.at >= ttl) {
                const pending = refresh(key)
                if (fresh) return pending
                pending.catch(onError)
            }
            return Promise.resolve(entry.data)
        },
    }
}
