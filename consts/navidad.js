// Edita aquí y reinicia el bot. Conserva el orden y las misiones ya publicadas.
// Tipos: mensajes, canales, reacciones, nova, counting, pokemon, saldo.
// Basta con una alternativa. "foto" añade una captura del calendario al aviso.
// Rareza: verde, azul, morado, rojo, oro. Roles: elfo y distintivo.
// "comodin" permite saltar una misión ya abierta. Sin límite de participantes.
module.exports = {
    activo: true,
    avisos: false,
    canal: '1585375388778102904',
    hora: '18:00', // Madrid
    cierre: '2027-01-06T23:59:00+01:00',
    compensacion: { elfo: 10000, distintivo: 10000 },
    dias: [
        { titulo: 'Nochebuena', rareza: 'oro', tipo: 'mensajes', objetivo: 1, monedas: 75000, roles: ['elfo', 'distintivo'], foto: true },
        { titulo: 'Navidad', rareza: 'oro', tipo: 'nova', objetivo: 1, monedas: 30000, xp: 2500 },
        { titulo: 'Sobremesa', rareza: 'verde', tipo: 'mensajes', objetivo: 10, xp: 1500 },
        { titulo: 'De visita', rareza: 'azul', tipo: 'canales', objetivo: 3, monedas: 15000, xp: 750 },
        { titulo: 'Santos Inocentes', rareza: 'morado', tipo: 'reacciones', objetivo: 5, monedas: 1, comodin: true, foto: true },
        { titulo: 'Cuenta atrás', rareza: 'azul', tipo: 'counting', objetivo: 4, monedas: 15000, xp: 1000,
            alternativa: { tipo: 'mensajes', objetivo: 25 } },
        { titulo: 'La hucha', rareza: 'rojo', tipo: 'saldo', objetivo: 150000, monedas: 25000, xp: 2000,
            alternativa: { tipo: 'mensajes', objetivo: 60 } },
        { titulo: 'Nochevieja', rareza: 'oro', tipo: 'mensajes', objetivo: 31, monedas: 31000, xp: 3000 },
        { titulo: 'Año Nuevo', rareza: 'oro', tipo: 'nova', objetivo: 1, monedas: 20000, xp: 2027, foto: true },
        { titulo: 'Caza Pokémon', rareza: 'morado', tipo: 'pokemon', objetivo: 2, monedas: 20000, xp: 1500,
            alternativa: { tipo: 'canales', objetivo: 4 } },
        { titulo: 'Buenos deseos', rareza: 'verde', tipo: 'reacciones', objetivo: 6, monedas: 10000 },
        { titulo: 'Gran ahorrador', rareza: 'rojo', tipo: 'saldo', objetivo: 250000, monedas: 30000, xp: 2500,
            alternativa: { tipo: 'mensajes', objetivo: 75 } },
        { titulo: 'Cabalgata', rareza: 'oro', tipo: 'canales', objetivo: 5, monedas: 25000, xp: 3000,
            alternativa: { tipo: 'counting', objetivo: 6 } },
        { titulo: 'Día de Reyes', rareza: 'oro', tipo: 'mensajes', objetivo: 6, monedas: 50000, xp: 5000, foto: true },
    ],
}
