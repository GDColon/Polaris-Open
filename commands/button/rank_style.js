const rank = require('../slash/rank.js')
const ranks = require('../../consts/ranks')
const path = require('node:path')
const { AttachmentBuilder, MessageFlags } = require('discord.js')

module.exports = {
    metadata: { name: 'button:rank_style' },
    async run(client, int, tools) {
        const [, ownerId, targetId, style] = int.customId.split('~')
        if (ownerId !== int.user.id) {
            return int.reply({ content: 'Abre tu propio /rank para cambiar tu estilo.', flags: MessageFlags.Ephemeral })
        }
        if (!/^\d{17,20}$/.test(targetId || '') || !['old', 'new'].includes(style)) return
        await int.deferUpdate()
        const save = client.db.update(int.guild.id, {
            $set: { [`users.${int.user.id}.rankStyle`]: style }
        }).exec()
        const components = int.message?.components?.map(c => c.toJSON())
        const container = components?.find(c => c.type === 17)
        if (container) {
            const mediaUpdate = {}
            const modern = style === 'new'
            const section = container.components.find(c => c.type === 9)
            const text = section?.components?.find(c => c.type === 10)
            const tier = ranks.find(r => r.roles.some(role => text?.content.includes(`<@&${role.id}>`)))
            const role = tier?.roles.find(role => text.content.includes(`<@&${role.id}>`))
            if (role) {
                const item = container.components.find(c => c.type === 12)?.items?.[0]
                if (item && tier.banner.legacyUrl) {
                    const name = modern ? tier.banner.url : tier.banner.legacyUrl
                    item.media = { url: 'attachment://' + name }
                    mediaUpdate.attachments = []
                    mediaUpdate.files = [new AttachmentBuilder(path.join(__dirname, '../../assets/banners', name), { name })]
                }
                text.content = text.content.replace(/^## <a?:[^>]+>/, `## ${modern ? role.emoji : (role.legacyEmoji || role.emoji)}`)
                container.accent_color = parseInt((modern ? tier.color : tier.legacyColor).slice(1), 16)
            }
            const row = container.components.find(c => c.type === 1 && c.components.some(b => b.custom_id?.startsWith('rank_style~')))
            const button = row?.components.find(b => b.custom_id?.startsWith('rank_style~'))
            if (button) {
                button.custom_id = `rank_style~${ownerId}~${targetId}~${modern ? 'old' : 'new'}`
                button.label = modern ? 'Cambiar a Vista Legacy' : 'Cambiar a Vista Predeterminada'
                const emoji = modern ? (role?.legacyEmoji || role?.emoji) : role?.emoji
                const match = emoji?.match(/<(a?):([^:]+):(\d+)>/)
                if (match) button.emoji = { animated: !!match[1], name: match[2], id: match[3] }
                await Promise.all([save, int.message.edit({ ...mediaUpdate, components, allowedMentions: { parse: [] } })])
                return
            }
        }
        await save
        return rank.run(client, int, tools, { targetId, style, update: true })
    }
}
