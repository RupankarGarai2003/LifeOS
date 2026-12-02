"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __LIFEOS_FIREBASE_CONFIG__?: {
      apiKey: string;
      authDomain: string;
      projectId: string;
      storageBucket: string;
      messagingSenderId: string;
      appId: string;
      measurementId?: string;
    };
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
    return () => {
      script.remove();
    };
  }, []);

  return <div dangerouslySetInnerHTML={{ __html: BODY_MARKUP }} />;
}

const BODY_MARKUP = ${json.dumps(body_html, ensure_ascii=False)};
