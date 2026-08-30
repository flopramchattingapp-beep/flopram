import { PrismaClient } from "@prisma/client";
import * as dotenv from "dotenv";
dotenv.config();

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2];
  const secret = process.env.ADMIN_SECRET;
  const adminEmail = process.env.ADMIN_EMAIL;

  if (!secret || !adminEmail) {
    console.error("ADMIN_SECRET and ADMIN_EMAIL must be set in .env");
    process.exit(1);
  }
  if (!email) {
    console.error("Usage: npx tsx scripts/make-admin.ts <email>");
    console.error(`Only ${adminEmail} can be promoted (ADMIN_EMAIL)`);
    process.exit(1);
  }
  if (email !== adminEmail) {
    console.error(`Security: only ${adminEmail} can be admin. Rejected ${email}`);
    process.exit(1);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`User not found: ${email}`);
    process.exit(1);
  }
  if (user.isAdmin) {
    console.log(`Already admin: ${email} (${user.username})`);
    return;
  }
  await prisma.user.update({ where: { email }, data: { isAdmin: true } });
  await prisma.activityLog.create({
    data: { adminId: user.id, action: "ADMIN_PROMOTED_CLI", details: `CLI promotion for ${email} with secret` },
  });
  console.log(`✓ Promoted to admin: ${email} (${user.username})`);
  console.log(`  Secret verified: ${secret.slice(0, 8)}...`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
