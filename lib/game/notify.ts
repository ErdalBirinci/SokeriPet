import { t } from '../i18n'
import { BADGE_LABELS } from './engine'
import type { GameEvent } from './types'

export type Notice = { title: string; message: string }

/**
 * The single desktop notice worth sending for one tick, or null.
 *
 * Only milestones the player asked to be told about: the daily goal, a badge,
 * a level and an Elder falling. A reading, a strike or a retreat is never worth
 * a notification, and a tick sends at most one.
 */
export function noticeFor(events: GameEvent[]): Notice | null {
  const goal = events.find((event) => event.kind === 'goal')
  if (goal && goal.kind === 'goal') {
    return {
      title: t('notice.goal.title'),
      message: t('notice.goal.body', { xp: goal.xp }),
    }
  }
  const badge = events.find((event) => event.kind === 'badge')
  if (badge && badge.kind === 'badge') {
    const key = `badge.${badge.id}`
    const label = t(key)
    return {
      title: t('notice.badge.title'),
      message: label === key ? (BADGE_LABELS[badge.id] ?? badge.id) : label,
    }
  }
  const level = events.find((event) => event.kind === 'level')
  if (level && level.kind === 'level') {
    return {
      title: t('notice.level.title', { level: level.level }),
      message: t('notice.level.body'),
    }
  }
  const elder = events.find(
    (event) => event.kind === 'slain' && event.name.startsWith('Elder '),
  )
  if (elder && elder.kind === 'slain') {
    return {
      title: t('notice.elder.title'),
      message: t('notice.elder.body', { name: elder.name, xp: elder.xp }),
    }
  }
  return null
}
