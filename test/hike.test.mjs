import assert from "node:assert/strict";
import test from "node:test";
import { levenshtein } from "../lib/edit-distance.mjs";
import { SYSTEM_PROMPT, buildCluePrompt, parseModelJson, placeholderDraft } from "../lib/grok.mjs";
import {
  advance,
  applyCheckpointUpdate,
  attachGeneration,
  createSession,
  flagConfusion,
  hikerView,
  publishCheckpoint,
  report,
  requestHint,
} from "../lib/hike.mjs";

const route = {
  name: "遠足歷險",
  language: "zh-Hant",
  safety: "Call 999. Do not hike this sample.",
  overview: "Stay on the sample path.",
  checkpoints: [
    {
      id: "pavilion",
      title: "藍色涼亭",
      notes: "四條木柱，一根是藍色。",
      directions: "Stop at the blue post.",
      difficulty: "Medium",
      reviewerNote: "",
      generated: null,
      draft: null,
      published: null,
    },
    {
      id: "stones",
      title: "雙石",
      notes: "兩塊淺灰石頭疊在一起。",
      directions: "Stop at the first bend.",
      difficulty: "Medium",
      reviewerNote: "Too direct",
      generated: null,
      draft: null,
      published: null,
    },
  ],
};

test("edit distance is zero for identical clues and counts a rewrite", () => {
  assert.equal(levenshtein("藍色", "藍色"), 0);
  assert.equal(levenshtein("kitten", "sitting"), 3);
});

test("the clue prompt uses notes only and leaves safety out", () => {
  const prompt = buildCluePrompt({
    title: "藍色涼亭",
    notes: "四條木柱，一根是藍色。",
    difficulty: "Medium",
    language: "zh-Hant",
  });
  assert.match(prompt, /四條木柱/);
  assert.equal(prompt.includes(route.safety), false);
  assert.match(SYSTEM_PROMPT, /Do not write route directions/);
  assert.match(SYSTEM_PROMPT, /Do not write safety advice/);
});

test("hikers see the current published clue, not notes, drafts, or the next stop", () => {
  const generated = placeholderDraft({ notes: route.checkpoints[0].notes });
  let first = attachGeneration(route.checkpoints[0], generated);
  first = publishCheckpoint(first);
  const live = {
    ...route,
    checkpoints: [first, route.checkpoints[1]],
  };
  const session = createSession(live, "session-1");
  const view = hikerView(live, session);
  assert.equal(view.checkpoint.clue, generated.clue);
  assert.deepEqual(view.checkpoint.hints, []);
  assert.equal(view.safety, route.safety);
  assert.equal(JSON.stringify(view).includes("兩塊淺灰"), false);
  assert.equal(JSON.stringify(view).includes(route.checkpoints[0].notes), false);
  assert.equal(Object.hasOwn(view.checkpoint, "id"), false);
});

test("unpublished checkpoints keep directions and withhold the clue", () => {
  const session = createSession(route, "session-2");
  const view = hikerView(route, session);
  assert.equal(view.checkpoint.clue, null);
  assert.equal(view.checkpoint.directions, "Stop at the blue post.");
  assert.throws(() => requestHint(route, session), /not published/);
  assert.throws(() => flagConfusion(route, session), /not published/);
});

test("hints, confusion, and edits are counted from the approved text", () => {
  const generated = {
    clue: "找有顏色的柱",
    hints: ["看柱子", "其中一根顏色不同", "那根是藍色"],
    model: "grok-4.7",
  };
  let first = attachGeneration(route.checkpoints[0], generated);
  first.draft = {
    clue: "四根柱裡，有一根不是木色。",
    hints: ["數一數柱子", "比較它們的顏色", "停在那根藍色的柱旁"],
  };
  first.reviewerNote = "Removed a direct color from the first line.";
  first = publishCheckpoint(first);
  assert.ok(first.published.edit.ratio > 0);

  const secondGenerated = placeholderDraft({ notes: route.checkpoints[1].notes });
  let second = publishCheckpoint(attachGeneration(route.checkpoints[1], secondGenerated));
  const live = { ...route, checkpoints: [first, second] };
  let session = createSession(live, "session-3");
  session = requestHint(live, session);
  session = flagConfusion(live, session);
  session = flagConfusion(live, session);
  session = advance(live, session);
  const summary = report(live, [session]);
  assert.equal(summary.checkpoints[0].hintTaps, 1);
  assert.equal(summary.checkpoints[0].hikersWhoNeededHints, 1);
  assert.equal(summary.checkpoints[0].confusionFlags, 1);
  assert.equal(summary.checkpoints[0].countsTowardGrok, true);
  assert.equal(summary.checkpoints[1].countsTowardGrok, false);
  assert.equal(summary.checkpoints[1].reached, 1);
  assert.equal(summary.editRatioAverage, first.published.edit.ratio);
  assert.equal(hikerView(live, session).checkpoint.clue, second.published.clue);
});

test("a checkpoint update cannot publish or replace the generated draft by itself", () => {
  const generated = placeholderDraft({ notes: "石" });
  const checkpoint = attachGeneration(route.checkpoints[0], generated);
  const updated = applyCheckpointUpdate(checkpoint, {
    notes: "新的筆記",
    published: { clue: "sneaky" },
    generated: { clue: "also sneaky", hints: ["a", "b", "c"] },
  });
  assert.equal(updated.notes, "新的筆記");
  assert.equal(updated.published, null);
  assert.equal(updated.generated.model, "local-placeholder");
});

test("an English placeholder stays in English", () => {
  const draft = placeholderDraft({ notes: "A blue post.", language: "en" });
  assert.match(draft.clue, /Local placeholder/);
  assert.equal(draft.clue.includes("本地佔位"), false);
});

test("model JSON can be fenced", () => {
  const parsed = parseModelJson('```json\n{"clue":"石","hints":["a","b","c"]}\n```');
  assert.equal(parsed.clue, "石");
});
