"use strict";

const PROVIDERS = {
  groq: {
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    format: "openai",
    defaultModel: "openai/gpt-oss-120b"
  },
  openai: {
    endpoint: "https://api.openai.com/v1/chat/completions",
    format: "openai",
    defaultModel: "gpt-4.1-mini"
  },
  gemini: {
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models",
    format: "gemini",
    defaultModel: "gemini-2.5-flash"
  },
  anthropic: {
    endpoint: "https://api.anthropic.com/v1/messages",
    format: "anthropic",
    defaultModel: "claude-3-5-haiku-latest"
  }
};

async function askAI({ provider, model, apiKey, prompt }) {
  const config = PROVIDERS[provider];

  if (!config) throw new Error("Unsupported AI provider.");
  if (!apiKey || apiKey.length < 8) throw new Error("API key is missing.");
  if (!model || model.length > 120) throw new Error("Invalid model.");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  let url = config.endpoint;
  const headers = { "Content-Type": "application/json" };
  let body;

  const system =
    "You are Raahnuma AI, a cautious journey information assistant for Pakistan. " +
    "Use only supplied facts. Never invent live traffic, road closures, weather, " +
    "vehicle restrictions, emergency services or route measurements. " +
    "Clearly distinguish verified data from unavailable data. " +
    "Never encourage unsafe driving. Keep the answer concise.";

  try {
    if (config.format === "openai") {
      headers.Authorization = `Bearer ${apiKey}`;
      body = {
        model,
        temperature: 0.2,
        max_tokens: 650,
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt }
        ]
      };
    } else if (config.format === "gemini") {
      url += `/${encodeURIComponent(model)}:generateContent`;
      url += `?key=${encodeURIComponent(apiKey)}`;

      body = {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 650
        }
      };
    } else {
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";

      body = {
        model,
        max_tokens: 650,
        temperature: 0.2,
        system,
        messages: [{ role: "user", content: prompt }]
      };
    }

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error("Provider rejected the API key.");
      }
      if (response.status === 429) {
        throw new Error("Provider rate limit reached.");
      }
            const errorText = await response.text();
      let detail = "";
      try {
        const parsed = JSON.parse(errorText);
        detail = parsed.error?.message || parsed.message || "";
      } catch {}
      throw new Error(`AI provider request failed (${response.status}): ${detail.slice(0, 300) || response.statusText}`);
    }

    const data = await response.json();
    let answer = "";

    if (config.format === "openai") {
      answer = data.choices?.[0]?.message?.content || "";
    } else if (config.format === "gemini") {
      answer = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "").join("\n") || "";
    } else {
      answer = data.content
        ?.map(part => part.text || "").join("\n") || "";
    }

    if (!answer.trim()) throw new Error("AI returned an empty response.");
    return answer.slice(0, 5000);
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("AI provider request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { PROVIDERS, askAI };