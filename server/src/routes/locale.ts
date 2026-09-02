import { Response } from "express";`nimport { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const router = Router();
const prisma = new PrismaClient();

const CULTURE_MAP: Record<string, any> = {
  UG: { greeting: "Oli Otya!", color: "#000000", emoji: "🇺🇬", currency: "UGX" },
  NG: { greeting: "Kedu!", color: "#008751", emoji: "🇳🇬", currency: "NGN" },
  KE: { greeting: "Habari!", color: "#006600", emoji: "🇰🇪", currency: "KES" },
  GH: { greeting: "Ete sen!", color: "#006b3f", emoji: "🇬🇭", currency: "GHS" },
  TZ: { greeting: "Habari!", color: "#1eb53a", emoji: "🇹🇿", currency: "TZS" },
  ZA: { greeting: "Howzit!", color: "#007a4d", emoji: "🇿🇦", currency: "ZAR" },
  US: { greeting: "Howdy!", color: "#0033a0", emoji: "🇺🇸", currency: "USD" },
  GB: { greeting: "Alright!", color: "#012169", emoji: "🇬🇧", currency: "GBP" },
  IN: { greeting: "Namaste!", color: "#ff9933", emoji: "🇮🇳", currency: "INR" },
};

router.get("/detect", authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const ipHeader = req.headers["cf-connecting-ip"] || (req.headers["x-forwarded-for"] as string) || req.ip || "";
    const ip = String(ipHeader).split(",")[0].trim();
    let geo: any = {};
    if (ip && !/^(127\.|::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)) {
      try {
        const r = await fetch(`https://ipapi.co/${ip}/json/`);
        geo = await r.json();
      } catch {}
    }
    const me = await prisma.user.findUnique({ where: { id: req.userId! }, select: { localeCountry: true } });
    const cc = (geo.country_code || me?.localeCountry || "").toUpperCase();
    const culture = CULTURE_MAP[cc] || { greeting: "Hello!", color: "#10b981", emoji: "🌍", currency: "USD" };
    const timezone = geo.timezone || "UTC";
    await prisma.user.update({ where: { id: req.userId! }, data: { localeCountry: cc || null } }).catch(() => {});    return res.json({
      ipHashed: crypto.createHash("sha256").update(ip).digest("hex").slice(0, 10),
      country: geo.country_name || null,
      countryCode: cc || null,
      city: geo.city || null,
      timezone,
      localTime: new Date().toLocaleString("en-US", { timeZone: timezone }),
      culture,
    });
  } catch {
    return res.status(500).json({ error: "Detection failed" });
  }
});

export default router;

