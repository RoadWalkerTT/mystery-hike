const DEFAULT_MODEL = "grok-4.7";

export const CLUE_LANGUAGES = ["zh-Hant", "en"];

export function clueLanguage(value, fallback = "zh-Hant") {
  return CLUE_LANGUAGES.includes(value) ? value : fallback;
}

function httpError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

export const SYSTEM_PROMPT = `You write one checkpoint clue for 遠足歷險 (Hiking Adventure), a hike that reveals one clue at a time.

You will receive verified notes for a single checkpoint. Those notes are the only source of facts.

Rules:
- Use only facts that appear in the verified notes. Do not add landmarks, place names, distances, times, history, wildlife, hazards, or directions.
- Do not write route directions. Do not write safety advice. The organizer keeps those fixed, and they are not part of this task.
- The checkpoint title is the answer key. Do not put the title, or a distinctive word from the title, in the clue or the first two hints.
- Write in the requested language.
- Match the intended difficulty. The clue is the hardest text. It must be solvable from the notes without quoting them verbatim.
- Write exactly three hints. Each hint must be clearer than the one before it. The third hint may almost identify the feature, and it still must not copy turn-by-turn directions.
- If the notes are too thin for a fair clue, set needsMoreNotes to true and say what is missing in refusedToInvent. Still return the most conservative draft you can.
- notesUsed must quote short fragments that actually appear in the notes.
- Return JSON only, with this shape:
{"clue":"","hints":["","",""],"needsMoreNotes":false,"notesUsed":[],"refusedToInvent":""}`;

export function buildCluePrompt({ title, notes, difficulty, language }) {
  return [
    `Language: ${language || "zh-Hant"}`,
    `Checkpoint title (answer key — do not reveal it in the clue): ${title}`,
    `Intended difficulty: ${difficulty || "Medium. Hint at the feature without naming it."}`,
    "Verified notes (the only facts you may use):",
    notes,
  ].join("\n\n");
}

export function parseModelJson(text) {
  const trimmed = String(text ?? "")
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw httpError("Grok did not return JSON", 502, "err.grokNotJson");
  }
}

export function normalizeGenerated(parsed, model) {
  const hints = Array.isArray(parsed?.hints) ? parsed.hints : [];
  if (typeof parsed?.clue !== "string" || hints.length < 3) {
    throw httpError("Grok returned a clue without three hints", 502, "err.grokBadShape");
  }
  return {
    clue: parsed.clue.trim(),
    hints: hints.slice(0, 3).map((hint) => String(hint ?? "").trim()),
    needsMoreNotes: Boolean(parsed.needsMoreNotes),
    notesUsed: Array.isArray(parsed.notesUsed) ? parsed.notesUsed.map(String) : [],
    refusedToInvent: String(parsed.refusedToInvent ?? ""),
    model,
    createdAt: new Date().toISOString(),
  };
}

const PLACEHOLDER_COPY = {
  "zh-Hant": {
    clue: "（本地佔位，不是 Grok）核准筆記裡最先出現的特徵，就是這站要找的東西。",
    hint1: "先找筆記裡的第一個物件，先不要管它的名字。",
    hint2: "那個物件的顏色、數量或形狀都寫在筆記裡。",
    empty: "筆記是空的，先補上你核對過的觀察。",
    prefix: "筆記開頭是：",
  },
  en: {
    clue: "(Local placeholder, not Grok) The first feature in the approved notes is what this stop asks you to find.",
    hint1: "Look for the first object in the notes, and ignore its name for now.",
    hint2: "Its color, count, or shape is written in the notes.",
    empty: "The notes are empty. Add what you verified first.",
    prefix: "The notes begin: ",
  },
};

export function placeholderDraft({ notes, language }) {
  const copy = PLACEHOLDER_COPY[clueLanguage(language)];
  const fragment = String(notes ?? "").replace(/\s+/g, " ").trim().slice(0, 36);
  return {
    clue: copy.clue,
    hints: [copy.hint1, copy.hint2, fragment ? `${copy.prefix}${fragment}` : copy.empty],
    needsMoreNotes: !fragment,
    notesUsed: fragment ? [fragment] : [],
    refusedToInvent: "Local placeholder. This draft did not come from Grok.",
    model: "local-placeholder",
    createdAt: new Date().toISOString(),
  };
}

export async function draftClue({ title, notes, difficulty, language }) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    throw httpError("Set XAI_API_KEY to draft clues with Grok.", 400, "err.missingApiKey");
  }
  const model = process.env.XAI_MODEL || DEFAULT_MODEL;
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      stream: false,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildCluePrompt({ title, notes, difficulty, language: clueLanguage(language) }) },
      ],
    }),
    signal: AbortSignal.timeout(120000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || `Grok request failed (${response.status})`);
    error.status = 502;
    throw error;
  }
  const text = payload.choices?.[0]?.message?.content ?? "";
  return normalizeGenerated(parseModelJson(text), payload.model || model);
}
