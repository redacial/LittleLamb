# Intro-video captions — runbook

**What it is:** every nanny intro video gets auto-generated captions and a transcript
(WCAG 1.2.2 / 1.2.3). Architecture and the why: DECISIONS.md **D82**.

## One-time setup (per Firebase project: staging AND prod)

1. Enable the API:
   ```
   gcloud services enable videointelligence.googleapis.com --project littlelamb-sb-staging
   gcloud services enable videointelligence.googleapis.com --project littlelamb-sb
   ```
   (Or Google Cloud console → APIs & Services → Library → "Cloud Video Intelligence API".)
2. Deploy the function and the updated rules:
   ```
   npm run deploy:functions:staging   # deploys onIntroVideoFinalized with the rest
   npm run deploy:rules:staging
   ```
   The function runs as the default compute service account, which already has read access to
   the project's own bucket. No secrets, no keys.
3. Smoke test on staging: sign in as a test nanny, upload a short intro video, wait about a
   minute. My Profile should go from "We're making captions…" to an editable caption list, and
   the family-facing profile should show captions in the player plus "Read the transcript".

## Cost

Video Intelligence speech transcription is billed per minute of video, with a monthly free
tier. Intro videos are capped at about one minute, so this is roughly one billed minute per
upload. Check current pricing on the Google Cloud pricing page before launch.

## Status values (`nannies/{uid}.introVideoCaptions.status`)

| status      | meaning                                        | what the nanny sees                  |
|-------------|------------------------------------------------|--------------------------------------|
| `pending`   | upload landed, transcription running           | "We're making captions…"             |
| `ready`     | cues stored (`source: auto` or `edited`)       | editable caption list                |
| `no_speech` | API heard no words                             | "type what you say" transcript box   |
| `failed`    | API error (most often: API not enabled)        | "type what you say" transcript box   |

## Troubleshooting

- **Every upload ends in `failed`:** the API isn't enabled on that project (step 1), or the
  function's service account lost Storage read. Function logs show `intro-video captioning
  failed` with the error.
- **Old videos have no captions:** captions are generated on upload only. Re-uploading fixes a
  single profile; Backlog A11Y-2 covers a one-off backfill script.
