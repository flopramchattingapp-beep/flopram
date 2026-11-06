import "@testing-library/jest-dom";
import path from "path";

const aliasRequire = (id: string) => {
  if (id.startsWith("@/")) {
    return require(path.resolve(process.cwd(), id.replace(/^@\//, "./")));
  }
  return require(id);
};

(globalThis as any).require = (id: string) => aliasRequire(id);

Object.defineProperty(window, "localStorage", {
  value: (() => {
    let store: Record<string, string> = {};
    return {
      getItem: (key: string) => store[key] || null,
      setItem: (key: string, value: string) => { store[key] = value; },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { store = {}; },
      get length() { return Object.keys(store).length; },
      key: (i: number) => Object.keys(store)[i] || null,
    };
  })(),
});

global.fetch = vi.fn();

export function mockFetchResponse(data: any, status = 200) {
  (global.fetch as any).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    headers: new Headers(),
  });
}

export function mockFetchError(error = "Not found", status = 404) {
  (global.fetch as any).mockResolvedValueOnce({
    ok: false,
    status,
    json: async () => ({ error }),
    headers: new Headers(),
  });
}
