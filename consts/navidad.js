// Edita aquí y reinicia el bot. Conserva el orden y las misiones ya publicadas.
// Tipos: mensajes, canales, reacciones, nova, counting, pokemon, saldo, regalos.
// «tambien» añade un segundo objetivo obligatorio. «regalos» cuenta canjes anteriores.
// Usa foto: false para omitir el cartel del aviso. Se genera al publicar.
// Festivos con icono propio. El resto usa rareza: verde, azul, morado, rojo, oro.
// Roles: elfo y distintivo. Un comodín permite completar un objetivo pendiente.
module.exports = {
    activo: true,
    avisos: false,
    canal: '1585375388778102904',
    hora: '18:00', // Madrid
    cierre: '2027-01-06T23:59:00+01:00',
    compensacion: { elfo: 10000, distintivo: 10000 },
    dias: [
        { titulo: 'Nochebuena', icono: 'saco', tipo: 'mensajes', objetivo: 15,
            tambien: { tipo: 'reacciones', objetivo: 3 }, monedas: 75000, roles: ['elfo', 'distintivo'] },
        { titulo: 'Navidad', icono: 'arbol', tipo: 'nova', objetivo: 1,
            tambien: { tipo: 'mensajes', objetivo: 20 }, monedas: 30000, xp: 3000 },
        { titulo: 'Sobremesa', rareza: 'verde', tipo: 'mensajes', objetivo: 25, xp: 2000 },
        { titulo: 'De visita', rareza: 'azul', tipo: 'canales', objetivo: 4,
            tambien: { tipo: 'reacciones', objetivo: 8 }, monedas: 15000, xp: 1500 },
        { titulo: 'Santos Inocentes', icono: 'inocentes', tipo: 'reacciones', objetivo: 10,
            tambien: { tipo: 'canales', objetivo: 3 }, monedas: 1, comodin: true },
        { titulo: 'Cuenta atrás', rareza: 'azul', tipo: 'counting', objetivo: 4,
            tambien: { tipo: 'mensajes', objetivo: 30 }, monedas: 20000, xp: 1500 },
        { titulo: 'La hucha', rareza: 'rojo', tipo: 'saldo', objetivo: 150000,
            tambien: { tipo: 'mensajes', objetivo: 60 }, monedas: 35000, xp: 3000 },
        { titulo: 'Nochevieja', icono: 'reloj', tipo: 'mensajes', objetivo: 31,
            tambien: { tipo: 'reacciones', objetivo: 10 }, monedas: 31000, xp: 3500 },
        { titulo: 'Año Nuevo', icono: 'fuegos', tipo: 'regalos', objetivo: 4,
            tambien: { tipo: 'nova', objetivo: 1 }, monedas: 25000, xp: 2027 },
        { titulo: 'Caza Pokémon', rareza: 'morado', tipo: 'pokemon', objetivo: 2,
            tambien: { tipo: 'canales', objetivo: 4 }, monedas: 25000, xp: 2500 },
        { titulo: 'Buenos deseos', rareza: 'verde', tipo: 'reacciones', objetivo: 12, monedas: 10000, xp: 1000 },
        { titulo: 'Gran ahorrador', rareza: 'oro', tipo: 'saldo', objetivo: 250000,
            tambien: { tipo: 'mensajes', objetivo: 75 }, monedas: 50000, xp: 4000 },
        { titulo: 'Cabalgata', icono: 'estrella', tipo: 'canales', objetivo: 5,
            tambien: { tipo: 'counting', objetivo: 6 }, monedas: 35000, xp: 3500 },
        { titulo: 'Día de Reyes', icono: 'corona', tipo: 'regalos', objetivo: 8,
            tambien: { tipo: 'mensajes', objetivo: 20 }, monedas: 60000, xp: 6000 },
    ],
}
