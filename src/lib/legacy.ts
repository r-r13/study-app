// The PIN-based version left the PIN and a plaintext Gemini key in
// localStorage. This removes them from any browser that used it.
const LEGACY_SECRETS =
  /^strict_tutor_(unlocked_pin_v1$|gemini_key_v1_[a-f0-9]{64}$)/;

export function clearLegacySecrets(): void {
  Object.keys(localStorage)
    .filter((k) => LEGACY_SECRETS.test(k))
    .forEach((k) => localStorage.removeItem(k));
}
