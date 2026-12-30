import { isEvaluated, notesId } from "./notes";
import { applyTutorTurn } from "./progress";
import type {
  Difficulty,
  QuestionType,
  StudySession,
  TurnOutcome,
} from "../types";

// The public demo: a scripted quiz with sample answers to pick from. It calls
// no AI and saves nothing, but the counting is the real app's own.

interface DemoAnswer {
  text: string;
  right: boolean;
  feedback: string;
}

interface DemoQuestion {
  id: string;
  concept: string;
  difficulty: Difficulty;
  type: QuestionType;
  text: string;
  hint: string;
  answers: DemoAnswer[];
}

export interface DemoState {
  session: StudySession;
  /** Question ids in the order asked; the last one is open. */
  asked: string[];
  done: boolean;
}

// New concepts come up in this order. Later questions on the same concept are
// used to retest it after a miss.
const QUESTIONS: DemoQuestion[] = [
  {
    id: "energy",
    concept: "Activation energy",
    difficulty: "foundational",
    type: "recall",
    text: "What does an enzyme do to a reaction's activation energy, and does it change the overall $\\Delta G$?",
    hint: "One of them depends only on the reactants and products, not on the path between them.",
    answers: [
      {
        text: "It lowers the activation energy, but ΔG stays the same.",
        right: true,
        feedback:
          "The enzyme offers an easier path, but the reactants and products are the same, so $\\Delta G$ doesn't change.",
      },
      {
        text: "It lowers both, which is why the reaction goes faster.",
        right: false,
        feedback:
          "Only the activation energy drops. $\\Delta G$ depends on the reactants and products, which the enzyme doesn't change.",
      },
    ],
  },
  {
    id: "competitive-1",
    concept: "Competitive inhibition",
    difficulty: "intermediate",
    type: "application",
    text: "You add a competitive inhibitor to an enzyme. What happens to its apparent $K_m$ and its $V_{max}$?",
    hint: "Think about what happens when there is far more substrate than inhibitor.",
    answers: [
      {
        text: "Km stays the same and Vmax goes down, because some of the enzyme is blocked.",
        right: false,
        feedback:
          "That describes pure noncompetitive inhibition. A competitive inhibitor raises the apparent $K_m$ and leaves $V_{max}$ unchanged, because enough substrate can outcompete it for the active site.",
      },
      {
        text: "The apparent Km goes up and Vmax stays the same.",
        right: true,
        feedback:
          "It takes more substrate to reach half the maximum rate, but enough substrate still outcompetes the inhibitor.",
      },
    ],
  },
  {
    id: "km-1",
    concept: "Meaning of Km",
    difficulty: "intermediate",
    type: "comparison",
    text: "Enzyme A has a $K_m$ of 2 µM and enzyme B has a $K_m$ of 200 µM for the same substrate. Which one reaches half of its own maximum rate at the lower substrate concentration?",
    hint: "Go back to the definition: what is happening to the rate when $[S] = K_m$?",
    answers: [
      {
        text: "Enzyme A. Km is the substrate concentration at half of Vmax, so A only needs 2 µM.",
        right: true,
        feedback:
          "$K_m$ is the substrate concentration that gives half of $V_{max}$, so a low $K_m$ means the enzyme works well even when substrate is scarce.",
      },
      {
        text: "Enzyme B, because a bigger Km means a faster enzyme.",
        right: false,
        feedback:
          "$K_m$ isn't a speed. It's the substrate concentration that gives half of $V_{max}$, so enzyme A gets there first, at 2 µM.",
      },
    ],
  },
  {
    id: "competitive-2",
    concept: "Competitive inhibition",
    difficulty: "advanced",
    type: "application",
    text: "Back to a concept you missed. With a competitive inhibitor present, an enzyme runs at 60% of its normal rate. You now flood the solution with substrate. What happens to the rate, and why?",
    hint: "The inhibitor and the substrate want the same spot. Which one is now far more common?",
    answers: [
      {
        text: "It climbs back to nearly the normal Vmax, because the substrate outcompetes the inhibitor for the active site.",
        right: true,
        feedback:
          "Both compete for the active site, so with a large excess of substrate, almost every active site holds substrate.",
      },
      {
        text: "It stays at 60%, because the inhibitor has already blocked those enzymes.",
        right: false,
        feedback:
          "A competitive inhibitor binds reversibly, so it keeps coming off. With a large excess of substrate, substrate takes nearly every free active site and the rate approaches the normal $V_{max}$.",
      },
    ],
  },
  {
    id: "equation-1",
    concept: "Michaelis–Menten equation",
    difficulty: "advanced",
    type: "application",
    text: "Use the Michaelis–Menten equation:\n\n$$v = \\frac{V_{max}[S]}{K_m + [S]}$$\n\nIf $[S] = 3K_m$, what fraction of $V_{max}$ is the enzyme running at?",
    hint: "Replace every $[S]$ with $3K_m$, then see what cancels.",
    answers: [
      {
        text: "One third, because Km is a third of [S].",
        right: false,
        feedback:
          "Substitute $[S] = 3K_m$ and you get $\\frac{3K_m}{K_m + 3K_m} = \\frac{3}{4}$, so the enzyme runs at three quarters of $V_{max}$.",
      },
      {
        text: "Three quarters: 3Km / (Km + 3Km) = 3/4.",
        right: true,
        feedback: "The $K_m$ terms cancel, leaving $\\frac{3}{4}$ of $V_{max}$.",
      },
    ],
  },
  {
    id: "competitive-3",
    concept: "Competitive inhibition",
    difficulty: "advanced",
    type: "comparison",
    text: "Here are two inhibitors. Inhibitor X raises the apparent $K_m$ but leaves $V_{max}$ alone. Inhibitor Y lowers $V_{max}$ but leaves $K_m$ alone. Which one competes for the active site?",
    hint: "Which inhibitor could you overcome just by adding more substrate?",
    answers: [
      {
        text: "X. Enough substrate still gets it to the full Vmax, so the substrate must be outcompeting it.",
        right: true,
        feedback:
          "An unchanged $V_{max}$ with a higher apparent $K_m$ is the signature of competitive inhibition.",
      },
      {
        text: "Y. A lower Vmax means the active sites are blocked.",
        right: false,
        feedback:
          "If Y competed for the active site, extra substrate would bring back the full $V_{max}$. It doesn't, so Y is noncompetitive and X is the competitive one.",
      },
    ],
  },
  {
    id: "competitive-4",
    concept: "Competitive inhibition",
    difficulty: "advanced",
    type: "application",
    text: "On a Lineweaver–Burk plot, the lines with and without an inhibitor cross exactly on the y-axis. What kind of inhibitor is it?",
    hint: "The y-intercept is $1/V_{max}$.",
    answers: [
      {
        text: "Noncompetitive, because the lines meeting means Km hasn't changed.",
        right: false,
        feedback:
          "The y-intercept is $1/V_{max}$, not $K_m$. Meeting there means $V_{max}$ is unchanged, which makes the inhibitor competitive.",
      },
      {
        text: "Competitive. The y-intercept is 1/Vmax, so Vmax is the same with and without it.",
        right: true,
        feedback:
          "Only the slope and x-intercept change, because the apparent $K_m$ goes up while $V_{max}$ stays put.",
      },
    ],
  },
  {
    id: "noncompetitive-1",
    concept: "Noncompetitive inhibition",
    difficulty: "advanced",
    type: "why",
    text: "Why can't adding more substrate restore $V_{max}$ when a pure noncompetitive inhibitor is present?",
    hint: "Where does this inhibitor bind, and does the substrate get in its way?",
    answers: [
      {
        text: "It binds away from the active site, whether or not substrate is bound, so some of the enzyme is always out of action.",
        right: true,
        feedback:
          "Substrate and inhibitor aren't competing for the same site, so extra substrate can't push the inhibitor off.",
      },
      {
        text: "Because it binds the active site more tightly than the substrate does.",
        right: false,
        feedback:
          "It doesn't bind the active site at all. It binds elsewhere, whether or not substrate is there, so some enzyme is always inactive no matter how much substrate you add.",
      },
    ],
  },
  {
    id: "efficiency-1",
    concept: "Catalytic efficiency",
    difficulty: "advanced",
    type: "comparison",
    text: "Enzyme P has $k_{cat} = 100\\ \\text{s}^{-1}$ and $K_m = 10$ µM. Enzyme Q has $k_{cat} = 1000\\ \\text{s}^{-1}$ and $K_m = 1000$ µM. With equal amounts of enzyme, which is faster when substrate is very scarce?",
    hint: "At very low $[S]$, the rate depends on the ratio $k_{cat}/K_m$.",
    answers: [
      {
        text: "Q, because its kcat is ten times higher.",
        right: false,
        feedback:
          "$k_{cat}$ only decides the rate when the enzyme is saturated. At very low $[S]$, $k_{cat}/K_m$ decides it: 10 for P and 1 for Q, so P is faster.",
      },
      {
        text: "P. Its kcat/Km is 10, compared with 1 for Q.",
        right: true,
        feedback:
          "At very low $[S]$, the rate depends on $k_{cat}/K_m$, and P's is ten times higher.",
      },
    ],
  },
  {
    id: "km-2",
    concept: "Meaning of Km",
    difficulty: "advanced",
    type: "application",
    text: "A cell keeps a substrate at 5 µM, and the enzyme that uses it has a $K_m$ of 5 µM. If the substrate doubles to 10 µM, does the rate double too?",
    hint: "Work out the fraction of $V_{max}$ before and after.",
    answers: [
      {
        text: "No. It goes from 1/2 to 2/3 of Vmax, so it rises by about a third.",
        right: true,
        feedback:
          "The enzyme goes from $\\frac{5}{10}$ to $\\frac{10}{15}$ of $V_{max}$. As it fills up, extra substrate helps less and less.",
      },
      {
        text: "Yes. Twice the substrate means twice the rate.",
        right: false,
        feedback:
          "That's only roughly true when $[S]$ is far below $K_m$. Here the enzyme goes from $\\frac{1}{2}$ to $\\frac{2}{3}$ of $V_{max}$, a rise of about a third.",
      },
    ],
  },
  {
    id: "equation-2",
    concept: "Michaelis–Menten equation",
    difficulty: "advanced",
    type: "application",
    text: "An enzyme is running at 20% of $V_{max}$. What is $[S]$ in terms of $K_m$?",
    hint: "Set $\\frac{[S]}{K_m + [S]} = 0.2$ and solve for $[S]$.",
    answers: [
      {
        text: "[S] = 0.25 Km",
        right: true,
        feedback:
          "From $[S] = 0.2K_m + 0.2[S]$, you get $0.8[S] = 0.2K_m$, so $[S] = 0.25K_m$.",
      },
      {
        text: "[S] = 0.2 Km",
        right: false,
        feedback:
          "The rate isn't proportional to $[S]$. Solving $\\frac{[S]}{K_m + [S]} = 0.2$ gives $0.8[S] = 0.2K_m$, so $[S] = 0.25K_m$.",
      },
    ],
  },
  {
    id: "noncompetitive-2",
    concept: "Noncompetitive inhibition",
    difficulty: "advanced",
    type: "application",
    text: "A pure noncompetitive inhibitor puts 40% of an enzyme out of action. What happens to $V_{max}$ and $K_m$?",
    hint: "The other 60% of the enzyme still works completely normally.",
    answers: [
      {
        text: "Vmax stays the same and Km goes up.",
        right: false,
        feedback:
          "That's the competitive pattern. Here $V_{max}$ falls to 60% because less enzyme is working, and $K_m$ stays the same because the rest binds substrate normally.",
      },
      {
        text: "Vmax falls to 60% and Km doesn't change.",
        right: true,
        feedback:
          "Less enzyme is working, but the enzyme that still works binds its substrate as well as before.",
      },
    ],
  },
  {
    id: "efficiency-2",
    concept: "Catalytic efficiency",
    difficulty: "advanced",
    type: "application",
    text: "A mutation halves both the $k_{cat}$ and the $K_m$ of an enzyme. What happens to its catalytic efficiency, and to its rate when saturated with substrate?",
    hint: "Efficiency is $k_{cat}/K_m$. The saturated rate is $k_{cat}[E]$.",
    answers: [
      {
        text: "Efficiency stays the same, but the saturated rate is cut in half.",
        right: true,
        feedback:
          "Both halves cancel in $k_{cat}/K_m$, but the saturated rate depends on $k_{cat}$ alone.",
      },
      {
        text: "Both are cut in half.",
        right: false,
        feedback:
          "The two changes cancel in $k_{cat}/K_m$, so efficiency stays the same. Only the saturated rate, $k_{cat}[E]$, is halved.",
      },
    ],
  },
];

const DEMO_NOTES = `Enzyme kinetics

- Enzymes lower activation energy. They don't change ΔG.
- Michaelis–Menten: v = Vmax[S] / (Km + [S])
- Km = [S] when v is half of Vmax
- Competitive inhibitor: binds the active site. Apparent Km goes up, Vmax same.
- Noncompetitive inhibitor (pure): binds elsewhere. Vmax goes down, Km same.
- Catalytic efficiency = kcat / Km`;

function byId(id: string | undefined): DemoQuestion {
  return QUESTIONS.find((q) => q.id === id) ?? QUESTIONS[0];
}

export function openDemoQuestion(state: DemoState): DemoQuestion {
  return byId(state.asked.at(-1));
}

/** Weak spots first, but never the same concept twice in a row. */
function nextQuestion(session: StudySession, asked: string[]): DemoQuestion {
  const last = byId(asked.at(-1)).concept;
  const askedConcepts = new Set(asked.map((id) => byId(id).concept));
  const leastRecent = (items: DemoQuestion[]) =>
    [...items].sort((a, b) => asked.lastIndexOf(a.id) - asked.lastIndexOf(b.id))[0];

  const weak = session.weakSpots.find((w) => w.concept !== last);
  if (weak) return leastRecent(QUESTIONS.filter((q) => q.concept === weak.concept));
  return (
    QUESTIONS.find((q) => !askedConcepts.has(q.concept)) ??
    leastRecent(
      QUESTIONS.filter((q) => q.concept !== last && q.difficulty === "advanced")
    )
  );
}

function reply(
  session: StudySession,
  outcome: TurnOutcome,
  text: string,
  next: DemoQuestion,
  solid: string[] = []
): StudySession {
  return applyTutorTurn(
    session,
    {
      reply: text,
      outcome,
      nextDifficulty: next.difficulty,
      questionType: next.type,
      questionConcept: next.concept,
      conceptsTested: [],
      clearedConcepts: [],
      missedConcepts: [],
      newlySolidConcepts: solid,
      // The sample notes are one section, so every question is about it.
      notes: {
        id: notesId(session.studyGuideText),
        answered: isEvaluated(outcome) ? 0 : null,
        pending: 0,
      },
      model: "",
    },
    { id: `tutor-${session.messages.length}`, createdAt: Date.now() }
  );
}

function say(session: StudySession, content: string): StudySession {
  const id = `user-${session.messages.length}`;
  return {
    ...session,
    messages: [
      ...session.messages,
      { id, role: "user", content, createdAt: Date.now() },
    ],
  };
}

/** Shows the picked answer straight away, before the tutor's reply. */
export function sayInDemo(state: DemoState, content: string): DemoState {
  return { ...state, session: say(state.session, content) };
}

export function answerDemo(state: DemoState, answer: DemoAnswer): DemoState {
  const { concept } = openDemoQuestion(state);
  const outcome = answer.right ? "correct" : "wrong";
  const verdict = `${answer.right ? "Correct." : "Wrong."} ${answer.feedback}`;
  const solid = answer.right ? [concept] : [];

  // The next question depends on what this answer does to the weak spots.
  const graded = reply(state.session, outcome, verdict, openDemoQuestion(state), solid);
  if (graded.masteryAchieved) return { ...state, session: graded, done: true };
  const next = nextQuestion(graded, state.asked);
  return {
    session: reply(state.session, outcome, `${verdict}\n\n${next.text}`, next, solid),
    asked: [...state.asked, next.id],
    done: false,
  };
}

export function hintDemo(state: DemoState): DemoState {
  const question = openDemoQuestion(state);
  return { ...state, session: reply(state.session, "hint", question.hint, question) };
}

export function reportDemo(state: DemoState): DemoState {
  const question = openDemoQuestion(state);
  const { weakSpots, solidConcepts, consecutiveAdvancedCorrect: streak } = state.session;
  const text = [
    `- **Solid:** ${solidConcepts.join(", ") || "nothing yet"}`,
    `- **Weak:** ${
      weakSpots.map((w) => `${w.concept} (${w.streak}/2 right in a row)`).join(", ") ||
      "nothing right now"
    }`,
    `- **Advanced streak:** ${streak} of the 3 you need for mastery`,
    `\nBack to the question. ${question.text}`,
  ].join("\n");
  return { ...state, session: reply(state.session, "report", text, question) };
}

/** Opens partway in, so the tracker already has something to show. */
export function newDemo(): DemoState {
  const [first] = QUESTIONS;
  const now = Date.now();
  const session: StudySession = {
    id: "demo",
    topic: "Enzyme Kinetics",
    level: "College Biochemistry",
    studyGuideTitle: "Sample notes",
    studyGuideText: DEMO_NOTES,
    difficulty: first.difficulty,
    consecutiveAdvancedCorrect: 0,
    masteryAchieved: false,
    weakSpots: [],
    solidConcepts: [],
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
  let state: DemoState = {
    session: reply(session, "intro", `Let's begin with enzymes. ${first.text}`, first),
    asked: [first.id],
    done: false,
  };
  for (const right of [true, false]) {
    const answer = openDemoQuestion(state).answers.find((a) => a.right === right)!;
    state = answerDemo(sayInDemo(state, answer.text), answer);
  }
  return state;
}
