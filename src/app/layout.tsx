import type { Metadata } from "next";

import "@/app/globals.css";
import "@/app/wallet-adapter.css";

import { ClientProviders } from "@/app/ClientProviders";
import { AppShell } from "@/presentation/components/AppShell";

export const metadata: Metadata = {
  title: "Voillet",
  description: "Voice-native Solana wallet demo for the hackathon build.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ClientProviders>
          <AppShell>{children}</AppShell>
        </ClientProviders>
      </body>
    </html>
  );
}
