/**
 * Request plumbing shared by the clients that mirror a user's data to their account: the CSRF header a
 * session-authenticated backend expects on a write, and the timeout every request carries.
 * @package    epicurrents/interface
 * @copyright  2026 Sampsa Lohi
 * @license    Apache-2.0
 */

/** Milliseconds before a request to an account backend is abandoned. A read may be awaited during startup, so this
 *  bounds how long an unreachable backend can delay the viewer opening. */
export const REQUEST_TIMEOUT_MS = 5_000
/**
 * Cookie holding the CSRF token, and the header the backend expects it echoed in. These are Django's defaults and the
 * convention most session-authenticated backends follow; a backend that does not use them simply sees no such cookie
 * and the header is omitted.
 */
const CSRF_COOKIE = 'csrftoken'
const CSRF_HEADER = 'X-CSRFToken'

/** Read a cookie value by name, or an empty string when it is not set. */
const readCookie = (name: string): string => {
    if (typeof document === 'undefined') {
        return ''
    }
    for (const part of document.cookie.split(';')) {
        const [key, ...rest] = part.trim().split('=')
        if (key === name) {
            return decodeURIComponent(rest.join('='))
        }
    }
    return ''
}

/** Headers of a JSON write to an account backend, with the CSRF token when the page carries one. */
export const jsonWriteHeaders = (): Record<string, string> => {
    const headers = { 'Content-Type': 'application/json' } as Record<string, string>
    const csrfToken = readCookie(CSRF_COOKIE)
    if (csrfToken) {
        headers[CSRF_HEADER] = csrfToken
    }
    return headers
}

/** An abort signal that fires after the request timeout, or undefined where it is unavailable. */
export const timeoutSignal = (): AbortSignal | undefined => {
    return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(REQUEST_TIMEOUT_MS)
        : undefined
}
