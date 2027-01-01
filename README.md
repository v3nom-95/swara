# Swara

*Swara* (स्वर, స్వర) means "voice" or "musical note".

[Watch the 4-minute demo](video/swara-demo.mp4) | [Download the Android app](mobile/Swara.apk)

Women's symptoms are often called "normal". WHO estimates endometriosis affects about 10% of reproductive-age women, and that diagnosis takes 4 to 12 years on average ([WHO](https://www.who.int/news-room/fact-sheets/detail/endometriosis)). Swara turns a woman's own words into one page a doctor can act on, then helps if she is dismissed.

| Step | What happens |
| --- | --- |
| **Speak** | She talks or types in her own language. |
| **Body map** | She taps where it hurts and how badly. It adds a plain sentence to her story, which goes through the same checks. |
| **Brief** | Her words become a one-page clinical brief. Each patient-reported line shows the quote behind it. |
| **Appointment** | If the doctor agrees, she records the visit. Swara shows who said what, pulls out tests, referrals, medicines and return dates, and lists questions nobody answered. |
| **Next step** | Uses the recorded visit, or what she remembers. Fixed rules compare it with published guidance and suggest a question, a test to discuss or a second opinion. |
| **Pain diary** | One entry a day. A 30-day chart compares period days with other days, and the summary goes into her brief. |
| **My record** | A timeline of visits, a checklist of what was promised, and a search box: "When is my ultrasound?" Answers quote the exact line. |
| **Reveal** | If she agrees, anonymous data shows which symptoms are dismissed and how long women wait. |

## Run it

Needs Node 22.13 or later. There is nothing to install.

```bash
npm start          # http://localhost:4300
```

To turn on AI and multilingual voice, copy `.env.example` to `.env`, add a [Groq key](https://console.groq.com/keys) and restart. Without a key, a built-in phrase list covers common English phrases and some Hindi and Telugu, and misses a lot.

Recording needs `localhost` or https. The server listens only on this computer; hosting it needs a reverse proxy with https.

## Android app

`mobile/Swara.apk` runs on Android 8 or later, without a computer or server. It uses the same rules and checks as the website (`lib/core.js`).

1. Send the APK to the phone, open it and allow installation from that source. Android warns about apps from outside the Play Store.
2. Open the menu and add a Groq key to turn on voice and AI. It is stored encrypted on the phone. Without it, the built-in phrase list works offline.

**Never build a key into the APK:** anyone with the file could take it out. The build stops if it finds one. Sharing to Reveal isn't in the phone app, because there is no shared server.

To rebuild: `cd mobile && npm install && npm run build`. It needs JDK 17 and the Android SDK in `mobile/.sdk` (build-tools 34.0.0 and platform android-34). Keep `mobile/keystore` private and backed up: updates must be signed with the same key. `mobile/.sdk` is only for building, so you can delete it to free space.

## How it stays trustworthy

- **Nothing invented:** code checks that each quote appears in her story and that every number in the clinical line comes from that quote. Lines that fail are removed (`lib/verify.js`). This cannot prove the clinical wording is a perfect paraphrase, so her quote is always printed beside it.
- **Fixed symptom wording:** recognised symptoms use our standard clinical labels, not the AI's wording. The phrase list also fills in common symptoms the AI misses.
- **Appointments can't be rewritten:** AI only points at numbered sentences in the transcript. Claims must point at a sentence marked as the doctor's, and can't contain numbers that sentence doesn't (`lib/visit.js`).
- **Speakers are inferred from the words, not voices,** so they can be wrong. Tapping a name corrects it and updates the result.
- **Recording needs permission.** The app asks her to confirm the doctor agreed. Recording laws differ by place, so check yours. The audio is not saved after it is transcribed.
- **AI does not choose the advice:** it organises her words, labels what the doctor said, transcribes and translates. Guidance is matched by fixed rules (`lib/challenge.js`).
- **Emergencies use fixed rules**, with or without AI (`lib/redflags.js`).
- **Real sources:** `npm run verify-sources` checks every guideline quote against its published page.
- **Private:** her story is kept in her browser. With AI on, words, recordings and questions to her record are sent to Groq. The server stores only what she agrees to share: symptom types, response type and a waiting-time range. Groups under five are hidden, and "Delete my data" removes her record.

## Data

| File | What it is |
| --- | --- |
| `data/guidelines.json` | 11 quotes from ESHRE 2022, the 2023 international PCOS guideline, WHO, NHLBI and the US Office on Women's Health |
| `data/synthetic.csv` | **600 made-up records.** The probabilities are our assumptions, not findings. Rebuild with `npm run data` |
| `data/eval-phrases.json` | 40 phrases we wrote and labelled, to score symptom detection with `npm run eval` (add `-- --ai` to score the AI) |

## Checks

`npm test` covers quote checking, emergency rules, guidance matching, AI failure, visits, record search, consent and deletion, using a stand-in for Groq.

## Before real patients use it

A clinician must review the emergency rules and guidance matching, native speakers must check the Hindi and Telugu phrases, and it needs testing with real women, plus legal and privacy review.

## Groq limits

Our key allows 8,000 tokens a minute and 100 requests a day, so a few briefs within one minute hit the limit. The app waits up to 12 seconds and retries once, then falls back to the phrase list and says so. Leave about a minute between practice runs, and check your limits at https://console.groq.com/settings/limits.

## Three-minute demo

1. "Priya is fictional, but her story isn't rare. Four doctors in six years."
2. Load Priya's story, or speak it live. Create the brief.
3. Point at a clinical line and show her words light up: "Nothing here was invented."
4. Open Appointment. Ask a teammate playing the doctor for permission, then record: "It's just period pain. Every woman has it."
5. Show who said what and the unanswered questions, then the sentence she can say and the guideline behind it.
6. Record the next visit, where the doctor books a scan. Open My record and ask "When is my ultrasound?"
7. Open Reveal and say clearly that the data is synthetic.
8. "She was never silent. She was unheard."
