// Corrections applied on top of the unmodified knowledge snapshot (rooms.0.5.5.json).
// Every entry is listed in docs/knowledge-audit.md §4 with its source.

export interface MutableTier {
  tier: number
  name: string | null
  effects: string[]
  mayDropMedallions: string[]
}

export interface MutableRoom {
  id: string
  tiers: MutableTier[]
  cardName: string
  aliases: string[]
}

export interface Erratum {
  id: string
  roomIds: string[]
  description: string
  source: string
  apply: (room: MutableRoom) => void
}

const DESTABILISES = 'Room Destabilises once accessible'
const terraforming = (area: string) => ({ name: null, effects: [`Area also counts as a ${area} Area`, DESTABILISES] })

/** Tier-1 texts from game data (PoE2DB). `name: null` = the tooltip title is the room name itself. */
const RESTRICTED_T1: Record<string, { name: string | null; effects: string[] }> = {
  currency_vault: { name: "Kishara's Vault", effects: ['Contains Rare Treasury Chests containing Currency', DESTABILISES] },
  lineage_gems_vault: { name: 'Vault of Reverence', effects: ['Contains a Historic Chest containing a random Lineage Support Gem', DESTABILISES] },
  augments_vault: { name: "Jiquani's Vault", effects: ['Contains a Rune Cache containing Runes', DESTABILISES] },
  tablets_vault: { name: 'Tablet Research Vault', effects: ['Contains the Corrupted Precursor Machine which allows the Corruption of a Tablet', DESTABILISES] },
  uniques_vault: { name: 'Ancient Reliquary Vault', effects: ['Contains a Reliquary Display which holds a Unique item', DESTABILISES] },
  royal_access_chamber: { name: null, effects: ["Completion unlocks access to Atziri's Chamber", DESTABILISES] },
  extraction_chamber: { name: null, effects: ['Contains the Extraction Workbench which can be used to destroy an Equipment item, returning any Augments socketed in it', DESTABILISES] },
  terraforming_water: terraforming('Water'),
  terraforming_mountain: terraforming('Mountain'),
  terraforming_grass: terraforming('Grass'),
  terraforming_forest: terraforming('Forest'),
  terraforming_swamp: terraforming('Swamp'),
  terraforming_desert: terraforming('Desert'),
  architect_chamber: {
    name: null,
    effects: ["Defeating the Architect allows use of Xipocado's Console which can be used to place various Restricted Rooms", 'Defeating the Architect also unlocks Medallions'],
  },
}

export const ERRATA: readonly Erratum[] = [
  {
    id: 'DATA-1',
    roomIds: ['golem_works'],
    description: 'Tier 4 effect text restored: Golem Works also amplifies Smithies.',
    source: 'ExileDB Vaal Temple Cheat Sheet 0.5.5 (https://exiledb.com/tools/temple)',
    apply: (room) => {
      const t4 = room.tiers.find((t) => t.tier === 4)
      if (!t4) return
      t4.effects = t4.effects.map((e) =>
        e.startsWith('25% increased effect of Temple Mods from')
          ? '25% increased effect of Temple Mods from Garrisons, Commanders, Armouries, Smithies, and Legion Barracks'
          : e,
      )
    },
  },
  {
    id: 'DATA-2',
    roomIds: ['spymaster'],
    description: "Tier 3/4 medallion drops: Quipolatl's Medallion is not listed by game data.",
    source: 'ExileDB cheat sheet 0.5.5; PoE2DB Atziri\'s Temple (https://poe2db.tw/us/Atziris_Temple)',
    apply: (room) => {
      for (const t of room.tiers) {
        if (t.tier >= 3) t.mayDropMedallions = t.mayDropMedallions.filter((m) => m !== 'Quipolatl')
      }
    },
  },
  {
    id: 'DATA-8',
    roomIds: ['corruption_chamber'],
    description: 'Monster modifier chance restored on every tier: game data has it, the 0.5.5 cheat sheet printed no text for it (tiers 1–2 had no effect at all).',
    source:
      "ExileDB Vaal Temple Cheat Sheet, game files 1.0 (checked 2026-12-21); PoE2DB Atziri's Temple, raw stat «map rare monster modifiers chance %» 10/25/35/40",
    apply: (room) => {
      const chance: Record<number, number> = { 1: 10, 2: 25, 3: 35, 4: 40 }
      for (const t of room.tiers) {
        const v = chance[t.tier]
        if (v === undefined) continue
        const line = `Rare Monsters have ${v}% increased chance of Monster Modifiers`
        if (!t.effects.includes(line)) t.effects.push(line)
      }
    },
  },
  {
    id: 'DATA-6',
    roomIds: [
      'treasure_vault',
      'currency_vault',
      'lineage_gems_vault',
      'augments_vault',
      'tablets_vault',
      'uniques_vault',
    ],
    description: 'In-game card/room display names missing from rooms.json.',
    source: "PoE2DB Atziri's Temple rooms list; PoE2 Wiki (archived oldid 131951)",
    apply: (room) => {
      const names: Record<string, string[]> = {
        treasure_vault: ['Sealed Vault'],
        currency_vault: ["Kishara's Vault"],
        // "Vault of Reverence" (PoE2DB, confirmed on the in-game tooltip); the wiki's "Hall of Reverence" stays searchable.
        lineage_gems_vault: ['Vault of Reverence', 'Hall of Reverence'],
        augments_vault: ["Jiquani's Vault"],
        tablets_vault: ['Tablet Research Vault'],
        uniques_vault: ['Ancient Reliquary Vault'],
      }
      const extra = names[room.id] ?? []
      if (room.id === 'treasure_vault') {
        room.cardName = 'Sealed Vault'
        const t1 = room.tiers.find((t) => t.tier === 1)
        if (t1 && !t1.name) t1.name = 'Sealed Vault'
      }
      for (const n of extra) if (!room.aliases.includes(n)) room.aliases.push(n)
    },
  },
  {
    id: 'DATA-7',
    roomIds: Object.keys(RESTRICTED_T1),
    description: "Tier-1 names and effect texts of restricted rooms and the Architect's Chamber, missing from rooms.json. The tier name is the title of the in-game tooltip.",
    source:
      "PoE2DB Atziri's Temple rooms list (https://poe2db.tw/us/Atziris_Temple), checked 2026-12-06; Vault of Reverence and Ancient Reliquary Vault also seen on in-game tooltips",
    apply: (room) => {
      const text = RESTRICTED_T1[room.id]
      const t1 = room.tiers.find((t) => t.tier === 1)
      if (!text || !t1) return
      if (!t1.name && text.name) t1.name = text.name
      if (t1.effects.length === 0) t1.effects = [...text.effects]
    },
  },
]
