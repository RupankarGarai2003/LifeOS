# LIFEOS — Next.js (GitHub + Vercel ready)

## 1. Run locally

1. Install Node.js 20.9 or newer.
2. Copy `.env.example` to `.env.local` and fill in the Firebase Web App values from Firebase Console → Project settings → General → Your apps.
3. Install dependencies and start the app:

   ```bash
   npm install
   npm run dev
   ```

4. Open http://localhost:3000.

## 2. Push to GitHub

Upload the contents of this folder to your GitHub repository. Keep `.env.local` out of GitHub; it is excluded by `.gitignore`. Commit `.env.example` only.

## 3. Deploy with Vercel

1. Sign in at https://vercel.com and choose **Add New → Project**.
2. Import your LIFEOS GitHub repository. Vercel should detect Next.js automatically.
3. Before deploying, open **Environment Variables** and add the following names with the corresponding values from Firebase Console → Project settings → General → Your apps:

   - `NEXT_PUBLIC_FIREBASE_API_KEY`
   - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
   - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
   - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
   - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
   - `NEXT_PUBLIC_FIREBASE_APP_ID`
   - `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` (optional)

4. Apply the variables to **Production**, **Preview**, and **Development** as needed, then deploy. If you add or change variables after deployment, redeploy so the build receives them.

## 4. Firebase domain setup

In Firebase Console → Authentication → Settings → Authorized domains, add your deployed Vercel domain (for example, `your-project.vercel.app`). Also add any custom domain you use.

If Google sign-in is enabled, check the Google provider under Firebase Authentication → Sign-in method.

## Security note

Firebase Web API keys used by browser apps are public identifiers. `NEXT_PUBLIC_` values are bundled into browser JavaScript and are not secret, even when stored in Vercel Environment Variables. Keep `.env.local` out of GitHub to avoid accidental commits, restrict the API key appropriately in Google Cloud, and protect user data with correct Firestore Security Rules. Never put service-account credentials or private server keys in a `NEXT_PUBLIC_` variable.
