import { beforeEach, describe, expect, it } from "vitest";
import {
  addMissedCall,
  bumpOrdersUnread,
  countMissedCalls,
  countNewChannels,
  countUnseenTxEvents,
  isUpdateUnseen,
  markCallsSeen,
  markChannelSeen,
  markChannelsSeenFor,
  markOrdersSeen,
  markUpdateSeen,
  setOrdersUnreadCount,
  setUpdateAvailable,
} from "../lib/badges";

/**
 * Dock badge store (lib/badges.ts). Honest counts only:
 *  - calls    → history entries not yet marked seen
 *  - channels → channels whose _count.messages grew since last seen
 *  - orders   → unseen transaction events (server count + tx-event bumps)
 *  - updates  → dot while the available version is unacknowledged
 */

const U = "user-1";

beforeEach(() => {
  localStorage.clear();
  // The updates dot is module-level (live session); reset via the API.
  setUpdateAvailable(U, null);
});

describe("missed calls badge", () => {
  it("counts history entries that have not been marked seen", () => {
    expect(countMissedCalls(U, [{ id: "c1" }, { id: "c2" }, { id: "c3" }])).toBe(3);
  });

  it("marking the Calls tab clears the count even for newer lists", () => {
    markCallsSeen(U, ["c1", "c2"]);
    expect(countMissedCalls(U, [{ id: "c1" }, { id: "c2" }])).toBe(0);
    // c3 was never surfaced as seen → still counted.
    expect(countMissedCalls(U, [{ id: "c1" }, { id: "c3" }])).toBe(1);
  });

  it("addMissedCall is idempotent and ignores blanks", () => {
    addMissedCall(U, "c1");
    addMissedCall(U, "c1");
    addMissedCall("", "c2");
    addMissedCall(U, "");
    expect(countMissedCalls(U, [{ id: "c1" }, { id: "c2" }])).toBe(1);
  });
});

describe("channels badge", () => {
  const list = (n: number) => [{ id: "ch-1", _count: { messages: n } }];

  it("a channel whose message count grew is counted as new", () => {
    markChannelsSeenFor(U, list(5));
    expect(countNewChannels(U, list(5))).toBe(0);
    expect(countNewChannels(U, list(6))).toBe(1);
  });

  it("per-channel markChannelSeen keeps other channels untouched", () => {
    markChannelsSeenFor(U, [
      { id: "ch-1", _count: { messages: 5 } },
      { id: "ch-2", _count: { messages: 2 } },
    ]);
    markChannelSeen(U, "ch-1", 9);
    expect(countNewChannels(U, [{ id: "ch-1", _count: { messages: 9 } }])).toBe(0);
    expect(countNewChannels(U, [{ id: "ch-2", _count: { messages: 3 } }])).toBe(1);
  });

  it("entries without a real message count never count as new", () => {
    expect(countNewChannels(U, [{ id: "x" }, { id: "y", _count: {} }, null])).toBe(0);
  });
});

describe("orders badge", () => {
  it("seeds from the server count, bumps live, clears on open", () => {
    setOrdersUnreadCount(U, 3);
    expect(countUnseenTxEvents(U)).toBe(3);
    bumpOrdersUnread(U);
    bumpOrdersUnread(U);
    expect(countUnseenTxEvents(U)).toBe(5);
    markOrdersSeen(U);
    expect(countUnseenTxEvents(U)).toBe(0);
  });

  it("re-seeding replaces (never adds to) the local count", () => {
    bumpOrdersUnread(U);
    setOrdersUnreadCount(U, 7);
    expect(countUnseenTxEvents(U)).toBe(7);
  });

  it("guards against missing user and negative counts", () => {
    setOrdersUnreadCount("", 5);
    bumpOrdersUnread("");
    markOrdersSeen("");
    expect(countUnseenTxEvents("")).toBe(0);
    setOrdersUnreadCount(U, -4);
    expect(countUnseenTxEvents(U)).toBe(0);
  });
});

describe("updates dot", () => {
  it("shows only while the available version is unseen", () => {
    expect(isUpdateUnseen(U)).toBe(false); // no update known
    setUpdateAvailable(U, "3.8.0");
    expect(isUpdateUnseen(U)).toBe(true);
    markUpdateSeen(U, "3.8.0");
    expect(isUpdateUnseen(U)).toBe(false);
    setUpdateAvailable(U, "3.9.0");
    expect(isUpdateUnseen(U)).toBe(true); // new version → dot again
  });

  it("markUpdateSeen without a user never writes", () => {
    setUpdateAvailable(U, "3.8.0");
    markUpdateSeen("", "3.8.0");
    expect(isUpdateUnseen(U)).toBe(true);
  });
});
