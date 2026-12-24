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
    const prizes = day.art === 'inocentes' ? ['???'] : [
        coins && fmt(coins) + (coins === 1 ? ' moneda' : ' monedas'),
        xp && fmt(xp) + ' XP', ...roles.map(r => (r.key === 'elfo' ? '🧝 ' : '❄️ ') + r.name),
        day.prize.item && '😊 ' + day.prize.item.name, joker && '🃏 Comodín de Navidad',
    ].filter(Boolean)
    const goals = day.tasks.map(t => t.label).join('. ')
    const alt = `${day.date} - ${day.title}. ${goals}.` + (prizes.length ? ' Premio: ' + prizes.join(' + ') : '')
    return { alt, prizes, color: colors[day.art], art: day.art }
}

// Vector badges avoid depending on an emoji font on the bot host.
const badges = {
    '🧝': '<path fill="#ffb745" d="M7 25h34v18H7z"/><path fill="#ffcd9b" d="M9 24L1 20q0 12 9 13Q13 46 24 46T38 33q9-2 9-13l-9 4z"/><path fill="#37d890" d="M6 22Q14-1 35 6l9 8-9-1 6 9z"/><rect x="5" y="18" width="38" height="8" rx="4" fill="#ff4b59"/><circle fill="#ffdf4b" cx="43" cy="13" r="4"/><path stroke="#4e221c" stroke-linecap="round" stroke-width="3" d="M17 29v3m14-3v3m-12 5q5 6 10 0" fill="none"/>',
    '❄️': '<g stroke="#91efff" stroke-width="3.5" stroke-linecap="round" fill="none">' +
        Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${60 * i} 24 24)" d="M24 24V3m-6 4 6 6 6-6"/>`).join('') + '</g>',
    '😊': '<circle fill="#ffcf32" cx="24" cy="24" r="22"/><path fill="none" stroke="#572911" stroke-width="4" stroke-linecap="round" d="M10 20q4-8 9 0m10 0q4-8 9 0m-25 8q11 14 22 0"/>',
    '❤️': '<path fill="#ff4467" stroke="#fcbbd2" stroke-width="2" d="M24 44Q-9 18 7 7Q16 1 24 12Q32 1 41 7Q57 18 24 44"/>',
    '🃏': '<rect x="8" y="2" width="32" height="44" rx="5" fill="#ae72ff" stroke="#ffd854" stroke-width="3"/><path fill="#fff" d="M24 9L34 24 24 39 14 24Z"/>',
}
const skies = {
    saco: '#7237db', arbol: '#078777', inocentes: '#9733cd', reloj: '#b44668', fuegos: '#3e5ddb',
    estrella: '#3450b6', corona: '#a35b18', azul: '#2069c4', verde: '#0f8471', morado: '#903197',
    rojo: '#be3457', oro: '#ac611b',
}

function backdrop(ctx, art, h, accent, cx, cy) {
    const sky = ctx.createLinearGradient(0, 0, 1120, h * .25)
    sky.addColorStop(0, '#0b1236')
    sky.addColorStop(.52, '#192355')
    sky.addColorStop(1, skies[art])
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 1120, h)
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 360)
    glow.addColorStop(0, accent)
    glow.addColorStop(.46, accent + '73')
    glow.addColorStop(1, accent + '00')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 1120, h)
    // Snow banks and fir trees sit behind the present, outside the reading area.
    for (let layer = 0; layer < 2; layer++) {
        const color = layer ? '#080e2a99' : '#1214475e'
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(500, h + 8)
        ctx.quadraticCurveTo(900, h - 15, 1120, h - 115 + layer * 50)
        ctx.lineTo(1120, h)
        ctx.fill()
        for (const [x, size] of [[748, 39], [798, 70], [1016, 70], [1078, 140], [1127, 91]]) {
            const y = h - ((x - 500) / 620) ** 2 * (104 - layer * 45) + 10
            ctx.save()
            ctx.translate(x - layer * 31, y)
            ctx.scale(size / 100, size / 100)
            ctx.beginPath()
            for (let i = 0; i < 3; i++) {
                ctx.moveTo(0, -100 + i * 22)
                ctx.lineTo(22 + i * 6, -52 + i * 26)
                ctx.lineTo(-22 - i * 6, -52 + i * 26)
            }
            ctx.fill()
            ctx.restore()
        }
    }
    for (let i = 0; i < 52; i++) {
        const x = 706 + (i * 193 + art.length * 33) % 416
        const y = (i * 83 + i * i * 5 + 15) % h
        ctx.fillStyle = i % 4 ? '#ffffff55' : '#ffffffaa'
        ctx.beginPath()
        ctx.arc(x, y, 1 + i % 3, 0, Math.PI * 2)
        ctx.fill()
    }
    for (const [x, y, r] of [[751, .25, 13], [1067, .15, 18], [1029, .69, 10], [778, .77, 18]]) {
        ctx.save()
        ctx.translate(x, h * y)
        if (art === 'inocentes') {
            ctx.rotate(x < cx ? -.32 : .32)
            ctx.fillStyle = '#ffffff73'
            ctx.font = '74px TSLilita'
            ctx.fillText('?', -17, 15)
        } else {
            ctx.fillStyle = '#fffbee'
            ctx.beginPath()
            ctx.moveTo(0, -r)
            ctx.quadraticCurveTo(1, -1, r, 0)
            ctx.quadraticCurveTo(1, 1, 0, r)
            ctx.quadraticCurveTo(-1, 1, -r, 0)
            ctx.quadraticCurveTo(-1, -1, 0, -r)
            ctx.fill()
        }
        ctx.restore()
    }
}

async function render(day) {
    const { createCanvas, GlobalFonts, loadImage } = require('@napi-rs/canvas')
    const { prizes, color, art } = poster(day)
    if (!GlobalFonts.has('TSLilita')) GlobalFonts.registerFromPath(join(assets, 'fonts/lilita-one-latin-400-normal.woff2'), 'TSLilita')
    const svg = source => loadImage(Buffer.from(source))
    const [gift, coin, xp, ...symbols] = await Promise.all([
        boxes[art] ? loadImage(join(assets, 'navidad', boxes[art] + '.png')) :
            svg(readFileSync(join(assets, 'navidad', art + '.svg'), 'utf8').replace('<svg ', '<svg width="355" height="342" ')),
        loadImage(join(assets, 'navidad/moneda.png')), loadImage(join(assets, 'icons/xp.png')),
        ...Object.values(badges).map(body => svg(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 48 48">${body}</svg>`)),
    ])
    const icons = new Map(Object.keys(badges).map((key, i) => [key, symbols[i]]))
    const accent = '#' + color.toString(16).padStart(6, '0')
    const measure = createCanvas(1, 1).getContext('2d')
    const size = 40
    measure.font = `${size}px TSLilita`
    const lines = []
    let y = 174
    for (const task of day.tasks) {
        let line = [], width = 0, first = true
        const words = task.label.split(' ')
        const widths = words.map(word => icons.has(word) ? size : measure.measureText(word).width)
        let split = -1
        const total = widths.reduce((sum, w) => sum + w + 9, -9)
        // Balance a pair of lines instead of leaving a single word on the last one.
        if (total > 630 && total <= 1269) {
            let best = Infinity, firstWidth = -9
            for (const [i, w] of widths.entries()) {
                const remaining = total - firstWidth - 9
                const diff = Math.abs(firstWidth - remaining)
                if (remaining <= 630 && firstWidth <= 630 && diff < best) {
                    best = diff
                    split = i
                }
                firstWidth += w + 9
            }
        }
        for (const [i, word] of words.entries()) {
            const w = widths[i]
            if (width && (width + w > 630 || i === split)) {
                lines.push({ line, first, y })
                y += 46
                first = false
                width = 0
                line = []
            }
            line.push({ word, x: 82 + width })
            width += w + 9
        }
        lines.push({ line, first, y })
        y += 54
    }
    const rewardsY = y + 9
    let x = 46
    y = rewardsY + 27
    const chips = prizes.map(text => {
        const prefix = text.split(' ')[0]
        const icon = icons.get(prefix) || (/ monedas?$/.test(text) ? coin : text.endsWith(' XP') ? xp : null)
        const label = icons.has(prefix) ? text.slice(prefix.length + 1) : text
        measure.font = '33px TSLilita'
        const w = Math.min(711, Math.ceil(measure.measureText(label).width) + (icon ? 83 : 53))
        if (x + w > 762) { x = 46; y += 70 }
        const chip = { x, y, w, icon, label }
        x += w + 12
        return chip
    })
    const h = y + 96
    const canvas = createCanvas(1120, h)
    const ctx = canvas.getContext('2d')
    const cx = 913, cy = h * .475
    backdrop(ctx, art, h, accent, cx, cy)
    ctx.save()
    ctx.translate(cx, cy)
    if (boxes[art]) ctx.rotate(.1)
    ctx.shadowColor = '#040b4070'
    ctx.shadowOffsetY = 10
    ctx.shadowBlur = 12
    const height = Math.min(h * .71, 304)
    const width = height * gift.width / gift.height
    ctx.drawImage(gift, -width / 2, -height / 2, width, height)
    ctx.restore()
    const fill = (x, y, w, h, r, paint) => {
        ctx.fillStyle = paint
        ctx.beginPath()
        ctx.roundRect(x, y, w, h, r)
        ctx.fill()
    }
    function text(s, x, y, size, color, limit) {
        ctx.font = `${size}px TSLilita`
        ctx.fillStyle = color
        ctx.textBaseline = 'middle'
        ctx.fillText(s, x, y, limit)
    }
    fill(46, 28, 99, 44, 13, accent)
    ctx.textAlign = 'center'
    text('#' + String(day.id).padStart(2, '0'), 95, 51, 32, '#101632', 84)
    ctx.textAlign = 'left'
    text(day.date.toUpperCase(), 163, 51, 33, '#eef4ff', 140)
    if (day.tasks.length > 1) text('COMPLETA AMBOS OBJETIVOS', 308, 51, 27, accent, 423)
    ctx.shadowColor = '#020824'
    ctx.shadowOffsetY = 5
    text(day.title, 44, 111, 73, '#fff', 667)
    ctx.shadowOffsetY = 0
    for (const { line, first, y } of lines) {
        if (first) fill(49, y - 7, 15, 15, 8, accent)
        for (const { word, x } of line) {
            if (icons.has(word)) ctx.drawImage(icons.get(word), x, y - size / 2, size, size)
            else text(word, x, y, size, '#e5eeff', 630)
        }
    }
    text(prizes.length > 1 ? 'RECOMPENSAS' : 'RECOMPENSA', 47, rewardsY, 26, accent, 260)
    for (const { x, y, w, icon, label } of chips) {
        fill(x, y, w, 58, 15, '#060e2ea6')
        ctx.lineWidth = 2
        ctx.strokeStyle = accent + 'aa'
        ctx.stroke()
        if (icon) ctx.drawImage(icon, x + 13, y + 9, 40, 40)
        text(label, x + (icon ? 62 : 26), y + 30, 33, '#ffffff', w - (icon ? 80 : 50))
    }
    return canvas.encode('jpeg', 92)
}

module.exports = { poster, render }
