const { join } = require('node:path')
const { readFileSync } = require('node:fs')
const { fmt } = require('./ChristmasMissions')

const colors = {
    verde: 0x55df74, azul: 0x469fff, morado: 0xd577ff, rojo: 0xff524b, oro: 0xffbf22,
    saco: 0xb575ff, arbol: 0xffd457, inocentes: 0xaf65ff, reloj: 0xffad43,
    fuegos: 0xffdb55, estrella: 0xffbb39, corona: 0xffdb66,
}
const boxes = { verde: 'verde', azul: 'azul', morado: 'rosa', rojo: 'rojo', oro: 'oro' }
const assets = join(__dirname, '../app/assets')
function poster(day) {
    const { coins, xp, roles, joker } = day.prize
    const prizes = day.art === 'inocentes' ? [] : [
        coins && fmt(coins) + (coins === 1 ? ' moneda' : ' monedas'),
        xp && fmt(xp) + ' XP', ...roles.map(r => r.name), joker && 'Comodín de Navidad',
    ].filter(Boolean)
    const goals = day.tasks.map(t => t.label).join('. ')
    const alt = `${day.date} - ${day.title}. ${goals}.` + (prizes.length ? ' Premio: ' + prizes.join(' + ') : '')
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
        svg('valle', 1120, 520),
        boxes[art] ? loadImage(join(assets, 'navidad', boxes[art] + '.png')) : svg(art, 355, 342),
        loadImage(join(assets, 'navidad/moneda.png')), loadImage(join(assets, 'icons/xp.png')),
    ])
    const canvas = createCanvas(1120, 520)
    const ctx = canvas.getContext('2d')
    const accent = '#' + color.toString(16).padStart(6, '0')
    const fill = (x, y, w, h, r, paint) => {
        ctx.fillStyle = paint
        ctx.beginPath()
        ctx.roundRect(x, y, w, h, r)
        ctx.fill()
    }
    fill(0, 0, 1120, 520, 0, '#13163e')
    ctx.drawImage(sky, 0, 0, 1120, 520)
    fill(0, 0, 1120, 520, 0, accent + '99')
    const shade = ctx.createLinearGradient(0, 0, 1120, 0)
    shade.addColorStop(0, '#091133ef')
    shade.addColorStop(.52, '#101538de')
    shade.addColorStop(1, '#11184616')
    ctx.fillStyle = shade
    ctx.fillRect(0, 0, 1120, 520)
    ctx.save()
    ctx.translate(903, 260)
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
    if (boxes[art]) ctx.rotate(.13)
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
    const two = day.tasks.length > 1
    fill(48, 41, 214, 50, 12, accent)
    ctx.textAlign = 'center'
    label(`#${day.id}  /  ${day.date.toUpperCase()}`, 155, 67, 33, '#101632', 184)
    ctx.textAlign = 'left'
    label(two ? 'COMPLETA LOS DOS OBJETIVOS' : 'MISIÓN DEL DÍA', 283, 67, 30, '#fff', 441)
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12
    ctx.strokeStyle = '#080f36'
    ctx.font = '82px TSLilita'
    ctx.strokeText(day.title, 46, 153, 677)
    label(day.title, 46, 153, 82, '#ffffff', 677)
    fill(48, 213, 624, 4, 2, accent)
    const lines = []
    const size = two ? 38 : 43
    ctx.font = `${size}px TSLilita`
    for (const task of day.tasks) {
        let line = '', first = true
        for (const word of task.label.split(' ')) {
            if (line && ctx.measureText(line + ' ' + word).width > 635) {
                lines.push({ line, first })
                first = false
                line = ''
            }
            line += (line ? ' ' : '') + word
        }
        lines.push({ line, first })
    }
    const step = Math.min(size + 6, 164 / lines.length)
    let y = (prizes.length > 2 ? 286 : prizes.length ? 311 : 354) - (lines.length - 1) * step / 2
    for (const { line, first } of lines) {
        if (two && first) fill(50, y - 7, 14, 14, 7, accent)
        label(line, two ? 82 : 48, y, Math.min(step, size), '#fff', 635)
        y += step
    }
    const chip = prizes.length > 2 ? 32 : 38
    let x = 48
    y = prizes.length > 2 ? 347 : 401
    for (const text of prizes) {
        const icon = / monedas?$/.test(text) ? coin : text.endsWith(' XP') ? xp : null
        ctx.font = `${chip}px TSLilita`
        const space = icon ? chip + 10 : 0
        const width = Math.ceil(ctx.measureText(text).width) + space + 38
        if (x + width > 747) { x = 48; y += 74 }
        if (y + 64 > canvas.height || width > 699) throw Error('Premio demasiado largo para la imagen')
        fill(x, y, width, 64, 15, '#061334e8')
        ctx.lineWidth = 2
        ctx.strokeStyle = accent
        ctx.stroke()
        if (icon) ctx.drawImage(icon, x + 17, y + 32 - chip / 2, chip, chip)
        label(text, x + 19 + space, y + 33, chip, '#fff', width - space - 35)
        x += width + 12
    }
    return canvas.encode('jpeg', 90)
}

module.exports = { poster, render }
