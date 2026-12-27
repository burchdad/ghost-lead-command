export const ELIGIBILITY_PATH = "/api/lead-eligibility/check";

export async function hasEligibilityCredential(request: Request) {
  const expected = process.env.LEAD_COMMAND_ELIGIBILITY_KEY_HASH || "";
  const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("authorization") || "");
  if (!/^[a-f0-9]{64}$/.test(expected) || !match) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(match[1])));
  const actual = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  return difference === 0;
}
