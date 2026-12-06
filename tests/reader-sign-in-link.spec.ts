import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  isSpentLinkCode,
  READER_LINK_TIMED_OUT,
  READER_LINK_WRONG_EMAIL,
  READER_NAME_TOO_LONG,
  READER_SIGN_IN_TIMED_OUT,
  readerErrorCode,
  readerErrorStatus,
  readerSignInMessage,
} from '../app/utils/reader-messages'
import { cleanReaderName, readerNameProblem } from '../app/utils/reader-name'
import {
  addressAfterSignInLink,
  forgetSignInEmail,
  isReaderSignInLink,
  readerEmailFrom,
  recallSignInEmail,
  rememberSignInEmail,
  SIGN_IN_EMAIL_MAX_AGE_MS,
  SIGN_IN_PLACE_PARAMETER,
  signInContinueUrl,
  withoutSignInLink,
} from '../app/utils/reader-sign-in-link'

const root = join(import.meta.dirname, '..')
const source = (path: string) => readFileSync(join(root, path), 'utf8')

describe('recognising an emailed sign-in link from the address alone', () => {
  it.each([
    [{ mode: 'signIn', oobCode: 'abc', apiKey: 'key', lang: 'en' }, true],
    [{ mode: 'signIn', oobCode: 'abc', tag: 'rust' }, true],
    [{ mode: ['signIn'], oobCode: ['abc', 'def'] }, true],
    [{}, false],
    [{ tag: 'rust', page: '2' }, false],
    [{ mode: 'signIn' }, false],
    [{ mode: 'signIn', oobCode: '' }, false],
    [{ mode: 'signIn', oobCode: null }, false],
    [{ oobCode: 'abc' }, false],
    [{ mode: 'resetPassword', oobCode: 'abc' }, false],
    [{ mode: 'verifyEmail', oobCode: 'abc' }, false],
    [{ mode: 'signin', oobCode: 'abc' }, false],
  ])('%j is %s', (query, expected) => {
    expect(isReaderSignInLink(query)).toBe(expected)
  })

  it('signs out by also dropping a waiting email', () => {
    expect(source('app/composables/useReader.ts')).toMatch(/async function signOut\(\): Promise<void> \{[\s\S]*?forgetSignInEmail\(\)[\s\S]*?await load\(\)\s*\}/)
  })

  it('needs no Firebase code: the check and the name rule import nothing', () => {
    for (const path of ['app/utils/reader-sign-in-link.ts', 'app/utils/reader-name.ts', 'app/utils/reader-messages.ts']) {
      expect(source(path), path).not.toMatch(/\bimport\b/)
    }
  })

  it('is checked on load, in the browser only, before the sign-in code is asked for', () => {
    const dialog = source('app/components/ReaderSignInDialog.vue')
    expect(dialog).toMatch(/onMounted\(\(\) => \{\s*if \(isReaderSignInLink\(route\.query\)\) void completeLinkSignIn\(\)/)
    // Every other page only drops a waiting email that is a day old, which reads storage alone.
    expect(dialog).toMatch(/else recallSignInEmail\(\)/)
    expect(dialog).not.toMatch(/firebase-reader-sign-in|from ['"]firebase/)
    expect(source('app/app.vue')).toMatch(/<ClientOnly><ReaderSignInDialog \/><\/ClientOnly>/)
    // The composable asks for the sign-in code only inside a function a sign-in step calls.
    const composable = source('app/composables/useReader.ts')
    expect(composable.match(/import\(/g)).toHaveLength(2)
    expect(composable).toMatch(/signInModule \?\?= import\('~\/utils\/firebase-reader-sign-in'\)/)
  })
})

describe('the address around a link', () => {
  it('removes only what Firebase added once the link is spent', () => {
    expect(withoutSignInLink({ tag: 'rust', mode: 'signIn', oobCode: 'abc', apiKey: 'key', lang: 'en', continueUrl: 'x', tenantId: 't' }))
      .toEqual({ tag: 'rust' })
    expect(withoutSignInLink({})).toEqual({})
  })

  it('sends the reader back to the page they asked from, without an older link or a fragment', () => {
    expect(signInContinueUrl('http://localhost:3002/blog/a-post?tag=rust#top')).toBe('http://localhost:3002/blog/a-post?tag=rust')
    expect(signInContinueUrl('https://blichstudio.com/privacy?apiKey=k&oobCode=old&mode=signIn&lang=en')).toBe('https://blichstudio.com/privacy')
    expect(signInContinueUrl('https://blichstudio.com/')).toBe('https://blichstudio.com/')
  })
})

describe('coming back to the comments after a link sign-in', () => {
  const LINK = { apiKey: 'key', oobCode: 'abc', mode: 'signIn', lang: 'en' }

  it('carries the place as one query value, never as a fragment', () => {
    expect(signInContinueUrl('http://localhost:3002/blog/a-post?tag=rust#comments'))
      .toBe('http://localhost:3002/blog/a-post?tag=rust&readerAt=comments')
    expect(signInContinueUrl('https://blichstudio.com/projects/a-game#comments'))
      .toBe('https://blichstudio.com/projects/a-game?readerAt=comments')
    // Asked again from the address an earlier link left: still one marker.
    const again = new URL(signInContinueUrl('https://blichstudio.com/blog/a-post?readerAt=comments&oobCode=old&mode=signIn#comments'))
    expect(again.searchParams.getAll(SIGN_IN_PLACE_PARAMETER)).toEqual(['comments'])
    expect(again.hash).toBe('')
    expect(again.searchParams.has('oobCode')).toBe(false)
  })

  it('carries no place when the link is not asked from the comments', () => {
    for (const href of [
      'https://blichstudio.com/blog/a-post',
      'https://blichstudio.com/blog/a-post#top',
      'https://blichstudio.com/blog/a-post#comments-2',
      // A marker left in the address is not a place the reader is at now.
      'https://blichstudio.com/blog/a-post?readerAt=comments',
      'https://blichstudio.com/blog/a-post?readerAt=comments#top',
    ]) {
      expect(new URL(signInContinueUrl(href)).searchParams.has(SIGN_IN_PLACE_PARAMETER), href).toBe(false)
    }
  })

  it('is not a sign-in link, and does not hide one', () => {
    expect(isReaderSignInLink({ readerAt: 'comments' })).toBe(false)
    expect(isReaderSignInLink({ readerAt: 'comments', mode: 'signIn' })).toBe(false)
    expect(isReaderSignInLink({ readerAt: 'signIn' })).toBe(false)
    expect(isReaderSignInLink({ ...LINK, readerAt: 'comments' })).toBe(true)
    expect(isReaderSignInLink({ ...LINK, readerAt: ['comments', 'x'] })).toBe(true)
    // What the helpers know as Firebase's own is untouched by the marker's name.
    expect(withoutSignInLink({ ...LINK, readerAt: 'comments' })).toEqual({ readerAt: 'comments' })
  })

  it('ends at the comments once the link is cleared, with the marker gone', () => {
    expect(addressAfterSignInLink({ path: '/blog/a-post', query: { ...LINK, tag: 'rust', readerAt: 'comments' }, hash: '' }))
      .toEqual({ path: '/blog/a-post', query: { tag: 'rust' }, hash: '#comments' })
    expect(addressAfterSignInLink({ path: '/projects/a-game', query: { ...LINK, readerAt: ['comments'] }, hash: '#top' }))
      .toEqual({ path: '/projects/a-game', query: {}, hash: '#comments' })
  })

  it('leaves the address as before when there is no place, and drops a marker it does not know', () => {
    expect(addressAfterSignInLink({ path: '/blog/a-post', query: { ...LINK, tag: 'rust' }, hash: '#top' }))
      .toEqual({ path: '/blog/a-post', query: { tag: 'rust' }, hash: '#top' })
    expect(addressAfterSignInLink({ path: '/blog/a-post', query: { ...LINK, readerAt: 'https://evil.example/#x' }, hash: '' }))
      .toEqual({ path: '/blog/a-post', query: {}, hash: '' })
    expect(addressAfterSignInLink({ path: '/blog/a-post', query: { ...LINK, readerAt: null }, hash: '' }))
      .toEqual({ path: '/blog/a-post', query: {}, hash: '' })
  })

  it('is cleared by the one function that clears a link, and keeps nothing in browser storage', () => {
    const composable = source('app/composables/useReader.ts')
    expect(composable).toMatch(/if \(!isReaderSignInLink\(current\.query\)\) return\s*void router\.replace\(addressAfterSignInLink\(current\)\)/)
    const helpers = source('app/utils/reader-sign-in-link.ts')
    expect(helpers.match(/setItem\(/g)).toHaveLength(1)
    expect(helpers).toMatch(/setItem\(EMAIL_KEY/)
  })
})

describe('the typed email', () => {
  it.each([
    ['ada@example.com', 'ada@example.com'],
    ['  ada@example.com  ', 'ada@example.com'],
    ['ada+site@mail.example.co.uk', 'ada+site@mail.example.co.uk'],
  ])('accepts %j', (typed, email) => {
    expect(readerEmailFrom(typed)).toBe(email)
  })

  it.each([[''], ['   '], ['ada'], ['ada@'], ['@example.com'], ['ada@example'], ['ada @example.com'], ['a@b.c' + 'x'.repeat(250)]])(
    'refuses %j',
    typed => {
      expect(readerEmailFrom(typed)).toBeUndefined()
    },
  )

  function memoryStore() {
    const values = new Map<string, string>()
    return {
      values,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
      removeItem: (key: string) => { values.delete(key) },
    }
  }

  it('is kept under one key while the reader waits, and is gone once forgotten', () => {
    const store = memoryStore()
    expect(recallSignInEmail(store)).toBeUndefined()
    rememberSignInEmail('ada@example.com', store)
    expect([...store.values.keys()]).toEqual(['blich-reader-sign-in-email'])
    expect(recallSignInEmail(store)).toBe('ada@example.com')
    forgetSignInEmail(store)
    expect(store.values.size).toBe(0)
    expect(recallSignInEmail(store)).toBeUndefined()
  })

  it('is stored with the time it was typed and dropped once it is a day old', () => {
    const store = memoryStore()
    const typedAt = 1_800_000_000_000
    rememberSignInEmail('ada@example.com', store, typedAt)
    expect(JSON.parse(store.values.get('blich-reader-sign-in-email')!)).toEqual({ email: 'ada@example.com', savedAt: typedAt })

    expect(recallSignInEmail(store, typedAt + SIGN_IN_EMAIL_MAX_AGE_MS - 1)).toBe('ada@example.com')
    expect(store.values.size).toBe(1)
    // Reading it is the clean-up: no sign-in code is involved.
    expect(recallSignInEmail(store, typedAt + SIGN_IN_EMAIL_MAX_AGE_MS)).toBeUndefined()
    expect(store.values.size).toBe(0)
  })

  it.each([
    ['not an email', JSON.stringify({ email: '<script>', savedAt: 1_800_000_000_000 })],
    ['no time', JSON.stringify({ email: 'ada@example.com' })],
    ['a time in the future', JSON.stringify({ email: 'ada@example.com', savedAt: 1_800_000_000_000 + 60_000 })],
    ['a bare address from before', 'ada@example.com'],
    ['not JSON', '{'],
    ['null', 'null'],
  ])('removes a stored value that is %s', (_label, raw) => {
    const store = memoryStore()
    store.setItem('blich-reader-sign-in-email', raw)
    expect(recallSignInEmail(store, 1_800_000_000_000)).toBeUndefined()
    expect(store.values.size).toBe(0)
  })

  it('carries on when storage is unavailable or refuses', () => {
    const broken = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    }
    expect(() => rememberSignInEmail('ada@example.com', broken)).not.toThrow()
    expect(recallSignInEmail(broken)).toBeUndefined()
    expect(() => forgetSignInEmail(broken)).not.toThrow()
    expect(() => rememberSignInEmail('ada@example.com', undefined)).not.toThrow()
  })

  it('is the only thing the sign-in code writes to browser storage, and no token ever is', () => {
    const writers = ['app/composables/useReader.ts', 'app/utils/reader-sign-in-flow.ts', 'app/components/ReaderSignInDialog.vue', 'app/utils/firebase-reader-sign-in.ts', 'app/app.vue']
    for (const path of writers) expect(source(path), path).not.toMatch(/localStorage|sessionStorage|setItem\(/)
    expect(source('app/utils/firebase-reader-sign-in.ts')).toMatch(/persistence: inMemoryPersistence/)
    const link = source('app/utils/reader-sign-in-link.ts')
    expect(link.match(/setItem\(/g)).toHaveLength(1)
    expect(link).toMatch(/setItem\(EMAIL_KEY, JSON\.stringify\(\{ email, savedAt: now \}\)\)/)
  })
})

describe('the display name rule', () => {
  it.each([
    ['Ada'],
    ['  Ada Reader  '],
    ['Žofie Nováková 🦊'],
    ['<b>Ada</b> & co.'],
    ['x'.repeat(100)],
    ['🦊'.repeat(100)],
    [` ${'x'.repeat(100)}​​ `],
  ])('accepts %j', typed => {
    expect(readerNameProblem(typed)).toBeUndefined()
  })

  it.each([[''], ['   '], ['\n\t'], ['​‮'], ['\u0000']])('finds nothing to show in %j', typed => {
    expect(readerNameProblem(typed)).toBe('empty')
  })

  it.each([['x'.repeat(101)], ['🦊'.repeat(101)], ['​'.repeat(401)]])('finds %j too long', typed => {
    expect(readerNameProblem(typed)).toBe('too-long')
  })

  it('removes control, zero-width and direction-override characters and trims, as the gateway does', () => {
    expect(cleanReaderName('  A\u0000da‮ Reader​   ')).toBe('Ada Reader')
  })

  it('is never filled in for the reader, least of all from their email', () => {
    const dialog = source('app/components/ReaderSignInDialog.vue')
    expect(dialog).toMatch(/const displayName = ref\(''\)/)
    expect(dialog.match(/displayName\.value = [^\n]*/g)).toEqual(["displayName.value = ''", "displayName.value = ''"])
    expect(dialog).toMatch(/id="reader-sign-in-name"[\s\S]*?autocomplete="off"/)
    expect(dialog).not.toMatch(/type="password"/)
  })
})

describe('reader-facing sign-in messages', () => {
  const unavailable = 'Sign-in is unavailable right now. Please try again later.'

  it('says the email could not be confirmed and points to the emailed link', () => {
    const text = readerSignInMessage('READER_EMAIL_UNVERIFIED')
    expect(text).toMatch(/could not be confirmed/)
    expect(text).toMatch(/link sent to your email/)
  })

  it('has no Google-only wording in codes both ways of signing in share', () => {
    for (const code of [
      'READER_EMAIL_UNVERIFIED',
      'READER_TOKEN_INVALID',
      'READER_PROVIDER_NOT_ALLOWED',
      'READER_NAME_REQUIRED',
      'READER_SIGN_IN_RATE_LIMITED',
      'READER_SIGN_IN_UNAVAILABLE',
      'auth/network-request-failed',
    ]) {
      expect(readerSignInMessage(code), code).not.toMatch(/google/i)
    }
  })

  it.each([['auth/invalid-action-code'], ['auth/expired-action-code']])('says in plain words that a link is used or expired (%s)', code => {
    expect(isSpentLinkCode(code)).toBe(true)
    expect(readerSignInMessage(code)).toBe('This sign-in link has already been used or has expired.')
  })

  it('treats an address the sign-in code cannot read as a link that cannot be used', () => {
    expect(isSpentLinkCode('auth/argument-error')).toBe(true)
    expect(readerSignInMessage('auth/argument-error')).toBe('This sign-in link is incomplete, so it can’t be used.')
  })

  it('does not call any other failure a spent link', () => {
    for (const code of ['auth/invalid-email', 'auth/network-request-failed', 'READER_TOKEN_INVALID', undefined]) {
      expect(isSpentLinkCode(code)).toBe(false)
    }
  })

  it.each([
    [READER_LINK_WRONG_EMAIL, /isn’t the address this link was sent to/],
    [READER_LINK_TIMED_OUT, /link has timed out/],
    [READER_SIGN_IN_TIMED_OUT, /timed out/],
    [READER_NAME_TOO_LONG, /100 characters or fewer/],
    ['READER_NAME_REQUIRED', /Enter the name/],
    ['auth/invalid-email', /valid email address/],
    ['auth/missing-email', /valid email address/],
    ['auth/quota-exceeded', /No more sign-in emails can be sent today/],
    ['auth/too-many-requests', /Too many attempts/],
    ['READER_SIGN_IN_RATE_LIMITED', /Too many sign-in attempts/],
  ])('has its own text for %s', (code, expected) => {
    const text = readerSignInMessage(code)
    expect(text).toMatch(expected)
    expect(text).not.toBe(unavailable)
  })

  it('falls back to "unavailable" for anything unknown and never echoes the code', () => {
    for (const code of [undefined, 'SOMETHING_NEW', 'auth/internal-error', 'toString', '__proto__']) {
      expect(readerSignInMessage(code)).toBe(unavailable)
    }
  })

  it('stays silent when the reader closed the Google window', () => {
    for (const code of ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled']) {
      expect(readerSignInMessage(code)).toBeUndefined()
    }
  })

  it('reads the code and the status out of a route error or a Firebase error', () => {
    expect(readerErrorCode({ statusCode: 422, data: { data: { code: 'READER_NAME_REQUIRED' } } })).toBe('READER_NAME_REQUIRED')
    expect(readerErrorCode({ data: { code: 'READER_TOKEN_INVALID' } })).toBe('READER_TOKEN_INVALID')
    expect(readerErrorCode({ code: 'auth/invalid-action-code' })).toBe('auth/invalid-action-code')
    expect(readerErrorCode({ code: 42 })).toBeUndefined()
    expect(readerErrorCode(undefined)).toBeUndefined()
    expect(readerErrorStatus({ statusCode: 400 })).toBe(400)
    expect(readerErrorStatus({ status: 422 })).toBe(422)
    expect(readerErrorStatus({ response: { status: 503 } })).toBe(503)
    expect(readerErrorStatus(new Error('offline'))).toBeUndefined()
    expect(readerErrorStatus(null)).toBeUndefined()
  })
})
