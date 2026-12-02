import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { memberApi } from './api'

export type SeasonVisibility = { visible: boolean; season_id?: number; unvisited?: boolean }

// Called only by mounted participant pages after their detail request succeeds.
export function useRecordSeasonVisit(kind: 'santa' | 'mascot', seasonID: number | undefined, updatedAt: number) {
  const client = useQueryClient()
  const recorded = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (!seasonID || recorded.current === seasonID) return
    const visibilityKey = [kind, 'member', 'visibility']
    const visible = client.getQueryData<SeasonVisibility>(visibilityKey)
    if (visible?.season_id === seasonID && visible.unvisited === false) return
    recorded.current = seasonID
    void memberApi<void>('/' + kind + '/visit', {
      method: 'POST', body: JSON.stringify({ season_id: seasonID }),
    }).then(async () => {
      await client.cancelQueries({ queryKey: visibilityKey, exact: true })
      client.setQueryData<SeasonVisibility>(visibilityKey, previous =>
        previous?.season_id === seasonID ? { ...previous, unvisited: false } : previous)
      await client.invalidateQueries({ queryKey: visibilityKey, exact: true })
    }).catch(() => {
      // The next successful detail refresh retries an unacknowledged visit.
      if (recorded.current === seasonID) recorded.current = undefined
    })
  }, [client, kind, seasonID, updatedAt])
}
