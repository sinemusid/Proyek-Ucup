export interface ProofUrlValidationResult {
  isValid: boolean;
  normalizedUrl: string;
  error?: string;
}

const INVALID_PROOF_URL_MESSAGE =
  'Link bukti pembayaran harus berupa URL valid dengan awalan http:// atau https://.';

export function sanitizeProofUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if ((protocol !== 'http:' && protocol !== 'https:') || !parsed.hostname) {
      return '';
    }
    return trimmed;
  } catch {
    return '';
  }
}

export function isSafeProofUrl(raw: unknown): boolean {
  return sanitizeProofUrl(raw).length > 0;
}

export function validateProofUrlInput(raw: unknown): ProofUrlValidationResult {
  if (raw === undefined || raw === null) {
    return { isValid: true, normalizedUrl: '' };
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { isValid: true, normalizedUrl: '' };
  }

  const sanitized = sanitizeProofUrl(trimmed);
  if (!sanitized) {
    return {
      isValid: false,
      normalizedUrl: '',
      error: INVALID_PROOF_URL_MESSAGE,
    };
  }

  return {
    isValid: true,
    normalizedUrl: sanitized,
  };
}
