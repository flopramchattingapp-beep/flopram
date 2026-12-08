import { Router, Response } from "express";
import { authenticate, AuthRequest } from "../middleware/auth";
import { requireTier } from "../middleware/subscription";
import { aiLimiter } from "../middleware/rateLimit";
import { PrismaClient } from "@prisma/client";

const router = Router();
const prisma = new PrismaClient();

async function gemini(system: string, user: string, temperature = 0.4, jsonMode = false): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("AI API key not configured");
  const generationConfig: any = { temperature, maxOutputTokens: 1024 };
  if (jsonMode) generationConfig.responseMimeType = "application/json";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: user }] }],
        systemInstruction: { parts: [{ text: system }] },
        generationConfig,
      }),
    }
  );
  if (!response.ok) throw new Error(`AI error ${response.status}`);
  const data: any = await response.json();
  return data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("\n") || "";
}

router.post("/analyze", authenticate, aiLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { message, context } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "message required" });
    const raw = await gemini(
      `You analyze chat messages. Respond ONLY with JSON: {"sentiment":"positive|negative|neutral","confidence":0.0-1.0,"emoji":"😊","intent":"question|request|info|social","urgency":"low|medium|high","escalation":false,"suggestions":["reply1","reply2","reply3"]}. Suggestions are 3 short smart replies the recipient could send.${context ? " Consider the recent conversation context." : ""}`,
      context ? `Context:\n${context}\n\nMessage: ${message}` : message,
      0.3,
      true
    );
    let analysis: any;
    try { analysis = JSON.parse(raw); } catch { analysis = { sentiment: "neutral", confidence: 0.5, suggestions: [] }; }
    return res.json({ success: true, analysis });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "AI analysis failed" });
  }
});

router.post("/translate", authenticate, aiLimiter, requireTier("premium"), async (req: AuthRequest, res: Response) => {
  try {
    const { message, targetLanguage } = req.body;
    if (!message?.trim() || !targetLanguage) return res.status(400).json({ error: "message and targetLanguage required" });
    const translated = await gemini(
      `Translate the user text to ${targetLanguage}. Return ONLY the translation, nothing else.`,
      message,
      0.1
    );
    return res.json({ original: message, translated: translated.trim(), language: targetLanguage });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Translation failed" });
  }
});

router.post("/suggest", authenticate, aiLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { messages } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) return res.status(400).json({ error: "messages required" });
    const transcript = messages.slice(-6).map((m: any) => `${m.senderName}: ${m.text}`).join("\n");
    const raw = await gemini(
      'Suggest 3 short smart replies for the LAST message in this conversation. Respond ONLY with JSON: {"suggestions":["...","...","..."]}',
      transcript,
      0.7,
      true
    );
    let suggestions: string[] = [];
    try { suggestions = JSON.parse(raw).suggestions || []; } catch {}
    return res.json({ success: true, suggestions });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Suggestions failed" });
  }
});

// 4.4.5 — POST /chat: the route the web/native clients call. Previously the
// route did not exist at all, so every AI reply failed with
// 404 {"error":"Endpoint not found"}. With GEMINI_API_KEY it answers via
// Gemini; without it, it returns 200 {configured:false} so clients can show
// the labelled on-device assistant instead of an error.
router.post("/chat", authenticate, aiLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { message, context } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "message required" });
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({ reply: null, configured: false, error: "AI not configured" });
    }
    const reply = await gemini(
      "You are Flopram AI, a helpful in-app assistant inside the Flopram chat app. Answer briefly and helpfully. If asked about Flopram features, describe them accurately and never invent features that do not exist.",
      context ? `Context:\n${context}\n\nMessage: ${message}` : message,
      0.7
    );
    return res.json({ reply: reply.trim(), configured: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "AI chat failed" });
  }
});

export default router;

