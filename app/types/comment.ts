// What the public comment list says about an author: never an email, a sign-in
// provider id or a CMS account. `id` is the reader's id for a reader's comment,
// which is how the browser recognises "this comment is mine".
export interface CommentAuthor {
  id: string
  displayName: string
  avatarUrl: string | null
  isStaff: boolean
}

export interface PublicComment {
  id: string
  content: string
  createdAt: string
  user: CommentAuthor
  replies?: PublicComment[]
}

export interface CommentPage {
  data: PublicComment[]
  meta: { totalPages: number }
}
