export async function sha256(bytes) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('SHA-256 requires Web Crypto in a secure context. Use HTTPS or localhost.');
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
}
