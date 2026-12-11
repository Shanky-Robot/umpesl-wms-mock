/**
 * Decode a JWT's payload WITHOUT verifying its signature. Only for tokens that
 * are already trusted: one this server just minted (login / bridge responses)
 * or one Medusa's `authenticate` has already verified on the request.
 *
 * @returns The payload object, or `null` when the token is malformed.
 */
export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split(".")
    if (parts.length !== 3) {
      return null
    }
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))
  } catch {
    return null
  }
}
