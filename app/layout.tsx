import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LIFEOS — Personal Command Center",
  description:
    "A private daily command center: dashboard, todo and finance.",
  manifest: "/manifest.webmanifest",
  verification: { google: "3VsQjMxsf8hPcpEoburTdQRb3InLKUralgND-khwDlg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="auth-locked">{children}</body>
    </html>
  );
}
