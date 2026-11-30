// Cloud Run checks Nitro readiness independently of the editorial API.
export default defineEventHandler(() => ({ status: 'ok' }))
