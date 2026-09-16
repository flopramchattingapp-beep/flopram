import { isChatMember } from "../src/lib/membership";

describe("conversation membership gate", () => {
  const fakeDb = (member: unknown) => ({
    chatMember: { findFirst: async () => member },
  });

  it("allows members", async () => {
    await expect(isChatMember(fakeDb({ id: "m1" }) as any, "c1", "u1")).resolves.toBe(true);
  });

  it("rejects non-members", async () => {
    await expect(isChatMember(fakeDb(null) as any, "c1", "u1")).resolves.toBe(false);
  });

  it("rejects empty ids without querying", async () => {
    const findFirst = jest.fn();
    const db = { chatMember: { findFirst } } as any;
    await expect(isChatMember(db, "", "u1")).resolves.toBe(false);
    await expect(isChatMember(db, "c1", "")).resolves.toBe(false);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
