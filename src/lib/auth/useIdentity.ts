import { useSyncExternalStore } from 'react'
import { getIdentityState, subscribeIdentity, type IdentityState } from './profile'

export const useIdentity = (): IdentityState => useSyncExternalStore(subscribeIdentity, getIdentityState, getIdentityState)
