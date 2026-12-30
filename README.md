# Strict Tutor

A study app that quizzes you one question at a time until you master a topic. It's a React app on Firebase Hosting that calls AI models straight from the browser. There is no backend.

## How it works

- **Strict quizzing:** adaptive difficulty, plain correction of wrong or partial answers, hints without spoilers, and varied question types.
- **Weak spots:** a missed concept comes back in different forms until it's answered right twice in a row.
- **Mastery:** needs three advanced questions right in a row, no weak spots, and an answer from every section of the notes. The tutor only judges answers; the app does the counting (`src/lib/progress.ts`).
- **Time crunch:** covers every topic once before retesting anything. Switch it on when starting a quiz, with the button under the chat, or by telling the tutor (`src/lib/cover.ts`).
- **Notes:** paste text or upload PDF, DOCX, PPTX, text files or photos, up to 200,000 characters. Typed text is read on the device; handwritten and scanned pages are transcribed by a model that can read images. Notes can be added mid-session without losing progress.
- **AI models:** an ordered list you manage in the app (OpenRouter, Gemini, or any OpenAI-compatible service that allows browser calls). When one hits its limit or goes down, the next takes over (`src/lib/models.ts`).
- **Sync:** sessions, usage, and the models with their keys are stored in Firestore.

## Access

Accounts use Firebase Authentication with email and password or Google. Someone who joined with Google can add a password under **Account**. A new account has to verify its email and enter an invite code before it can save anything (`src/Gate.tsx`, `src/lib/auth.ts`). `firestore.rules` keeps each account to its own data and to 50 sessions.

- **Invite codes:** each is a document in the `invites` collection, made in the Firebase console. The document ID is the code (8 to 64 letters, digits or dashes). Delete it to stop new people joining.
- **Blocking someone:** disable their user under Authentication in the Firebase console.
- **API keys** are saved to each account without encryption, so anyone with access to the Firebase project can read them. The app tells people this before they join.

## Demo

`/demo` is a public, scripted sample quiz (`src/lib/demo.ts`, `src/Demo.tsx`). It needs no account, calls no AI, and never loads the Firebase code. It uses the same progress rules as the real app.

## Commands

```sh
npm install
npm run dev      # run locally
npm run lint
npm run build    # type-check and build to dist/
npx firebase-tools deploy --only hosting,firestore:rules --project strict-tutor-r13-2026
```

Deploy hosting and rules together, since the rules validate the shape of saved sessions.
