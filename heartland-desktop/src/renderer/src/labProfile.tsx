import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { AppEnvironmentInfo, LaboratoryProfile, PublicLaboratoryIdentity } from '@shared/laboratoryProfile'
import { call } from './api'
import { useAuth } from './auth'

interface LaboratoryContextValue {
  envInfo: AppEnvironmentInfo | null
  publicIdentity: PublicLaboratoryIdentity | null
  profile: LaboratoryProfile | null
  profiles: LaboratoryProfile[]
  loading: boolean
  reload: () => Promise<void>
}

const LaboratoryContext = createContext<LaboratoryContextValue>({
  envInfo: null,
  publicIdentity: null,
  profile: null,
  profiles: [],
  loading: true,
  reload: async () => {}
})

export function LaboratoryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [envInfo, setEnvInfo] = useState<AppEnvironmentInfo | null>(null)
  const [publicIdentity, setPublicIdentity] = useState<PublicLaboratoryIdentity | null>(null)
  const [profile, setProfile] = useState<LaboratoryProfile | null>(null)
  const [profiles, setProfiles] = useState<LaboratoryProfile[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    try {
      const [env, pub] = await Promise.all([
        call<AppEnvironmentInfo>('app:envInfo').catch(() => null),
        call<PublicLaboratoryIdentity>('labProfiles:getPublicIdentity').catch(() => null)
      ])
      if (env) setEnvInfo(env)
      if (pub) setPublicIdentity(pub)

      if (user) {
        const [active, all] = await Promise.all([
          call<LaboratoryProfile>('labProfiles:getActive').catch(() => null),
          call<LaboratoryProfile[]>('labProfiles:list').catch(() => [])
        ])
        if (active) setProfile(active)
        setProfiles(all)
      } else {
        setProfile(null)
        setProfiles([])
      }
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    document.title = envInfo?.isDemoMode
      ? 'MyLab – Demo Environment'
      : 'MyLab – Laboratory Management System'
  }, [envInfo?.isDemoMode])

  return (
    <LaboratoryContext.Provider value={{ envInfo, publicIdentity, profile, profiles, loading, reload }}>
      {children}
    </LaboratoryContext.Provider>
  )
}

export const useLaboratory = () => useContext(LaboratoryContext)

