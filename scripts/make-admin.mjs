// Promote an EXISTING Firebase Auth account to admin, in a REAL project.
//
// There is deliberately no in-app path to become admin (firestore.rules blocks it), so an
// admin must be provisioned with the Admin SDK, which bypasses rules. This script does exactly
// that — and nothing else. It does NOT create Auth users, seed demo data, or touch billing.
//
// TARGET PROJECT: defaults to `littlelamb-sb-staging`, which is the LIVE backend behind
// https://littlelambnannies.com (staging-as-prod decision, 2026-11-17). The original
// `littlelamb-sb` project is unused but still allowed via `--project littlelamb-sb`.
//
// USAGE (David):
//   1. Create the admin's login in the Firebase console: project littlelamb-sb-staging ->
//      Authentication -> Users -> Add user. (Prefer this over app signup — signing up in the
//      app also creates a family profile for that account.)
//   2. Firebase console -> Project settings -> Service accounts -> Generate new private key.
//      Save it OUTSIDE the repo, then:
//        GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/key.json \
//          node scripts/make-admin.mjs admin@example.com "Lucy"
//      Delete the key file afterwards.
//   3. Log in at https://littlelambnannies.com/login — admin lands on /admin.
//
// SAFETY: refuses to run against the emulator or any project not in ALLOWED_PROJECTS, prints the
// target project + email, and requires the email to already exist as an Auth user. Never writes
// to billing; never deletes anything. Idempotent — re-running just re-sets the same fields.

import { initializeApp, applicationDefault, cert } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'
import { readFileSync } from 'node:fs'

const ALLOWED_PROJECTS = ['littlelamb-sb-staging', 'littlelamb-sb']
const DEFAULT_PROJECT = 'littlelamb-sb-staging' // the live backend for littlelambnannies.com

const args = process.argv.slice(2)
let PROJECT_ID = DEFAULT_PROJECT
const positional = []
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--project') PROJECT_ID = args[++i]
  else if (a.startsWith('--project=')) PROJECT_ID = a.slice('--project='.length)
  else positional.push(a)
}
const [emailArg, nameArg] = positional

if (!emailArg) {
  console.error('Usage: node scripts/make-admin.mjs <email> [fullName] [--project <id>]')
  process.exit(1)
}
if (!ALLOWED_PROJECTS.includes(PROJECT_ID)) {
  console.error(`Refusing to run: project "${PROJECT_ID}" is not one of ${ALLOWED_PROJECTS.join(', ')}.`)
  process.exit(1)
}
if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('Refusing to run: emulator env vars are set. This script targets REAL prod.')
  process.exit(1)
}

// Support either GOOGLE_APPLICATION_CREDENTIALS (ADC) or an explicit key file path.
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
const credential = keyPath
  ? cert(JSON.parse(readFileSync(keyPath, 'utf8')))
  : applicationDefault()

initializeApp({ credential, projectId: PROJECT_ID })
const auth = getAuth()
const db = getFirestore()

function referralCode(uid) {
  return uid.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()
}

const email = emailArg.trim().toLowerCase()

console.log(`\nTarget project: ${PROJECT_ID}`)
console.log(`Promoting to admin: ${email}\n`)

// The user must already exist as an Auth account — we promote, never create.
let user
try {
  user = await auth.getUserByEmail(email)
} catch {
  console.error(
    `No Auth user found for ${email}. Create the login first (sign up in the app or ` +
      `Firebase console -> Authentication -> Add user), then re-run this.`,
  )
  process.exit(1)
}

const now = FieldValue.serverTimestamp()
const doc = {
  uid: user.uid,
  role: 'admin',
  email,
  fullName: nameArg || user.displayName || 'Admin',
  phone: '',
  approved: true,
  status: 'approved',
  wizardComplete: true,
  referredBy: null,
  referralSource: null,
  referralCode: referralCode(user.uid),
  updatedAt: now,
}

// merge:true so we don't clobber createdAt if the doc already exists; set it only if absent.
const ref = db.collection('users').doc(user.uid)
const existing = await ref.get()
if (!existing.exists) doc.createdAt = now
await ref.set(doc, { merge: true })

// Non-destructive heads-up: an account that also has a member profile will show up in the
// admin People lists as a family/sitter. We only warn — never delete member data.
for (const col of ['families', 'nannies']) {
  const member = await db.collection(col).doc(user.uid).get()
  if (member.exists) {
    console.warn(
      `⚠ ${email} also has a ${col}/${user.uid} profile (it was probably created via app signup). ` +
        `Left untouched — remove it in the console if this account should be admin-only.`,
    )
  }
}

console.log(`✔ ${email} (uid ${user.uid}) is now an admin. Log in at https://littlelambnannies.com/login → /admin. (project ${PROJECT_ID})`)
process.exit(0)
