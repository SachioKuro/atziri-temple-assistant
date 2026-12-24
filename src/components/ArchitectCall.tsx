import { cellLabel } from '../domain/coords'
import type { TempleState } from '../domain/types'
import { type ArchitectAdvice, architectAdvice } from '../optimizer/architect'
import type { BossContext } from '../optimizer/bossRush'
import { RoomIcon } from './Glyphs'

const label: Record<ArchitectAdvice['verdict'], string> = {
  kill: 'Kill this run',
  skip: 'Skip this run',
  checkLevel: 'Kill only at area level 75+',
  mark: 'Mark his chamber',
  checkRoute: 'Skip if possible',
}

interface Props {
  temple: TempleState
  boss: BossContext | null
  preview?: ArchitectAdvice
}

export function ArchitectCall({ temple, boss, preview }: Props) {
  const arch = temple.architect
  const { verdict, reason } = architectAdvice(temple, boss)
  return (
    <div className={`panel architect-call ${verdict}`} role="status" aria-atomic="true">
      <RoomIcon roomId="architect_chamber" size={36} />
      <div>
        <div className="architect-header">
          <strong>Architect{arch && ` · ${cellLabel(arch.x, arch.y)}`}</strong>
          <b>{label[verdict]}</b>
        </div>
        <div className="small">{reason}</div>
        {preview && preview.verdict !== verdict && (
          <div className="architect-preview small">After “Place all” · <strong>{label[preview.verdict]}</strong></div>
        )}
      </div>
    </div>
  )
}
