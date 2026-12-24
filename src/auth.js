const encoder = new TextEncoder();

export function authorize(authHeader, rawKeysJson) {
  const match = /^Bearer ([!-~]+)$/i.exec(authHeader ?? "");
  if (!match) return false;

  let keys;
  try {
    keys = JSON.parse(rawKeysJson);
  } catch {
    return false;
  }
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) return false;

  const token = encoder.encode(match[1]);
  let accepted = 0;
  for (const value of Object.values(keys)) {
    if (typeof value !== "string") continue;
    const expected = encoder.encode(value);
    const candidate = new Uint8Array(expected.length);
    candidate.set(token.subarray(0, expected.length));
    const same = crypto.subtle.timingSafeEqual(candidate, expected);
    accepted |= Number(same) & Number(token.length === expected.length);
  }
  return accepted === 1;
}
