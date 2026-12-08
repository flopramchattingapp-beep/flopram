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

// 4.4.6 — the web client (client/lib/api.ts aiApi.chat, AIChatWindow.tsx)
// sends { messages: [{ role, content, images?: [{ mimeType, data }] }] }
// and reads { text, images } from the response. Gemini takes the same
// history as native contents parts; images ride as inlineData (base64).
// Roles map to Gemini's "user"/"model"; anything else is treated as user.
type ChatImage = { mimeType?: string; data?: string };
type ChatMessage = { role?: string; content?: string; images?: ChatImage[] };

function toGeminiContents(messages: ChatMessage[]) {
  const built = messages
    .slice(-20)
    .map((m) => {
      const parts: any[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const img of (m.images || []).slice(0, 5)) {
        const raw = String(img.data || "").replace(/^data:[^;]+;base64,/, "");
        if (!raw || !img.mimeType?.startsWith("image/")) continue;
        parts.push({ inlineData: { mimeType: img.mimeType, data: raw } });
      }
      if (parts.length === 0) return null;
      return { role: m.role === "assistant" ? "model" : "user", parts };
    })
    .filter(Boolean) as { role: string; parts: any[] }[];
  // Gemini rejects consecutive same-role turns — fold them into one.
  const folded: { role: string; parts: any[] }[] = [];
  for (const entry of built) {
    const last = folded[folded.length - 1];
    if (last && last.role === entry.role) last.parts.push(...entry.parts);
    else folded.push(entry);
  }
  return folded;
}

async function geminiChat(messages: ChatMessage[]): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("AI API key not configured");
  const contents = toGeminiContents(messages);
  if (contents.length === 0) throw new Error("messages required");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents,
        systemInstruction: { parts: [{ text: "You are Flopram AI, a helpful in-app assistant inside the Flopram chat app. Answer briefly and helpfully. If asked about Flopram features, describe them accurately and never invent features that do not exist." }] },
        generationConfig: { temperature: 0.7, maxOutputTokens: 1024 },
      }),
    }
  );
  if (!response.ok) throw new Error(`AI error ${response.status}`);
  const data: any = await response.json();
  return data.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join("\n") || "";
}

// 4.4.6 — /analyze|/translate|/suggest used to throw 500 "AI API key not
// configured" when GEMINI_API_KEY was unset. They now degrade like /chat:
// 200 { configured:false } so clients can show the on-device fallback
// instead of an error. The key check is cheap and runs before any Gemini call.
function aiNotConfigured(res: Response, extra: Record<string, unknown> = {}) {
  return res.json({ configured: false, error: "AI not configured", ...extra });
}

router.post("/analyze", authenticate, aiLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { message, context } = req.body;
    if (!message?.trim()) return res.status(400).json({ error: "message required" });
    if (!process.env.GEMINI_API_KEY) return aiNotConfigured(res, { success: false, analysis: null });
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
    if (!process.env.GEMINI_API_KEY) return aiNotConfigured(res);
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
    if (!process.env.GEMINI_API_KEY) return aiNotConfigured(res, { success: false, suggestions: [] });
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
//
// 4.4.6 — contract fix (redesign-backend-web-audit §1.3): the 4.4.5 route
// accepted only { message } and returned { reply }, but the web client
// (client/lib/api.ts aiApi.chat + AIChatWindow.tsx) sends a full history
// { messages: [{ role, content, images?: [{ mimeType, data }] }] } and
// reads { text, images } — so every web send 400d and even a fixed request
// rendered an empty string. This handler now accepts BOTH shapes and
// returns BOTH response fields: { text, images, reply, configured }.
// The text model never generates images, so images is always [] for now;
// the field exists so the client shape stays stable if image generation
// is added later. The old { message } / { reply } shape still works.
router.post("/chat", authenticate, aiLimiter, async (req: AuthRequest, res: Response) => {
  try {
    const { message, context, messages } = req.body || {};
    const hasHistory = Array.isArray(messages) && messages.length > 0;
    const hasLegacy = typeof message === "string" && message.trim().length > 0;
    if (!hasHistory && !hasLegacy) {
      return res.status(400).json({ error: "messages or message required" });
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({ reply: null, text: "", images: [], configured: false, error: "AI not configured" });
    }
    const history: ChatMessage[] = hasHistory
      ? messages
      : [{ role: "user", content: context ? `Context:\n${context}\n\nMessage: ${message}` : message }];
    const reply = (await geminiChat(history)).trim();
    return res.json({ reply, text: reply, images: [], configured: true });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "AI chat failed" });
  }
});

export default router;

