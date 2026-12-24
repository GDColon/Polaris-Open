const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { fmt } = require('./ChristmasMissions')

const colors = {
    verde: 0x55df74, azul: 0x469fff, morado: 0xd577ff, rojo: 0xff524b, oro: 0xffbf22,
    saco: 0xffab29, arbol: 0xffd457, inocentes: 0xaf65ff, reloj: 0xffad43,
    fuegos: 0xffdb55, estrella: 0xffbb39, corona: 0xffdb66,
}
const boxes = { verde: 'verde', azul: 'azul', morado: 'rosa', rojo: 'rojo', oro: 'oro' }
const assets = join(__dirname, '../app/assets')
function poster(day) {
    const { coins, xp, roles, joker } = day.prize
    const prizes = [
        coins && fmt(coins) + (coins === 1 ? ' moneda' : ' monedas'),
        xp && fmt(xp) + ' XP', ...roles.map(r => r.name), joker && 'Comodín de Navidad',
    ].filter(Boolean)
    const alt = `${day.date} - ${day.title}. Premio: ${prizes.join(' + ')}`
    return { alt, prizes, color: colors[day.art], art: day.art }
}

// Load the renderer only when the bot actually publishes a notice.
async function render(day) {
    const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas')
    const { prizes, color, art } = poster(day)
    if (!GlobalFonts.has('TSLilita')) {
        GlobalFonts.registerFromPath(join(assets, 'fonts/lilita-one-latin-400-normal.woff2'), 'TSLilita')
    }
    const svg = (key, w, h) => {
        const source = readFileSync(join(assets, 'navidad', key + '.svg'), 'utf8')
        return loadImage(Buffer.from(source.replace('<svg ', `<svg width="${w}" height="${h}" `)))
    }
    const [sky, gift, coin, xp] = await Promise.all([
        svg('valle', 1120, 396),
        boxes[art] ? loadImage(join(assets, 'navidad', boxes[art] + '.png')) : svg(art, 355, 342),
        loadImage(join(assets, 'navidad/moneda.png')), loadImage(join(assets, 'icons/xp.png')),
    ])
    const canvas = createCanvas(1120, 396)
    const ctx = canvas.getContext('2d')
    const accent = '#' + color.toString(16).padStart(6, '0')
    const fill = (x, y, w, h, r, paint) => {
        ctx.fillStyle = paint
        ctx.beginPath()
        ctx.roundRect(x, y, w, h, r)
        ctx.fill()
    }
    ctx.drawImage(sky, 0, 0, 1120, 396)
    const shade = ctx.createLinearGradient(0, 0, 1120, 0)
    shade.addColorStop(0, '#0b164ef7')
    shade.addColorStop(.52, '#102467df')
    shade.addColorStop(1, '#12245611')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 1120, 396)
    ctx.save()
    ctx.translate(907, 197)
    const glow = ctx.createRadialGradient(0, 0, 30, 0, 0, 252)
    glow.addColorStop(0, accent)
    glow.addColorStop(1, accent + '00')
    ctx.fillStyle = glow
    ctx.fillRect(-252, -252, 504, 504)
    for (let i = 0; i < 12; i++) {
        ctx.rotate(Math.PI / 6)
        const beam = ctx.createLinearGradient(0, 0, 280, 0)
        beam.addColorStop(0, '#ffffff99')
        beam.addColorStop(1, '#ffffff00')
        ctx.fillStyle = beam
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.lineTo(280, 10)
        ctx.lineTo(280, 62)
        ctx.fill()
    }
    ctx.rotate(.13)
    ctx.shadowColor = '#040b4070'
    ctx.shadowOffsetY = 10
    const w = 286 * gift.width / gift.height
    ctx.drawImage(gift, -w / 2, -143, w, 286)
    ctx.restore()
    const label = (str, x, y, size, paint, width) => {
        ctx.font = `${size}px TSLilita`
        ctx.fillStyle = paint
        ctx.textBaseline = 'middle'
        ctx.fillText(str, x, y, width)
    }
    const twoRows = prizes.length > 2
    const top = twoRows ? 42 : 75
    fill(48, top, 132, 47, 10, accent)
    ctx.textAlign = 'center'
    label(day.date.toUpperCase(), 114, top + 24, 34, '#101632', 115)
    ctx.textAlign = 'left'
    label(day.tasks.length === 2 ? '2 OBJETIVOS' : '1 OBJETIVO', 202, top + 24, 34, '#e2eeff', 440)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12
    ctx.strokeStyle = '#080f36'
    ctx.font = '92px TSLilita'
    ctx.strokeText(day.title, 46, top + 111, 681)
    label(day.title, 46, top + 111, 92, '#ffffff', 681)
    const size = twoRows ? 34 : 43
    let x = 48, y = top + 177
    for (const text of prizes) {
        const icon = / monedas?$/.test(text) ? coin : text.endsWith(' XP') ? xp : null
        ctx.font = `${size}px TSLilita`
        const space = icon ? size + 10 : 0
        const width = Math.ceil(ctx.measureText(text).width) + space + 38
        if (x + width > 747) { x = 48; y += 74 }
        if (y + 64 > canvas.height || width > 699) throw Error('Premio demasiado largo para la imagen')
        fill(x, y, width, 64, 15, '#061334e8')
        ctx.lineWidth = 2
        ctx.strokeStyle = '#a4bcff80'
        ctx.stroke()
        if (icon) ctx.drawImage(icon, x + 17, y + 32 - size / 2, size, size)
        label(text, x + 19 + space, y + 33, size, '#fff', width - space - 35)
        x += width + 12
    }
    return canvas.encode('jpeg', 90)
}

module.exports = { poster, render }
