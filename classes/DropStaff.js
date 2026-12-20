const {createHash,timingSafeEqual}=require('node:crypto')
const Drops=require('./Drops')
const active=guild=>guild===Drops.MAIN_GUILD_ID && process.env.STAFF_DROP_POLICY_ENABLED==='1'
async function rank(actor,request=fetch) {
    if (!/^\d{5,25}$/.test(String(actor)) || !process.env.INTERNAL_API_KEY) return {read:false,manage:false}
    try {
        const result=await request(new URL('/api/panel/access/'+actor,process.env.TS_API_URL||'http://127.0.0.1:4322'),{headers:{'x-internal-key':process.env.INTERNAL_API_KEY},redirect:'error',signal:AbortSignal.timeout(2500)})
        const data=result.ok && await result.json()
        return {read:data?.allowed===true,manage:data?.allowed===true && data.canManageDrops===true}
    } catch {return {read:false,manage:false}}
}
async function permissions(interaction) {
    const guildId=interaction.guildId || interaction.guild?.id
    if(active(guildId)) return rank(interaction.user.id)
    const member=await interaction.guild?.members?.fetch({user:interaction.user.id,force:true}).catch(()=>null)
    return {read:Drops.canUseDrops({guildId,memberRoles:member?.roles?.cache,readOnly:true}),manage:Drops.canUseDrops({guildId,memberRoles:member?.roles?.cache})}
}
async function guard(interaction,write=true) {
    if ((interaction.guildId || interaction.guild?.id)!==Drops.MAIN_GUILD_ID) return true
    const result=await permissions(interaction)
    if (write?result.manage:result.read) return true
    const message={content:'Permiso insuficiente en TS.',ephemeral:true}
    if(interaction.deferred || interaction.replied)await interaction.followUp(message).catch(()=>{})
    else await interaction.reply(message).catch(()=>{})
    return false
}
function register(app,client) {
    const route=async(req,res)=>{
        const guild=Drops.MAIN_GUILD_ID,key=process.env.INTERNAL_API_KEY
        if(!active(guild))return res.status(503).json({error:'La gestión de drops está pausada.'})
        const hash=s=>createHash('sha256').update(String(s||'')).digest()
        if(!key||!timingSafeEqual(hash(key),hash(req.get('x-internal-key'))))return res.status(401).json({error:'No autorizado.'})
        const actor=String(req.get('x-discord-id')||'')
        if(!(await rank(actor)).manage)return res.status(403).json({error:'Se requiere Instructor o superior.'})
        try {
            const body=req.body||{},code=String(req.params.code||'').toUpperCase()
            if(req.method!=='POST' && !/^[A-Z0-9]{6,12}$/.test(code))return res.status(400).json({error:'Código no válido.'})
            if(body.reward && (req.method!=='POST' || body.reward.kind)) {
                if(!['xp','coins','role','item'].includes(body.reward.kind))return res.status(400).json({error:'Premio no válido.'})
                if(body.reward.kind==='role'){
                    const roleId=String(body.reward.roleId||'')
                    const roles=await client.shard.broadcastEval(async(cl,ctx)=>{
                        const guild=cl.guilds.cache.get(ctx.guild)
                        if(!guild)return null
                        const [member,bot,role]=await Promise.all([guild.members.fetch({user:ctx.actor,force:true}),guild.members.fetchMe(),guild.roles.fetch(ctx.roleId,{force:true})])
                        if(!role||role.managed||role.id===guild.id||!bot.permissions.has('ManageRoles')||bot.roles.highest.comparePositionTo(role)<=0||ctx.actor!==guild.ownerId && member.roles.highest.comparePositionTo(role)<=0||ctx.danger.some(p=>role.permissions.has(p)))return null
                        return {id:role.id,name:role.name}
                    },{context:{guild,actor,roleId,danger:Drops.ROLE_DANGEROUS_PERMS}})
                    const role=roles.find(Boolean)
                    if(!role)return res.status(400).json({error:'El rol no se puede entregar.'})
                    body.reward.roleName=role.name
                }
                if(body.reward.kind==='item'){
                    const item=(await Drops.fetchBoatStore(guild)).find(i=>i.id===body.reward.itemId)
                    if(!item)return res.status(400).json({error:'Objeto no disponible en la tienda.'})
                    const itemError=Drops.boatItemDropError(item,Number(body.reward.amount)||1)
                    if(itemError)return res.status(400).json({error:itemError})
                    try { await Drops.validateBoatDropItems(guild,[{id:item.id,qty:Number(body.reward.amount)||1}]) }
                    catch(error) { if(error.code==='item-unavailable')return res.status(400).json({error:error.message});throw error }
                    body.reward.itemName=item.name
                }
            }
            const result=await Drops.manageDrop(client,guild,actor,req.method,code,body)
            return res.status(result.status||200).json(result)
        }catch{return res.status(503).json({error:'Levelling no pudo completar la operación.'})}
    }
    app.post('/internal/staff/drops',route)
    app.patch('/internal/staff/drops/:code',route)
    app.delete('/internal/staff/drops/:code',route)
}
module.exports={active,rank,permissions,guard,register}
