import type { StudySession, TutorTurnResponse, WeakSpot } from "../types";

// Compares concept names by meaning-bearing words, so "The Krebs Cycle" and
// "Krebs cycles" match. Symbols like + and # are kept: "C" is not "C++".
export function conceptKey(name: string): string {
  const words = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}+#=<>^*/]+/gu, " ")
    .trim()
    .split(" ")
    .map((w) => (/^[a-z]{3,}s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w));
  const main = words.filter((w) => !["the", "a", "an"].includes(w));
  return (main.length > 0 ? main : words).join(" ");
}

function uniqueConcepts(names: string[] | undefined): Map<string, string> {
  const byKey = new Map<string, string>();
  for (const name of names ?? []) {
    const key = conceptKey(name);
    if (key && !byKey.has(key)) byKey.set(key, name.trim());
  }
  return byKey;
}

/** Applies one tutor turn to the weak-spot and solid-concept lists. */
export function updateConcepts(
  session: Pick<StudySession, "weakSpots" | "solidConcepts">,
  res: Pick<
    TutorTurnResponse,
    "clearedConcepts" | "missedConcepts" | "newlySolidConcepts"
  >
): Pick<StudySession, "weakSpots" | "solidConcepts"> {
  const now = Date.now();
  const cleared = uniqueConcepts(res.clearedConcepts);
  const missed = uniqueConcepts(res.missedConcepts);
  const solid = uniqueConcepts(res.newlySolidConcepts);

  const weakSpots: WeakSpot[] = [];
  const recovered: string[] = [];
  const weakKeys = new Set<string>();
  for (const spot of session.weakSpots) {
    const key = conceptKey(spot.concept);
    weakKeys.add(key);
    if (missed.has(key)) {
      weakSpots.push({
        ...spot,
        streak: 0,
        missCount: spot.missCount + 1,
        lastMissedAt: now,
      });
    } else if (cleared.has(key) || solid.has(key)) {
      // The tutor sometimes reports a right answer on a weak spot as solid.
      if (spot.streak + 1 >= 2) recovered.push(spot.concept);
      else weakSpots.push({ ...spot, streak: spot.streak + 1 });
    } else {
      weakSpots.push(spot);
    }
  }
  for (const [key, concept] of missed) {
    if (!weakKeys.has(key)) {
      weakSpots.push({ concept, streak: 0, missCount: 1, lastMissedAt: now });
    }
  }

  const solidConcepts = session.solidConcepts.filter(
    (name) => !missed.has(conceptKey(name))
  );
  const taken = new Set([...solidConcepts, ...weakSpots.map((w) => w.concept)].map(conceptKey));
  for (const name of [...recovered, ...solid.values()]) {
    const key = conceptKey(name);
    if (taken.has(key)) continue;
    taken.add(key);
    solidConcepts.push(name);
  }

  return { weakSpots, solidConcepts };
}
