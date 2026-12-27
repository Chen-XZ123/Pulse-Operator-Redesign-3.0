export function prepare(message: Uint8Array): Uint8Array;
export function blind(
  publicKey: CryptoKey,
  message: Uint8Array,
): Promise<{ blindedMsg: Uint8Array; inv: Uint8Array }>;
export function finalize(
  publicKey: CryptoKey,
  message: Uint8Array,
  blindSignature: Uint8Array,
  inverse: Uint8Array,
): Promise<Uint8Array>;
export function verify(
  publicKey: CryptoKey,
  signature: Uint8Array,
  message: Uint8Array,
): Promise<boolean>;
