import { isAllowedOrigin } from "../src/lib/allowedOrigin";

/**
 * CORS origin policy (single source of truth: src/lib/allowedOrigin.ts).
 *
 * Regression: Capacitor's Android WebView hosts the bundled web assets at
 * origin https://localhost. The previous inline regex only matched
 * tauri.localhost, so EVERY fetch and socket handshake from the Android APK
 * was CORS-rejected and surfaced in-app as "Failed to fetch" — while the
 * same account worked in the mobile browser (Vercel origin). These tests
 * pin the native shell origins, including the Android one.
 */

const CLIENT_URL = "https://custom-client.example.com";

describe("isAllowedOrigin", () => {
  it("allows the Capacitor Android WebView origin (the APK bug)", () => {
    expect(isAllowedOrigin("https://localhost")).toBe(true);
  });

  it("allows native shell origins", () => {
    expect(isAllowedOrigin("capacitor://localhost")).toBe(true);
    expect(isAllowedOrigin("ionic://localhost")).toBe(true);
    expect(isAllowedOrigin("tauri://localhost")).toBe(true);
    expect(isAllowedOrigin("https://tauri.localhost")).toBe(true);
    expect(isAllowedOrigin("http://tauri.localhost")).toBe(true);
  });

  it("allows the deployed web app and CLIENT_URL", () => {
    expect(isAllowedOrigin("https://flopram.vercel.app")).toBe(true);
    expect(isAllowedOrigin("https://custom-client.example.com", CLIENT_URL)).toBe(true);
  });

  it("allows local dev web origins", () => {
    expect(isAllowedOrigin("http://localhost:3000")).toBe(true);
    expect(isAllowedOrigin("http://127.0.0.1:3000")).toBe(true);
  });

  it("allows empty origin (non-browser clients)", () => {
    expect(isAllowedOrigin(undefined)).toBe(true);
  });

  it("rejects unknown web origins", () => {
    expect(isAllowedOrigin("https://evil.example")).toBe(false);
    // Prefix look-alikes must not slip through (localhost.evil.com).
    expect(isAllowedOrigin("https://localhost.evil.com")).toBe(false);
    expect(isAllowedOrigin("https://tauri.localhost.evil.com")).toBe(false);
  });

  it("rejects LAN/tunnel origins in production but allows them in dev", () => {
    const prev = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "production";
      expect(isAllowedOrigin("http://192.168.1.50:3000")).toBe(false);
      expect(isAllowedOrigin("https://random-tunnel.trycloudflare.com")).toBe(false);
      process.env.NODE_ENV = "development";
      expect(isAllowedOrigin("http://192.168.1.50:3000")).toBe(true);
      expect(isAllowedOrigin("https://random-tunnel.trycloudflare.com")).toBe(true);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
