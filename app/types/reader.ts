// What the website may know about a reader. Never an email or a sign-in provider id.
export interface Reader {
  id: string
  displayName: string
  avatarUrl: string | null
  isStaff: boolean
}

export type ReaderSession = { signedIn: false } | { signedIn: true; reader: Reader }
