"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __LIFEOS_FIREBASE_CONFIG__?: { apiKey: string; authDomain: string; projectId: string; storageBucket: string; messagingSenderId: string; appId: string; measurementId?: string; };
  }
}

const firebaseConfig = {
  // Public Firebase web-app config has safe project defaults matching .env.example.
// Environment variables override these values for custom deployments.
apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "AIzaSyDzvEpXEMJDg8Vg9e4qig4rrnN3bq50Rsk",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "lifeos-99cf4.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "lifeos-99cf4",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "lifeos-99cf4.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "1084088736947",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "1:1084088736947:web:4568cedf30882bb87ce4c6",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? "G-C1066S233F",
};

export default function Home() {
  useEffect(() => {
    window.__LIFEOS_FIREBASE_CONFIG__ = firebaseConfig;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/lifeos-app.js";
    script.async = true;
    script.onerror = () => console.error("Could not load LIFEOS app script.");
    document.body.appendChild(script);
    return () => script.remove();
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: BODY_MARKUP }} />;
}

const BODY_MARKUP = `
<div class="landing-screen" id="landing-screen">
  <header class="landing-nav">
    <div class="auth-brand landing-brand"><span class="auth-brand-mark">L</span><span>LIFEOS</span></div>
    <div class="landing-nav-actions"><button class="landing-btn ghost" id="landing-signup" type="button">Sign up</button><button class="landing-btn" id="landing-login" type="button">Login</button></div>
  </header>
  <main class="landing-hero">
    <div class="auth-kicker">PERSONAL COMMAND CENTER</div>
    <h1>Plan your days. Track your money.</h1>
    <p>LIFEOS is a simple personal workspace for your daily tasks, recurring routines and income and expenses, all in one private place that syncs across your devices.</p>
    <div class="landing-cta"><button class="landing-btn big" id="landing-login-2" type="button">Login to your workspace</button></div>
    <ul class="landing-features">
      <li><strong>✓ Todo</strong><span>Daily tasks, due dates and recurring routines.</span></li>
      <li><strong>₹ Finance</strong><span>Log income and expenses and see where money goes.</span></li>
      <li><strong>◫ Dashboard</strong><span>One overview of your day and your month.</span></li>
    </ul>
  </main>
  <footer class="landing-footer">A personal project by its developer. Your data is private to your account. Sign-in is handled by Google Firebase Authentication. This site never asks for payment or card details.</footer>
</div>
<div class="auth-screen" id="auth-screen" hidden>
  <div class="auth-card auth-card-wide">
    <button class="auth-link auth-back" id="auth-back" type="button">← Back to home</button>
    <div class="auth-brand"><span class="auth-brand-mark">L</span><span>LIFEOS</span></div>
    <section id="signin-panel" class="auth-panel">
      <div class="auth-kicker">YOUR PERSONAL WORKSPACE</div><h1>Welcome back</h1>
      <p class="auth-sub">Sign in to continue managing your tasks, finances and daily plans.</p>
      <form id="auth-form">
        <label class="auth-field" for="auth-email">Email address</label><input class="auth-input" id="auth-email" type="email" autocomplete="email" required placeholder="you@example.com">
        <label class="auth-field" for="auth-password">Password</label><input class="auth-input" id="auth-password" type="password" autocomplete="current-password" minlength="6" required placeholder="Enter your password">
        <div class="auth-inline"><span></span><button class="auth-link" id="auth-reset" type="button">Forgot password?</button></div>
        <button class="auth-btn" id="auth-submit" type="submit">Sign in</button>
      </form>
      <div class="auth-divider"><span>OR</span></div><button class="auth-btn google" id="google-signin" type="button">Continue with Google</button>
      <p class="auth-switch">New to LIFEOS? <button class="auth-link" id="auth-to-signup" type="button">Create an account</button></p>
    </section>
    <section id="signup-panel" class="auth-panel" hidden>
      <div class="auth-kicker">GET STARTED WITH LIFEOS</div><h1>Create your account</h1>
      <p class="auth-sub">One secure account for your tasks, recurring routines and finances.</p>
      <form id="signup-form">
        <label class="auth-field" for="signup-email">Email address</label><input class="auth-input" id="signup-email" type="email" autocomplete="email" required placeholder="you@example.com">
        <label class="auth-field" for="signup-password">Password</label><input class="auth-input" id="signup-password" type="password" autocomplete="new-password" minlength="6" required placeholder="At least 6 characters">
        <label class="auth-field" for="signup-confirm">Confirm password</label><input class="auth-input" id="signup-confirm" type="password" autocomplete="new-password" minlength="6" required placeholder="Re-enter your password">
        <button class="auth-btn" id="signup-submit" type="submit">Create account</button>
      </form>
      <p class="auth-switch">Already have an account? <button class="auth-link" id="auth-to-signin" type="button">Sign in</button></p>
    </section>
    <div class="auth-error" id="auth-error" role="alert"></div>
    <p class="auth-note">Your data is private to your account and syncs across your signed-in devices.</p>
  </div>
</div>
<div class="app-shell">
  <aside class="sidebar" id="sidebar">
    <a class="brand" href="#"><span class="brand-mark">L</span><span>LIFE<span class="brand-light">OS</span><small>PERSONAL COMMAND CENTER</small></span></a>
    <nav id="main-nav">
      <button class="nav-item active" data-page="dashboard"><span>◫</span> Dashboard</button>
      <button class="nav-item" data-page="todo"><span>✓</span> Todo <b id="task-nav-count">0</b></button>
      <button class="nav-item" data-page="finance"><span>₹</span> Finance</button>
    </nav>
    <div class="sidebar-bottom">
      <button class="secondary-btn compact block" id="export-btn" type="button">⬇ Export backup</button>
      <div class="account-chip" id="account-chip" hidden><span id="account-email"></span><button id="auth-logout" type="button">Sign out</button></div>
      <div class="sync-card"><span class="sync-dot"></span><div><strong>Local workspace</strong><small>Autosave is on</small></div></div>
    </div>
  </aside>
  <button class="mobile-nav-backdrop" id="mobile-nav-backdrop" type="button" aria-label="Close navigation"></button>
  <main class="main">
    <header class="topbar">
      <button class="icon-btn mobile-menu" id="menu-toggle" aria-label="Open menu">☰</button>
      <div class="breadcrumb">Workspace <span>/</span> <strong id="crumb">Dashboard</strong></div>
      <div class="top-add-actions"><button class="secondary-btn compact" type="button" data-act="add-tx">＋ Transaction</button><button class="primary-btn compact" type="button" data-act="add-task">＋ Task</button></div>
      <form class="smart-bar" id="smart-form" autocomplete="off">
        <span class="smart-ai" title="AI sorts this into Todo or Finance">✦ AI</span>
        <input id="smart-input" placeholder="Type anything — “spent 250 on lunch” or “call dentist tomorrow”" aria-label="Smart add">
        <kbd>/</kbd><button class="primary-btn compact" type="submit">Add</button>
      </form>
      <button class="icon-btn" id="theme-toggle" title="Toggle theme" aria-label="Toggle theme">☾</button>
    </header>
    <section class="content" id="page-content"></section>
    <footer class="footer"><span>Made for a more intentional life.</span><span id="save-status">All changes saved</span></footer>
  </main>
</div>
<div class="toast-region" id="toasts" aria-live="polite"></div>
<div class="modal-backdrop" id="modal-backdrop" hidden><section class="modal" id="modal" role="dialog" aria-modal="true"></section></div>
`;
