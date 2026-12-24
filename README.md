# Strict Tutor — Adaptive Mastery Study App

An adaptive study web app powered by Gemini (`gemini-helium`) and Firebase (Hosting, Firestore, and Cloud Functions v2) that quizzes you one question at a time until you master a topic.

## Features

- **Strict Tutor Behavior**: One question at a time, adaptive difficulty (`foundational` -> `intermediate` -> `advanced` -> `challenge`), plain correction of wrong/partial answers, hints without spoilers, and varied question types (`recall`, `why`, `application`, `comparison`).
- **Weak Spot Tracking**: Missed concepts are tracked and retested in different forms until answered correctly twice in a row.
- **Zero Idle API Usage**: All study history, notes, and mastery progress are stored in Cloud Firestore (with `localStorage` fallback). Browsing past sessions or reviewing weak spots makes zero Gemini API calls.
- **Live Cross-Device Sync**: Enter the same sync passphrase on any computer or phone to sync sessions in real time.
- **Notes & Study Guides**: Paste notes or upload `.pdf`, `.txt`, or `.md` files (extracted client-side).
- **Rich Formatting**: Full Markdown, code blocks, tables, and LaTeX math (`KaTeX`) with Light/Dark mode.
