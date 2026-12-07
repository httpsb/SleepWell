// SleepWell: Marina proxy (Cloudflare Worker)
//
// Receives Marina's prompt from the SleepWell page, asks an AI model, and returns the
// model's JSON answer. See docs/MARINA_AI_SETUP.md.
//
// Default: Cloudflare Workers AI (free daily allowance, no API key; uses the "AI" binding
// in wrangler.toml). Optional: Claude, with PROVIDER = "claude" and the secret
// ANTHROPIC_API_KEY (`npx wrangler secret put ANTHROPIC_API_KEY`).
//
// Settings in wrangler.toml [vars]:
//   PROVIDER         "workers-ai" (default) or "claude"
//   MODEL            model id for that provider (Workers AI models retire: check the catalog)
//   ALLOWED_ORIGINS  comma-separated, e.g. "https://<you>.github.io,http://localhost:8000"

const RULES_START = "You are the SleepWell Mermaid";  // every Marina prompt starts with her rules
const MAX_PROMPT_CHARS = 12000;
const MAX_TOKENS = 600;

// The shape SleepWell expects back (the app validates it again before showing anything).
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    response_type: { type: "string" },
    source_ids: { type: "array", items: { type: "string" } },
    suggested_follow_up: { type: "string" },
  },
  required: ["message"],
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = {
      "Access-Control-Allow-Origin": ok ? origin : "null",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "content-type",
      "Vary": "Origin",
    };

    if (request.method === "OPTIONS") return new Response(null, { status: ok ? 204 : 403, headers: cors });
    if (request.method !== "POST") return reply({ error: "method_not_allowed" }, 405, cors);
    if (!ok) return reply({ error: "origin_not_allowed" }, 403, cors);

    let body;
    try { body = await request.json(); } catch { return reply({ error: "bad_json" }, 400, cors); }
    const prompt = typeof body?.prompt === "string" ? body.prompt : "";
    if (!prompt.startsWith(RULES_START) || prompt.length > MAX_PROMPT_CHARS) {
      return reply({ error: "bad_prompt" }, 400, cors);
    }

    try {
      const provider = (env.PROVIDER || "workers-ai").toLowerCase();
      const answer = provider === "claude" ? await askClaude(prompt, env) : await askWorkersAI(prompt, env);
      if (!answer || typeof answer.message !== "string") {
        console.error("Model reply was not usable JSON:", JSON.stringify(answer)?.slice(0, 300));
        return reply({ error: "not_json" }, 502, cors);
      }
      return reply(answer, 200, cors);
    } catch (e) {
      // Logged for `npx wrangler tail`; never logs the prompt itself.
      console.error("Marina proxy error:", e?.status || "", String(e?.message || e).slice(0, 300));
      if (e?.status === 429) return reply({ error: "rate_limited" }, 429, cors);
      return reply({ error: "upstream_error", detail: String(e?.message || e).slice(0, 200) }, 502, cors);
    }
  },
};

// ---------- Cloudflare Workers AI (default, free daily allowance) ----------
async function askWorkersAI(prompt, env) {
  if (!env.AI) throw new Error("Missing [ai] binding in wrangler.toml");
  // Marina's rules go in the system message; the sources, observations and question follow.
  const cut = prompt.indexOf("\n\nAPPROVED SOURCES");
  const system = cut > 0 ? prompt.slice(0, cut) : prompt;
  const user = cut > 0 ? prompt.slice(cut + 2) : "Please answer.";

  const model = env.MODEL || "@cf/meta/llama-3.1-8b-instruct-fp8";
  const messages = [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
  let out;
  try {
    // JSON mode first; if this model doesn't support it, ask again for plain text and parse the JSON.
    try {
      out = await env.AI.run(model, {
        messages,
        response_format: { type: "json_schema", json_schema: ANSWER_SCHEMA },
        max_tokens: MAX_TOKENS,
      });
    } catch (e) {
      if (!/json|schema|response_format/i.test(String(e?.message || e))) throw e;
      console.error("JSON mode not available for", model, "- retrying as text");
      out = await env.AI.run(model, { messages, max_tokens: MAX_TOKENS });
    }
  } catch (e) {
    // The free daily allowance is used up, or the model is busy.
    if (/limit|quota|neuron|capacity|429/i.test(String(e?.message || e))) throw { status: 429 };
    throw e;
  }
  const answer = toAnswer(out?.response);
  if (!answer) console.error("Workers AI raw reply:", JSON.stringify(out)?.slice(0, 300));
  return answer;
}

// ---------- Claude (optional) ----------
async function askClaude(prompt, env) {
  if (!env.ANTHROPIC_API_KEY) throw new Error("Missing ANTHROPIC_API_KEY secret");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: env.MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (r.status === 429) throw { status: 429 };
  if (!r.ok) throw new Error("Claude API error " + r.status);
  const data = await r.json();
  return toAnswer((data.content || []).filter(b => b.type === "text").map(b => b.text).join(""));
}

// Accepts an object (JSON mode) or text that contains a JSON object.
function toAnswer(res) {
  if (res && typeof res === "object") return res;
  if (typeof res !== "string") return null;
  const match = res.match(/\{[\s\S]*\}/);
  try { return JSON.parse(match ? match[0] : res); } catch { return null; }
}

function reply(obj, status, headers) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...headers, "content-type": "application/json" },
  });
}
