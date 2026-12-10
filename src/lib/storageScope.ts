import { getAuthSession, getSession } from './session'

export type StorageScope =
  | { kind: 'anonymous' }
  | { kind: 'user'; userId: string }

export const getStorageScope = (): StorageScope => {
  const state = getSession()
  if (state === 'active') {
    const userId = getAuthSession()?.user?.id
    if (userId) return { kind: 'user', userId }
  }
  // loading or signedout: treat as anonymous legacy context for storage identity
  return { kind: 'anonymous' }
}

export const scopeKey = (baseKey: string, scope: StorageScope): string => {
  if (scope.kind === 'anonymous') return baseKey
  // Never trust client-supplied ids; scope must come from authenticated session.
  return `${baseKey}::u:${scope.userId}`
}

export const scopeDbName = (baseName: string, scope: StorageScope): string => {
  if (scope.kind === 'anonymous') return baseName
  return `${baseName}::u:${scope.userId}`
}

export const scopeEq = (a: StorageScope, b: StorageScope): boolean =>
  a.kind === b.kind && (a.kind === 'anonymous' || (b.kind === 'user' && a.userId === b.userId))
