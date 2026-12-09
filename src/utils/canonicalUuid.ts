/**
 * src/utils/canonicalUuid.ts
 * Determinista nativo RFC-4122 UUID v5 (SHA-1 sobre namespace fijo) para mapear
 * identificadores heredados ('tenant-01', 'tenant-03', 'user-josase-01', '1', etc.)
 * a UUIDs válidos en PostgreSQL/Supabase, preservando UUIDs ya válidos sin alterarlos.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Namespace UUID propio del ERP La Pezcadería (RFC-4122)
const ERP_NAMESPACE_UUID = '7b4e19c0-3f2a-4d8e-9c1b-6a5f0e2d8c41';

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replace(/-/g, '').toLowerCase();
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function encodeUtf8(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(++i);
      code = 0x10000 + (((code & 0x3ff) << 10) | (next & 0x3ff));
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(bytes);
}

function rotl(value: number, bits: number): number {
  return ((value << bits) | (value >>> (32 - bits))) >>> 0;
}

/**
 * Implementación pura en TypeScript de SHA-1 (RFC 3174) para UUID v5 determinista síncrono.
 */
function sha1Bytes(input: Uint8Array): Uint8Array {
  const bitLen = input.length * 8;
  const paddedLen = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(input);
  padded[input.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;

  const w = new Uint32Array(80);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f = 0;
      let k = 0;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }

      const temp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }

  const out = new Uint8Array(20);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  return out;
}

function formatUuidV5FromDigest(digest: Uint8Array): string {
  const bytes = new Uint8Array(16);
  bytes.set(digest.subarray(0, 16));
  // Versión 5 (0101xxxx)
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  // Variante RFC-4122 (10xxxxxx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex: string[] = [];
  for (let i = 0; i < 16; i++) {
    hex.push(bytes[i].toString(16).padStart(2, '0'));
  }
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10, 16).join('')}`;
}

export function isValidUuid(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Convierte de forma determinista un identificador cualquiera (ej. 'tenant-01', 'user-josase-01')
 * a un UUID v5 RFC-4122 válido. Si la entrada ya es un UUID válido, la retorna en minúsculas.
 */
export function toCanonicalUuid(rawId: string, scope?: string): string {
  const trimmed = (rawId || '').trim();
  if (!trimmed) {
    throw new Error('toCanonicalUuid requiere un identificador no vacío');
  }
  if (isValidUuid(trimmed)) {
    return trimmed.toLowerCase();
  }

  const normalized = scope ? `${scope.trim().toLowerCase()}:${trimmed}` : trimmed;
  const nsBytes = uuidToBytes(ERP_NAMESPACE_UUID);
  const nameBytes = encodeUtf8(normalized);
  const combined = new Uint8Array(nsBytes.length + nameBytes.length);
  combined.set(nsBytes, 0);
  combined.set(nameBytes, nsBytes.length);

  return formatUuidV5FromDigest(sha1Bytes(combined));
}

export function tryCanonicalUuid(rawId?: string | null, scope?: string): string | null {
  if (!rawId || typeof rawId !== 'string' || !rawId.trim()) return null;
  return toCanonicalUuid(rawId, scope);
}

export function resolveTenantUuid(tenantIdOrSlug?: string | null): string | null {
  if (!tenantIdOrSlug || !tenantIdOrSlug.trim()) return null;
  const trimmed = tenantIdOrSlug.trim();
  if (isValidUuid(trimmed)) return trimmed.toLowerCase();
  return toCanonicalUuid(trimmed.toLowerCase(), 'tenant');
}

export function resolveActorUuid(actorId?: string | null): string | null {
  if (!actorId || !actorId.trim()) return null;
  const trimmed = actorId.trim();
  if (isValidUuid(trimmed)) return trimmed.toLowerCase();
  return toCanonicalUuid(trimmed, 'actor');
}
