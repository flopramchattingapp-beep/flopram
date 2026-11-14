import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isCallAudioRunning,
  playRemoteLoud,
  stopRemoteLoud,
  unlockCallAudio,
} from "../lib/callAudio";

/**
 * Android WebView starts AudioContext suspended. The old helper returned
 * "boosted" even then, routing the remote stream into a suspended graph and
 * muting the fallback <audio> element -> silent calls. These tests pin the
 * fail-safe contract.
 */

class FakeAudioContext {
  state: "suspended" | "running" | "closed" = "suspended";
  destination = {};
  autoResume = false;
  resume = vi.fn(async () => {
    if (this.autoResume) this.state = "running";
  });
  close = vi.fn(async () => {
    this.state = "closed";
  });
  createBuffer = vi.fn(() => ({}));
  createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn() }));
  createGain = vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn() }));
  createDynamicsCompressor = vi.fn(() => ({
    threshold: { value: 0 },
    knee: { value: 0 },
    ratio: { value: 0 },
    connect: vi.fn(),
  }));
}

function fakeStream(): MediaStream {
  return {
    id: "stream-1",
    getAudioTracks: () => [{ readyState: "live" }],
  } as any;
}

function install(ctx: FakeAudioContext) {
  (window as any).AudioContext = function () {
    return ctx;
  };
}

afterEach(() => {
  stopRemoteLoud();
  delete (window as any).AudioContext;
});

describe("callAudio", () => {
  it("never claims the boost path while the context is suspended", () => {
    const ctx = new FakeAudioContext();
    install(ctx);

    expect(playRemoteLoud(fakeStream(), "stream-1")).toBe(false);
    expect(isCallAudioRunning()).toBe(false);
  });

  it("activates the boost after unlockCallAudio from a user gesture", async () => {
    const ctx = new FakeAudioContext();
    ctx.autoResume = true;
    install(ctx);

    unlockCallAudio();
    await Promise.resolve();

    expect(isCallAudioRunning()).toBe(true);
    expect(playRemoteLoud(fakeStream(), "stream-1")).toBe(true);
  });

  it("stops reporting boost once the context closes", async () => {
    const ctx = new FakeAudioContext();
    ctx.autoResume = true;
    install(ctx);

    unlockCallAudio();
    await Promise.resolve();
    expect(playRemoteLoud(fakeStream(), "stream-1")).toBe(true);
    expect(playRemoteLoud(fakeStream(), "stream-1")).toBe(true);

    stopRemoteLoud();
    expect(isCallAudioRunning()).toBe(false);
  });
});
