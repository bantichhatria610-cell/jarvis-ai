// JARVIS backend: keeps your API key secret and talks to Claude
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const Anthropic = require("@anthropic-ai/sdk");

const { ANTHROPIC_API_KEY, APP_PASSWORD } = process.env; // secrets live here
if (!ANTHROPIC_API_KEY || !APP_PASSWORD) {
  console.error("Set ANTHROPIC_API_KEY and APP_PASSWORD first.");
  process.exit(1);
}
const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });
const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const app = express();
app.use(express.json({ limit: "50kb" }));

// Only this one page is public
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

// Simple limit for the whole app: 20 requests per minute (protects your credits)
let count = 0;
setInterval(() => (count = 0), 60000);

const hash = s => crypto.createHash("sha256").update(String(s)).digest();

app.post("/api/chat", async (req, res) => {
  if (++count > 20) return res.status(429).json({ error: "limit" });
  if (!crypto.timingSafeEqual(hash(req.get("x-app-password") || ""), hash(encodeURIComponent(APP_PASSWORD))))
    return res.status(401).json({ error: "password" });

  const { messages, lang, now } = req.body || {};
  const valid = Array.isArray(messages) && messages.length > 0 && messages.length <= 21 &&
    messages.every(m => m && ["user", "assistant"].includes(m.role) &&
      typeof m.content === "string" && m.content.trim() && m.content.length <= 4000);
  if (!valid) return res.status(400).json({ error: "bad request" });

  try {
    const result = await client.messages.create({
      model: MODEL,
      max_tokens: 1000,
      system: "You are JARVIS, a helpful personal assistant. Reply in " +
        (lang === "hi" ? "Hindi (Devanagari script)" : "English") +
        " unless the user asks for another language. Your replies are read aloud, " +
        "so keep them short and use plain text without markdown. " +
        "You cannot browse the web or control the phone; say so if asked for live information. " +
        "User's local date and time: " + String(now).slice(0, 100),
      messages: messages.map(({ role, content }) => ({ role, content }))
    });
    const reply = result.content.filter(b => b.type === "text").map(b => b.text).join(" ").trim();
    res.json({ reply: reply || "..." });
  } catch (err) {
    console.error(err.status, err.message); // details stay on the server
    res.status(502).json({ error: "ai" });
  }
});

app.listen(process.env.PORT || 3000, () => console.log("JARVIS is running"));
