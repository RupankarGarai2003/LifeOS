"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __LIFEOS_FIREBASE_CONFIG__?: { apiKey: string; authDomain: string; projectId: string; storageBucket: string; messagingSenderId: string; appId: string; measurementId?: string; };
  }
}

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID ?? "",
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

const BODY_MARKUP = "\n<div class=\"auth-screen\" id=\"auth-screen\">\n  <div class=\"auth-card\">\n    <div class=\"auth-brand\"><span class=\"auth-brand-mark\">L</span><span>LIFEOS</span></div>\n    <h1 id=\"auth-title\">Welcome back</h1>\n    <p class=\"auth-sub\" id=\"auth-subtitle\">Sign in to securely access your personal command center on any device.</p>\n    <form id=\"auth-form\">\n      <label class=\"auth-field\" for=\"auth-email\">Email address</label><input class=\"auth-input\" id=\"auth-email\" type=\"email\" autocomplete=\"email\" required placeholder=\"you@example.com\">\n      <label class=\"auth-field\" for=\"auth-password\">Password</label><input class=\"auth-input\" id=\"auth-password\" type=\"password\" autocomplete=\"current-password\" minlength=\"6\" required placeholder=\"At least 6 characters\">\n      <button class=\"auth-btn\" id=\"auth-submit\" type=\"submit\">Sign in</button>\n    </form>\n    <button class=\"auth-btn google\" id=\"google-signin\" type=\"button\">Continue with Google</button>\n    <div style=\"display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap\"><button class=\"auth-link\" id=\"auth-toggle\" type=\"button\">Create an account</button><button class=\"auth-link\" id=\"auth-reset\" type=\"button\">Forgot password?</button></div>\n    <div class=\"auth-error\" id=\"auth-error\" role=\"alert\"></div>\n    <p class=\"auth-note\">Your LIFEOS data is linked to your account and can sync across browsers and devices when this app is hosted online.</p>\n  </div>\n</div>\n<div class=\"app-shell\">\n  <aside class=\"sidebar\" id=\"sidebar\">\n    <a class=\"brand\" href=\"#\" data-page=\"overview\"><span class=\"brand-mark\">L</span><span>LIFE<span class=\"brand-light\">OS</span><small>PERSONAL COMMAND CENTER</small></span></a>\n    <div class=\"workspace-label\">WORKSPACE</div>\n    <nav id=\"main-nav\">\n      <button class=\"nav-item active\" data-page=\"overview\"><span>◫</span> Overview</button>\n      <button class=\"nav-item\" data-page=\"tasks\"><span>✓</span> Tasks <b id=\"task-nav-count\">0</b></button>\n      <button class=\"nav-item\" data-page=\"calendar\"><span>▦</span> Calendar</button>\n      <button class=\"nav-item\" data-page=\"focus\"><span>◔</span> Focus timer</button>\n      <div class=\"nav-divider\"></div>\n      <div class=\"workspace-label\">LIFE AREAS</div>\n      <button class=\"nav-item\" data-page=\"finance\"><span>↗</span> Finance</button>\n      <button class=\"nav-item\" data-page=\"habits\"><span>✳</span> Habits</button>\n      <button class=\"nav-item\" data-page=\"goals\"><span>◎</span> Goals</button>\n      <button class=\"nav-item\" data-page=\"wellness\"><span>♡</span> Wellness</button>\n      <button class=\"nav-item\" data-page=\"journal\"><span>▤</span> Journal</button>\n      <div class=\"nav-divider\"></div>\n      <div class=\"workspace-label\">INSIGHTS</div>\n      <button class=\"nav-item\" data-page=\"assistant\"><span>✦</span> AI assistant</button>\n      <button class=\"nav-item\" data-page=\"reviews\"><span>▥</span> Reviews & reports</button>\n      <button class=\"nav-item\" data-page=\"settings\"><span>⚙</span> Settings</button>\n    </nav>\n    <div class=\"sidebar-bottom\">\n      <div class=\"account-chip\" id=\"account-chip\" hidden><span id=\"account-email\"></span><button id=\"auth-logout\" type=\"button\">Sign out</button></div>\n      <div class=\"sync-card\"><span class=\"sync-dot\"></span><div><strong>Local workspace</strong><small>Autosave is on</small></div><span class=\"sync-check\">✓</span></div>\n      <div class=\"profile\"><div class=\"avatar\">Y</div><div><strong>My Life</strong><small>Personal workspace</small></div><button class=\"icon-btn\" data-page=\"settings\" title=\"Settings\">···</button></div>\n    </div>\n  </aside>\n  <button class=\"mobile-nav-backdrop\" id=\"mobile-nav-backdrop\" type=\"button\" aria-label=\"Close navigation\"></button>\n  <main class=\"main\">\n    <header class=\"topbar\">\n      <button class=\"icon-btn mobile-menu\" id=\"menu-toggle\" aria-label=\"Open menu\">☰</button>\n      <div class=\"breadcrumb\">Workspace <span>/</span> <strong id=\"crumb\">Overview</strong></div>\n      <div class=\"top-actions\">\n        <label class=\"searchbox\"><span>⌕</span><input id=\"global-search\" placeholder=\"Search anything...\" autocomplete=\"off\"><kbd>⌘ K</kbd></label>\n        <button class=\"icon-btn notification-btn\" id=\"notifications-btn\" title=\"Notification inbox\" aria-label=\"Notification inbox\">♧<i id=\"notification-dot\"></i></button><button class=\"secondary-btn compact alerts-setup-btn\" id=\"header-enable-notifications\" title=\"Enable browser alerts\">Enable alerts</button>\n        <button class=\"icon-btn\" id=\"theme-toggle\" title=\"Toggle theme\">☼</button>\n        <button class=\"primary-btn compact\" id=\"quick-add\">＋ <span>Quick add</span></button>\n      </div>\n    </header>\n    <section class=\"content\" id=\"page-content\"></section>\n    <footer class=\"footer\"><span>Made for a more intentional life.</span><span id=\"save-status\">All changes saved</span></footer>\n  </main>\n</div>\n<div class=\"toast-region\" id=\"toasts\" aria-live=\"polite\"></div>\n<div class=\"modal-backdrop\" id=\"modal-backdrop\" hidden><section class=\"modal\" id=\"modal\" role=\"dialog\" aria-modal=\"true\"></section></div>\n\n";
