# LIFEOS — Next.js

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Copy `.env.example` to `.env.local`.
4. Fill in the Firebase Web App config values from Firebase Console → Project settings → General → Your apps.
5. Start the app:

   ```bash
   npm run dev
   ```

6. Open http://localhost:3000.

## Keep environment values out of GitHub

`.env.local` is ignored by `.gitignore`. Commit `.env.example`, not `.env.local`.

**Important:** Firebase browser API keys are not secrets. `NEXT_PUBLIC_` values are included in the browser bundle, so a visitor can still inspect them. Moving the value to `.env.local` prevents accidentally committing it to GitHub, but does not make it private. Protect the key with Google Cloud API restrictions / website referrer restrictions, configure Firebase Authentication authorized domains, and secure Firestore with user-scoped Security Rules. Never put service-account credentials or private server keys in a `NEXT_PUBLIC_` variable.
