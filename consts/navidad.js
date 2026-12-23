// Edita este archivo y reinicia el bot. Conserva el orden y las misiones ya publicadas.
// Tipos: mensajes y canales con XP, reacciones, nova, counting, pokemon, saldo.
// Si añades una alternativa basta con completar una de las dos.
// Roles: elfo, distintivo. Si ya lo tiene (o supera Elfo) se abona su valor.
// Stickers descargables: pino, bromista, doce, estrella, corona.
// El especial sustituye al premio ordinario para los primeros N canjes de ese día.
module.exports = {
    activo: true,
    avisos: false,
    canal: '1585375388778102904',
    hora: '18:00', // Madrid
    cierre: '2027-01-06T23:59:00+01:00',
    compensacion: { elfo: 10000, distintivo: 10000 },
    dias: [
        { titulo: 'Nochebuena', dibujo: 'oro', dorado: true, tipo: 'mensajes', objetivo: 1, monedas: 15000,
            especial: { plazas: 30, monedas: 75000, roles: ['elfo', 'distintivo'] } }, // 24
        { titulo: 'Navidad', dibujo: 'arbol', dorado: true, tipo: 'nova', objetivo: 1, monedas: 35000, sticker: 'pino' },
        { titulo: 'Sobremesa', dibujo: 'azul', tipo: 'mensajes', objetivo: 6, monedas: 15000 },
        { titulo: 'De visita', dibujo: 'rosa', tipo: 'canales', objetivo: 2, monedas: 15000 },
        { titulo: 'Santos Inocentes', dibujo: 'inocentes', dorado: true, tipo: 'reacciones', objetivo: 5, sticker: 'bromista' },
        { titulo: 'Cuenta atrás', dibujo: 'verde', tipo: 'counting', objetivo: 2, monedas: 15000,
            alternativa: { tipo: 'mensajes', objetivo: 10 } },
        { titulo: 'La hucha', dibujo: 'rojo', tipo: 'saldo', objetivo: 50000, monedas: 20000 },
        { titulo: 'Nochevieja', dibujo: 'reloj', dorado: true, tipo: 'mensajes', objetivo: 12, monedas: 30000, sticker: 'doce' },
        { titulo: 'Año Nuevo', dibujo: 'estrella', dorado: true, tipo: 'nova', objetivo: 1, monedas: 20000, roles: ['distintivo'] }, // 1
        { titulo: 'De caza', dibujo: 'rosa', tipo: 'pokemon', objetivo: 1, monedas: 15000,
            alternativa: { tipo: 'canales', objetivo: 3 } },
        { titulo: 'Buenos deseos', dibujo: 'azul', tipo: 'reacciones', objetivo: 6, monedas: 15000 },
        { titulo: 'El tesoro', dibujo: 'verde', tipo: 'saldo', objetivo: 100000, monedas: 20000,
            alternativa: { tipo: 'mensajes', objetivo: 12 } },
        { titulo: 'Cabalgata', dibujo: 'saco', dorado: true, tipo: 'canales', objetivo: 3, sticker: 'estrella' },
        { titulo: 'Día de Reyes', dibujo: 'corona', dorado: true, tipo: 'mensajes', objetivo: 3, monedas: 40000, sticker: 'corona' },
    ],
}
