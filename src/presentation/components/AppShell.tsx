"use client";

import { useState, type PropsWithChildren } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";

import { primaryNavigation } from "@/configs/navigation";
import { AssistantPanel } from "@/presentation/components/AssistantPanel";
import { SidebarNav } from "@/presentation/components/SidebarNav";
import { WalletStatus } from "@/presentation/components/WalletStatus";

export function AppShell({ children }: PropsWithChildren) {
  const pathname = usePathname();
  const router = useRouter();
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const isAiPage = pathname === "/ai";
  const isDashboardPage = pathname === "/dashboard";
  const isFocusedSurface = isAiPage || isDashboardPage;

  return (
    <div
      className={clsx("app-shell", {
        "app-shell--focused": isFocusedSurface,
      })}
    >
      <aside className="sidebar">
        <SidebarNav />
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div>
            <img src="/static/VOillet.svg" height="30pt"></img>
            <h1 className="topbar__title">Solana wallet, guided by voice</h1>
          </div>

          <div className="topbar__actions">
            {isAiPage ? null : (
              <button
                type="button"
                className="button-secondary button-secondary--mobile"
                onClick={() => router.push("/ai")}
              >
                Open AI
              </button>
            )}
            <WalletStatus />
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {isFocusedSurface ? null : (
        <aside
          className={clsx("assistant-column", {
            "assistant-column--open": isAssistantOpen,
          })}
        >
          <AssistantPanel
            onRequestNavigate={() => setIsAssistantOpen(false)}
            variant="sidebar"
          />
        </aside>
      )}

      <nav className="mobile-nav">
        {primaryNavigation.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={clsx("mobile-nav__item", {
              "mobile-nav__item--active": pathname === item.href,
            })}
          >
            {item.shortLabel}
          </Link>
        ))}
      </nav>
    </div>
  );
}
