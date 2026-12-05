import { editStats } from "./edit-distance.mjs";

function httpError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

const TEXT_FIELDS = ["title", "notes", "directions", "difficulty", "reviewerNote"];

export function normalizeClue(input) {
  const hints = Array.isArray(input?.hints) ? input.hints.slice(0, 3) : [];
  while (hints.length < 3) hints.push("");
  return {
    clue: String(input?.clue ?? "").trim(),
    hints: hints.map((hint) => String(hint ?? "").trim()),
  };
}

export function applyCheckpointUpdate(checkpoint, body) {
  const next = { ...checkpoint };
  for (const key of TEXT_FIELDS) {
    if (typeof body?.[key] === "string") next[key] = body[key].trim();
  }
  if (body?.draft && typeof body.draft === "object") next.draft = normalizeClue(body.draft);
  return next;
}

export function attachGeneration(checkpoint, generated) {
  return {
    ...checkpoint,
    generated,
    draft: normalizeClue(generated),
  };
}

export function publishCheckpoint(checkpoint, now = new Date().toISOString()) {
  const draft = normalizeClue(checkpoint.draft);
  if (!draft.clue || draft.hints.some((hint) => !hint)) {
    throw httpError("Write a clue and three hints before publishing.", 400, "err.publishIncomplete");
  }
  const sourceModel = checkpoint.generated?.model ?? "manual";
  const published = {
    ...draft,
    publishedAt: now,
    sourceModel,
    edit: checkpoint.generated ? editStats(checkpoint.generated, draft) : null,
  };
  return { ...checkpoint, published };
}

export function unpublishCheckpoint(checkpoint) {
  return { ...checkpoint, published: null };
}

export function createSession(route, id, now = new Date().toISOString()) {
  const first = route.checkpoints[0];
  return {
    id,
    createdAt: now,
    checkpointIndex: 0,
    hintLevel: 0,
    confused: {},
    events: [{ type: "start", checkpointId: first?.id ?? null, at: now }],
  };
}

function currentCheckpoint(route, session) {
  return route.checkpoints[session.checkpointIndex] ?? null;
}

function withEvent(session, event) {
  return { ...session, events: [...session.events, event] };
}

export function requestHint(route, session, now = new Date().toISOString()) {
  const checkpoint = currentCheckpoint(route, session);
  if (!checkpoint?.published) {
    throw httpError("This checkpoint is not published yet.", 409, "err.notPublished");
  }
  if (session.hintLevel >= checkpoint.published.hints.length) {
    throw httpError("No further hints.", 409, "err.noFurtherHints");
  }
  const hintLevel = session.hintLevel + 1;
  return withEvent(
    { ...session, hintLevel },
    { type: "hint", checkpointId: checkpoint.id, hintLevel, at: now },
  );
}

export function flagConfusion(route, session, now = new Date().toISOString()) {
  const checkpoint = currentCheckpoint(route, session);
  if (!checkpoint?.published) {
    throw httpError("This checkpoint is not published yet.", 409, "err.notPublished");
  }
  if (session.confused[checkpoint.id]) return session;
  return withEvent(
    { ...session, confused: { ...session.confused, [checkpoint.id]: true } },
    { type: "confuse", checkpointId: checkpoint.id, at: now },
  );
}

export function advance(route, session, now = new Date().toISOString()) {
  const checkpoint = currentCheckpoint(route, session);
  if (!checkpoint?.published) {
    throw httpError("This checkpoint is not published yet.", 409, "err.notPublished");
  }
  return withEvent(
    { ...session, checkpointIndex: session.checkpointIndex + 1, hintLevel: 0 },
    { type: "advance", checkpointId: checkpoint.id, at: now },
  );
}

export function logPanel(route, session, panel, now = new Date().toISOString()) {
  if (panel !== "safety" && panel !== "directions") {
    throw httpError("Unknown panel.", 400, "err.unknownPanel");
  }
  const checkpoint = currentCheckpoint(route, session);
  const type = panel === "safety" ? "open-safety" : "open-directions";
  return withEvent(session, {
    type,
    checkpointId: checkpoint?.id ?? null,
    at: now,
  });
}

export function hikerView(route, session) {
  const total = route.checkpoints.length;
  const index = session.checkpointIndex;
  const done = index >= total;
  const checkpoint = done ? null : route.checkpoints[index];
  const published = checkpoint?.published ?? null;
  return {
    name: route.name,
    safety: route.safety,
    overview: route.overview,
    progress: {
      index: Math.min(index, total),
      total,
      done,
    },
    checkpoint: checkpoint
      ? {
          order: index + 1,
          directions: checkpoint.directions,
          published: Boolean(published),
          clue: published?.clue ?? null,
          hints: published ? published.hints.slice(0, session.hintLevel) : [],
          hintsAvailable: published ? published.hints.length : 0,
          hintLevel: session.hintLevel,
          confused: Boolean(session.confused[checkpoint.id]),
        }
      : null,
  };
}

function sessionsReached(sessions, order) {
  return sessions.filter((session) => session.checkpointIndex >= order).length;
}

export function report(route, sessions) {
  const checkpoints = route.checkpoints.map((checkpoint, order) => {
    const events = sessions.flatMap((session) =>
      session.events.filter((event) => event.checkpointId === checkpoint.id),
    );
    const reached = sessionsReached(sessions, order);
    const hintEvents = events.filter((event) => event.type === "hint");
    const hikersWhoNeededHints = sessions.filter((session) =>
      session.events.some((event) => event.type === "hint" && event.checkpointId === checkpoint.id),
    ).length;
    const confusionFlags = events.filter((event) => event.type === "confuse").length;
    const fromGrok = Boolean(checkpoint.published?.sourceModel?.startsWith("grok"));
    return {
      id: checkpoint.id,
      title: checkpoint.title,
      published: Boolean(checkpoint.published),
      sourceModel: checkpoint.published?.sourceModel ?? checkpoint.generated?.model ?? null,
      reached,
      hintTaps: hintEvents.length,
      hikersWhoNeededHints,
      hintRate: reached ? Math.round((hikersWhoNeededHints / reached) * 1000) / 1000 : 0,
      confusionFlags,
      directionsOpens: events.filter((event) => event.type === "open-directions").length,
      safetyOpens: events.filter((event) => event.type === "open-safety").length,
      edit: checkpoint.published?.edit ?? null,
      countsTowardGrok: fromGrok,
      needsMoreNotes: Boolean(checkpoint.generated?.needsMoreNotes),
      reviewerNote: checkpoint.reviewerNote ?? "",
      example: checkpoint.published
        ? {
            generatedClue: checkpoint.generated?.clue ?? null,
            approvedClue: checkpoint.published.clue,
            generatedHints: checkpoint.generated?.hints ?? null,
            approvedHints: checkpoint.published.hints,
            refusedToInvent: checkpoint.generated?.refusedToInvent ?? "",
            notesUsed: checkpoint.generated?.notesUsed ?? [],
          }
        : null,
    };
  });

  const grokEdits = checkpoints.filter((row) => row.countsTowardGrok && row.edit);
  const editRatioAverage = grokEdits.length
    ? Math.round((grokEdits.reduce((sum, row) => sum + row.edit.ratio, 0) / grokEdits.length) * 1000) / 1000
    : null;

  return {
    route: route.name,
    sessions: sessions.length,
    finished: sessions.filter((session) => session.checkpointIndex >= route.checkpoints.length).length,
    editRatioAverage,
    checkpoints,
  };
}
