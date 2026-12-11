import '@testing-library/jest-dom'

// La copia in memoria del profilo (lib/api-auth getAppUser) non deve passare da un test all'altro
import { afterEach } from 'vitest'
afterEach(async () => { try { (await import('@/lib/api-auth')).clearAppUserCache() } catch { /* modulo non caricabile in questo test */ } })
