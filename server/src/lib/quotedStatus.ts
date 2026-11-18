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
  if (!status) return null;
  return {
    id: status.id,
    text: typeof status.text === "string" ? status.text.slice(0, 200) : null,
    mediaUrl: status.mediaUrl || null,
    mediaType: status.mediaType || null,
    backgroundColor: status.backgroundColor || "#16a34a",
    username: status.user?.username || "someone",
  };
}
