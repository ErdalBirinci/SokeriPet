import { describe, expect, test } from 'bun:test'
import { noticeFor } from '../lib/game/notify'
import type { GameEvent } from '../lib/game/types'

describe('desktop notices', () => {
  test('ordinary play sends nothing', () => {
    const quiet: GameEvent[] = [
      { kind: 'minutes', minutes: 3 },
      { kind: 'strike', damage: 40, crit: false },
      { kind: 'miss' },
      { kind: 'retreat' },
      { kind: 'engage' },
      { kind: 'mode', mode: 'hyper', previous: 'focus' },
      { kind: 'recovery', xp: 20, minutes: 5 },
      { kind: 'spawn', name: 'Licorice Bat', monster: 'bat' },
      { kind: 'slain', name: 'Licorice Bat', xp: 30 },
    ]
    expect(noticeFor(quiet)).toBeNull()
    expect(noticeFor([])).toBeNull()
  })

  test('a goal, badge, level and Elder each get one notice', () => {
    expect(noticeFor([{ kind: 'goal', xp: 80 }])).toEqual({
      title: 'Daily goal met',
      message: '+80 XP · the knight earned today\'s goal.',
    })
    expect(noticeFor([{ kind: 'badge', id: 'first-slay' }])).toEqual({
      title: 'Badge unlocked',
      message: 'First foe',
    })
    expect(noticeFor([{ kind: 'level', level: 4 }])?.title).toBe('Level 4')
    expect(
      noticeFor([{ kind: 'slain', name: 'Elder Toffee Golem', xp: 120 }]),
    ).toEqual({
      title: 'Elder defeated',
      message: 'Elder Toffee Golem fell · +120 XP',
    })
  })

  test('a tick with several milestones still sends one notice', () => {
    const notice = noticeFor([
      { kind: 'level', level: 3 },
      { kind: 'goal', xp: 80 },
    ])
    expect(notice?.title).toBe('Daily goal met')
  })
})
