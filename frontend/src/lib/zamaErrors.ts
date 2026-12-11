// Classifies errors from the Zama SDK (public decryption).
//
// Right after the second move, the coprocessors still compute the ciphertexts: the relayer answers
// HTTP 400 with the label "not_ready_for_decryption" (seen in @fhevm/sdk RelayerResponseApiError),
// which @zama-fhe/sdk wraps in a NoCiphertextError (code NO_CIPHERTEXT) keeping it as `cause`.
// That case is expected latency and is retried; every other error is reported as is.

const NOT_READY_LABEL = "not_ready_for_decryption";

function causes(error: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = error;
  while (current && chain.length < 20) {
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

export function isNotReadyForDecryption(error: unknown): boolean {
  return causes(error).some((e) => {
    const label = (e as { relayerApiError?: { label?: unknown } }).relayerApiError?.label;
    if (label === NOT_READY_LABEL) return true;
    const message = (e as { message?: unknown }).message;
    return typeof message === "string" && message.includes(`[${NOT_READY_LABEL}]`);
  });
}

/** Short technical description for reports and the console (name, code, message). */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const code = (error as { code?: unknown }).code;
  return `${error.name}${code !== undefined ? ` [${String(code)}]` : ""}: ${error.message.split("\n")[0]}`;
}

export const DECRYPT_RETRY_INTERVAL_MS = 10_000;
export const DECRYPT_RETRY_MAX_MS = 5 * 60_000;
