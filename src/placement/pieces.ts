import { medallionCard, takeMedallion } from '../domain/medallions'
import type { TempleState } from '../domain/types'

export interface PlacementPiece {
  code: string
  x: number
  y: number
  /** Omitted for hand cards, required for a room taken from a saved Uromoti. */
  medallionKey?: string
}

/** Simulation and confirmation must take the same piece, even if its room is also in hand. */
export function spendPiece(state: TempleState, { code, medallionKey }: PlacementPiece): TempleState | null {
  if (medallionKey !== undefined) {
    if (!(state.medallions[medallionKey] > 0) || medallionCard(medallionKey) !== code) return null
    return { ...state, medallions: takeMedallion(state.medallions, medallionKey) }
  }
  const index = state.cards.indexOf(code)
  if (index < 0) return null
  return { ...state, cards: state.cards.filter((_, i) => i !== index) }
}
