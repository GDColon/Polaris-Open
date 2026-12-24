const ranks = [
  {
    rank: 'bronze',
    color: '#e48a3a',
    legacyColor: '#e48a3a',
    banner: {
      url: 'new-bronze.webp',
      legacyUrl: 'bronze.webp',
      alt: 'Bronze Rank Banner'
    },
    roles: [
      { id: '1113898817469820928', name: 'Bronce I', emoji: '<:bronze_I:1569822954651517109>', legacyEmoji: '<:old_bronze_I:1569828619709055160>' },
      { id: '1113899141731459152', name: 'Bronce II', emoji: '<:bronze_II:1569822955834187806>', legacyEmoji: '<:old_bronze_II:1569828621974249472>' },
      { id: '1113899425572589720', name: 'Bronce III', emoji: '<:bronze_III:1569822957172429001>', legacyEmoji: '<:old_bronze_III:1569828623983313047>' }
    ]
  },
  {
    rank: 'silver',
    color: '#659ee0',
    legacyColor: '#659ee0',
    banner: {
      url: 'new-silver.webp',
      legacyUrl: 'silver.webp',
      alt: 'Silver Rank Banner'
    },
    roles: [
      { id: '1113900292283584512', name: 'Plata I', emoji: '<:silver_I:1569822958778712316>', legacyEmoji: '<:old_silver_I:1569828626076278884>' },
      { id: '1113900721222451290', name: 'Plata II', emoji: '<:silver_II:1569822960053653644>', legacyEmoji: '<:old_silver_II:1569828628374495252>' },
      { id: '1113900816957440100', name: 'Plata III', emoji: '<:silver_III:1569822961907539989>', legacyEmoji: '<:old_silver_III:1569828630651998370>' }
    ]
  },
  {
    rank: 'gold',
    color: '#f1c40f',
    legacyColor: '#f1c40f',
    banner: {
      url: 'new-gold.webp',
      legacyUrl: 'gold.webp',
      alt: 'Gold Rank Banner'
    },
    roles: [
      { id: '1113900841338929152', name: 'Oro I', emoji: '<:gold_I:1569822963044319233>', legacyEmoji: '<:old_gold_I:1569828632321458347>' },
      { id: '1113901589716017192', name: 'Oro II', emoji: '<:gold_II:1569822964336164886>', legacyEmoji: '<:old_gold_II:1569828634145988731>' },
      { id: '1113901644221001828', name: 'Oro III', emoji: '<:gold_III:1569822965925806328>', legacyEmoji: '<:old_gold_III:1569828636071297135>' }
    ]
  },
  {
    rank: 'diamond',
    color: '#22b8e6',
    legacyColor: '#22b8e6',
    banner: {
      url: 'new-diamond.webp',
      legacyUrl: 'diamond.webp',
      alt: 'Diamond Rank Banner'
    },
    roles: [
      { id: '1113901773611077712', name: 'Diamante I', emoji: '<:diamond_I:1569822967813120020>', legacyEmoji: '<:old_diamond_I:1569828637883109406>' },
      { id: '1113901944910643320', name: 'Diamante II', emoji: '<:diamond_II:1569822969658871939>', legacyEmoji: '<:old_diamond_II:1569828639871213608>' },
      { id: '1113902025982365716', name: 'Diamante III', emoji: '<:diamond_III:1569822971911213147>', legacyEmoji: '<:old_diamond_III:1569828642047918290>' }
    ]
  },
  {
    rank: 'mythic',
    color: '#d563e3',
    legacyColor: '#d563e3',
    banner: {
      url: 'new-mythic.webp',
      legacyUrl: 'mythic.webp',
      alt: 'Mythic Rank Banner'
    },
    roles: [
      { id: '1113902078000107620', name: 'Mítico I', emoji: '<:mythic_I:1569822974398177402>', legacyEmoji: '<:old_mythic_I:1569828643725901927>' },
      { id: '1113902285068718080', name: 'Mítico II', emoji: '<:mythic_II:1569822998129803276>', legacyEmoji: '<:old_mythic_II:1569828645864996997>' },
      { id: '1113902336352473140', name: 'Mítico III', emoji: '<:mythic_III:1569825777652998274>', legacyEmoji: '<:old_mythic_III:1569828647701971004>' }
    ]
  },
  {
    rank: 'legendary',
    color: '#e75757',
    legacyColor: '#e75757',
    banner: {
      url: 'new-legendary.webp',
      legacyUrl: 'legendary.webp',
      alt: 'Legendary Rank Banner'
    },
    roles: [
      { id: '1113902413963853966', name: 'Legendario I', emoji: '<:legendary_I:1569825779267936416>', legacyEmoji: '<:old_legendary_I:1569828649404727406>' },
      { id: '1113902686966911047', name: 'Legendario II', emoji: '<:legendary_II:1569825780840538262>', legacyEmoji: '<:old_legendary_II:1569828651233714286>' },
      { id: '1113902725390930011', name: 'Legendario III', emoji: '<:legendary_III:1569825782086242334>', legacyEmoji: '<:old_legendary_III:1569828652903047270>' }
    ]
  },
  {
    rank: 'masters',
    color: '#62d64a',
    legacyColor: '#f59e0b',
    banner: {
      url: 'new-masters.webp',
      legacyUrl: 'masters.webp',
      alt: 'Masters Rank Banner'
    },
    roles: [
      { id: '1168639778405752872', name: 'Maestro I', emoji: '<:masters_I:1569825783789260801>', legacyEmoji: '<:old_masters_I:1569828655272562738>' },
      { id: '1168640076465590452', name: 'Maestro II', emoji: '<:masters_II:1569825785496473711>', legacyEmoji: '<:old_masters_II:1569828657021722707>' },
      { id: '1168640303092216018', name: 'Maestro III', emoji: '<:masters_III:1569825787316670494>', legacyEmoji: '<:old_masters_III:1569828658791579718>' }
    ]
  },
  {
    rank: 'pro',
    color: '#454545',
    legacyColor: '#008f39',
    banner: {
      url: 'new-pro.webp',
      legacyUrl: 'pro.webp',
      alt: 'Pro Rank Banner'
    },
    roles: [
      { id: '1452270889226866801', name: 'Pro', emoji: '<:pro:1569825788449128598>', legacyEmoji: '<:old_pro:1569828660788330656>' }
    ]
  }
]

module.exports = ranks