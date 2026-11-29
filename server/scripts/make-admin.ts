import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
dotenv.config();

const prisma = new PrismaClient();

function getApprovedAdminEmails(): Set<string> {
  return new Set(
    [process.env.ADMIN_EMAIL || "", ...(process.env.ADMIN_EMAILS || "").split(",")]
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean),
  );
}

async function main() {
  const email = (process.argv[2] || "").trim().toLowerCase();
  const secret = process.env.ADMIN_SECRET;
  const approvedEmails = getApprovedAdminEmails();

  if (!secret || approvedEmails.size === 0) {
    console.error("ADMIN_SECRET and ADMIN_EMAIL or ADMIN_EMAILS must be set in the environment");
    process.exit(1);
  }
  if (!email) {
    console.error("Usage: npm run admin:promote -- <email>");
    process.exit(1);
  }
  if (!approvedEmails.has(email)) {
    console.error("Security: this email is not in the approved administrator allowlist");
    process.exit(1);
  }

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });
  if (!user) {
    console.error(`User not found: ${email}. Register the account normally before promotion.`);
    process.exit(1);
  }
  if (user.isAdmin) {
    console.log(`Already an administrator: ${email} (${user.username})`);
    return;
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { isAdmin: true } }),
    prisma.activityLog.create({
      data: { adminId: user.id, action: "ADMIN_PROMOTED_CLI", details: "Promoted through approved administrator allowlist" },
    }),
  ]);
  console.log(`Promoted to administrator: ${email} (${user.username})`);
}

main()
  .catch((error) => {
    console.error("Administrator promotion failed:", error instanceof Error ? error.message : "Unknown error");
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
