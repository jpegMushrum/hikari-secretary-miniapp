import { createContext, useContext, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiBlob, memberApiBlob } from '../../shared/api'

export const PreviewMediaContext = createContext<{ base: string; member: boolean } | null>(null)

export function CustomEmoji({ id, fallback }: { id: unknown; fallback: string }) {
  const media = useContext(PreviewMediaContext)
  if (!media || typeof id !== 'string' || !/^\d{1,20}$/.test(id)) return fallback
  const path = media.base + '/emoji/' + id
  return <EmojiImage key={path} path={path} member={media.member} fallback={fallback} />
}

function EmojiImage({ path, member, fallback }: { path: string; member: boolean; fallback: string }) {
  const { data } = useQuery({
    queryKey: ['preview-emoji', member ? 'member' : 'admin', path],
    queryFn: ({ signal }) => (member ? memberApiBlob : apiBlob)(path, signal),
    staleTime: Infinity,
    retry: false,
  })
  const [src, setSrc] = useState('')
  const [broken, setBroken] = useState('')
  useEffect(() => {
    if (!data) return
    const url = URL.createObjectURL(data)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [data])
  if (!src || broken === src) return fallback
  return <img className="preview-emoji" src={src} alt={fallback} onError={() => setBroken(src)} />
}
