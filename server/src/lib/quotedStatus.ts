import { PrismaClient } from "@prisma/client";

/**
 * WhatsApp-style "reply to a status" quote. The message stores a
 * snapshot (id, media, text, background, username) rather than a
 * relation so deleting the status never breaks or empties the quote
 * in the chat. Clients receive `quotedStatus` on every message row.
 */
export async function buildQuotedStatusSnapshot(
  prisma: PrismaClient,
  statusId: unknown
): Promise<Record<string, unknown> | null> {
  if (typeof statusId !== "string" || !statusId || statusId.length > 64) return null;
  const status: any = await (prisma as any).status.findUnique({
    where: { id: statusId },
    select: {
      id: true,
      text: true,
      mediaUrl: true,
      mediaType: true,
      backgroundColor: true,
      user: { select: { username: true } },
    },
  });
  if (!status) {
    // 4.4.6 — Phase 4: replies to a GROUP status used to snapshot
    // nothing (this only looked in the 1-1 Status table), so the
    // reply arrived as a plain message with no quote at all. Fall
    // back to GroupStatus. GroupStatus has no backgroundColor column,
    // so the snapshot uses the default; groupChatId is included so a
    // client can open the group the status was posted in.
    const groupStatus: any = await (prisma as any).groupStatus.findUnique({
      where: { id: statusId },
      select: {
        id: true,
        text: true,
        mediaUrl: true,
        mediaType: true,
        chatId: true,
        user: { select: { username: true } },
      },
    });
    if (!groupStatus) return null;
    return {
      id: groupStatus.id,
      text: typeof groupStatus.text === "string" ? groupStatus.text.slice(0, 200) : null,
      mediaUrl: groupStatus.mediaUrl || null,
      mediaType: groupStatus.mediaType || null,
      backgroundColor: "#16a34a",
      username: groupStatus.user?.username || "someone",
      groupChatId: groupStatus.chatId,
    };
  }
  return {
    id: status.id,
    text: typeof status.text === "string" ? status.text.slice(0, 200) : null,
    mediaUrl: status.mediaUrl || null,
    mediaType: status.mediaType || null,
    backgroundColor: status.backgroundColor || "#16a34a",
    username: status.user?.username || "someone",
  };
}
