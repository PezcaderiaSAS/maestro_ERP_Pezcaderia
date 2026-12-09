import '@testing-library/jest-dom';
import { vi, afterEach } from 'vitest';

// Silenciar consoleLogger en tests
(globalThis as any).__LOGGER_ENABLED__ = false;

// Mock de localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    key: vi.fn((index: number) => Object.keys(store)[index] || null),
    length: 0,
  };
})();

// Actualizar la propiedad de longitud dinámicamente
Object.defineProperty(localStorageMock, 'length', {
  get: () => Object.keys(localStorageMock.getItem).length,
});

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

// Mock de sessionStorage
const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: vi.fn((key: string) => store[key] || null),
    setItem: vi.fn((key: string, value: string) => { store[key] = value; }),
    removeItem: vi.fn((key: string) => { delete store[key]; }),
    clear: vi.fn(() => { store = {}; }),
    key: vi.fn((index: number) => Object.keys(store)[index] || null),
    length: 0,
  };
})();

Object.defineProperty(window, 'sessionStorage', { value: sessionStorageMock });

// Mock de window.matchMedia (requerido por sweetalert2 en JSDOM, inmune a vi.resetAllMocks)
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// Mock de Crypto para UUIDs en node/browser testing
if (!globalThis.crypto) {
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      randomUUID: () => {
        return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c: any) =>
          (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)
        );
      },
      getRandomValues: (arr: Uint8Array) => {
        for (let i = 0; i < arr.length; i++) {
          arr[i] = Math.floor(Math.random() * 256);
        }
        return arr;
      },
      subtle: {
        digest: async (_alg: string, data: ArrayBuffer) => {
          // Mock determinístico: mismo input → mismo output (para tests)
          const bytes = new Uint8Array(data);
          const sum = Array.from(bytes).reduce((a, b) => a + b, 0);
          return new TextEncoder().encode(sum.toString(16).padStart(64, '0')).buffer;
        }
      }
    }
  });
} else if (!globalThis.crypto.subtle) {
  Object.defineProperty(globalThis.crypto, 'subtle', {
    value: {
      digest: async (_alg: string, data: ArrayBuffer) => {
        const bytes = new Uint8Array(data);
        const sum = Array.from(bytes).reduce((a, b) => a + b, 0);
        return new TextEncoder().encode(sum.toString(16).padStart(64, '0')).buffer;
      }
    }
  });
}

// Mock de window.matchMedia para jsdom (requerido por SweetAlert2 y hooks de responsive queries)
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// Limpieza de Fake Timers después de cada test para prevenir congelamiento de RPC birpc
afterEach(() => {
  vi.useRealTimers();
});


