/**
 * Conversation membership gate (Stage 8).
 *
 * Pure boundary around one Prisma lookup so socket handlers (and any
 * future realtime event) share a single tested rule: only members may
 * join a conversation room or act inside it. Takes the store as a
 * parameter so it unit-tests without a database.
 */

export interface MembershipStore {
  chatMember: {
    findFirst(args: unknown): Promise<unknown | null>;
  };
}

export async function isChatMember(
  db: MembershipStore,
  chatId: string,
  userId: string
): Promise<boolean> {
  if (!chatId || !userId) return false;
  const member = await db.chatMember.findFirst({ where: { chatId, userId } });
  return !!member;
}
