"use client";

import { useSyncExternalStore } from "react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

import { useWalletData } from "@/core/hooks/WalletDataContext";
import { formatAddress } from "@/core/utils/format";
import { getWalletNetwork } from "@/core/utils/env";

export function WalletStatus() {
  const { summary } = useWalletData();
  const network = getWalletNetwork();
  const isMounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  return (
    <div className="wallet-status">
      <div className="wallet-status__meta">
        <span className="pill pill--network">{network}</span>
        {summary?.address ? (
          <span className="wallet-status__address">
            {formatAddress(summary.address)}
          </span>
        ) : (
          <span className="wallet-status__address">No wallet connected</span>
        )}
      </div>

      {isMounted ? (
        <WalletMultiButton className="wallet-connect-button" />
      ) : (
        <button
          type="button"
          className="wallet-connect-button"
          disabled
          aria-hidden="true"
        >
          Wallet
        </button>
      )}
    </div>
  );
}
