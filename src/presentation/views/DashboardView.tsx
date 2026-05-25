"use client";

import Link from "next/link";

import { ActivityList } from "@/presentation/components/ActivityList";
import { VoiceAssistantCard } from "@/presentation/components/VoiceAssistantCard";
import { useWalletData } from "@/core/hooks/WalletDataContext";
import { formatAddress } from "@/core/utils/format";

export function DashboardView() {
  const { error, isConnected, isLoading, refreshSummary, summary } = useWalletData();

  if (!isConnected) {
    return (
      <section className="hero-panel">
        <p className="eyebrow">Connect to begin</p>
        <h2 className="hero-panel__title">Voillet is ready for a Solana wallet.</h2>
        <p className="hero-panel__copy">
          Connect Phantom or Solflare to load balances, recent activity, and the
          voice assistant’s read-only wallet guidance.
        </p>
      </section>
    );
  }

  const highlightedAssets = summary?.assets.slice(0, 3) ?? [];
  const activityPreview = summary?.activityPreview.slice(0, 3) ?? [];

  return (
    <div className="dashboard-layout">
      <section className="hero-panel dashboard-hero">
        <div className="hero-panel__header dashboard-hero__header">
          <div>
            <p className="eyebrow">Wallet overview</p>
            <h2 className="hero-panel__title">
              {summary?.solBalance.formattedAmount ?? "--"} SOL
            </h2>
            <p className="dashboard-hero__address">
              {summary ? formatAddress(summary.address) : "No wallet connected"}
            </p>
          </div>

          <button type="button" className="button-secondary" onClick={() => void refreshSummary()}>
            {isLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div className="dashboard-hero__metrics">
          <article className="dashboard-metric">
            <span className="dashboard-metric__label">Portfolio</span>
            <strong className="dashboard-metric__value">
              {summary?.metrics.portfolioUsdValue !== null &&
              summary?.metrics.portfolioUsdValue !== undefined
                ? new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: "USD",
                    maximumFractionDigits:
                      summary.metrics.portfolioUsdValue >= 1000 ? 0 : 2,
                  }).format(summary.metrics.portfolioUsdValue)
                : "Awaiting price"}
            </strong>
          </article>

          <article className="dashboard-metric">
            <span className="dashboard-metric__label">Network</span>
            <strong className="dashboard-metric__value">{summary?.network ?? "--"}</strong>
          </article>

          <article className="dashboard-metric">
            <span className="dashboard-metric__label">Stablecoins</span>
            <strong className="dashboard-metric__value">
              {summary?.metrics.stablecoinUsdValue !== null &&
              summary?.metrics.stablecoinUsdValue !== undefined
                ? new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: "USD",
                    maximumFractionDigits:
                      summary.metrics.stablecoinUsdValue >= 1000 ? 0 : 2,
                  }).format(summary.metrics.stablecoinUsdValue)
                : "Awaiting price"}
            </strong>
          </article>
        </div>

        <div className="dashboard-hero__asset-strip">
          {highlightedAssets.length ? (
            highlightedAssets.map((asset) => (
              <article key={asset.mint} className="dashboard-asset-pill">
                <div>
                  <p className="dashboard-asset-pill__symbol">{asset.symbol}</p>
                  <p className="dashboard-asset-pill__name">{asset.name}</p>
                </div>
                <div className="dashboard-asset-pill__values">
                  <strong>{asset.formattedAmount}</strong>
                  <span>
                    {asset.usdValue !== null && asset.usdValue !== undefined
                      ? new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                          maximumFractionDigits: asset.usdValue >= 1000 ? 0 : 2,
                        }).format(asset.usdValue)
                      : "unpriced"}
                  </span>
                </div>
              </article>
            ))
          ) : (
            <p className="support-copy">
              SPL tokens will appear here as soon as the connected wallet has detected balances.
            </p>
          )}
        </div>

        <div className="dashboard-hero__actions">
          <Link href="/receive" className="button-primary">
            Receive funds
          </Link>
          <Link href="/ai" className="button-secondary--link">
            Open full AI workspace
          </Link>
        </div>

        {error ? <p className="inline-error">{error}</p> : null}
      </section>

      <VoiceAssistantCard />

      <section className="panel-card dashboard-activity-card">
        <div className="panel-card__header">
          <div>
            <p className="eyebrow">Activity preview</p>
            <h2 className="panel-title">Recent wallet moves</h2>
          </div>

          <Link href="/activity" className="text-link">
            View all
          </Link>
        </div>

        <ActivityList items={activityPreview} />
      </section>
    </div>
  );
}
