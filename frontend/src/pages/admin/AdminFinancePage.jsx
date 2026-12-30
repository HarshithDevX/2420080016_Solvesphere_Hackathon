import React, { useCallback, useEffect, useState } from "react";
import { formatInr, formatRelativeTime } from "../../constants/localities.js";
import { fetchFinanceAnalytics } from "../../services/api.js";

function AdminFinancePage({ lastSyncTick, onNotify }) {
  const [finance, setFinance] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadFinance = useCallback(async () => {
    try {
      const data = await fetchFinanceAnalytics();
      setFinance(data);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load financial ledger.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance, lastSyncTick]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
          Financial ledger
        </h1>
        <p className="text-sm text-[#52525B] mt-0.5">
          Simulated UPI/EcoWallet escrow holds, payouts upon OTP verification, refunds, and fees.
        </p>
      </div>

      <section className="bg-white border border-[#E4E4E7] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7] grid grid-cols-2 lg:grid-cols-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Total GMV</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !finance ? "—" : formatInr(finance?.total_gmv_inr, 2)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Escrow held</div>
          <div className="text-[26px] font-semibold text-[#1D4ED8] tabular-nums mt-1">
            {loading && !finance ? "—" : formatInr(finance?.escrow_held_inr, 2)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Released payouts</div>
          <div className="text-[26px] font-semibold text-[#15803D] tabular-nums mt-1">
            {loading && !finance ? "—" : formatInr(finance?.total_released_inr, 2)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Platform fees (5%)</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !finance ? "—" : formatInr(finance?.platform_revenue_inr, 2)}
          </div>
        </div>
      </section>

      <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="px-5 py-4 border-b border-[#E4E4E7]">
          <h2 className="text-base font-semibold text-[#18181B]">
            Escrow &amp; payout ledger ({finance?.transactions?.length || 0})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Parties</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7] text-xs">
              {!finance?.transactions?.length ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#71717A]">
                    No financial ledger entries recorded yet.
                  </td>
                </tr>
              ) : (
                finance.transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#F8F8F6]">
                    <td className="py-3 px-4 font-mono font-medium text-[#18181B] tabular-nums">
                      {tx.tx_code}
                    </td>
                    <td className="py-3 px-4 uppercase font-medium text-[#15803D]">
                      {tx.tx_type.replace(/_/g, " ")}
                    </td>
                    <td className="py-3 px-4 text-[#18181B]">
                      {tx.from_party} &rarr; {tx.to_party}
                    </td>
                    <td className="py-3 px-4 text-[#52525B]">{tx.payment_method}</td>
                    <td className="py-3 px-4 font-semibold text-[#18181B] tabular-nums">
                      {formatInr(tx.amount_inr, 2)}
                    </td>
                    <td className="py-3 px-4 text-[#52525B] max-w-xs truncate">
                      {tx.notes}
                    </td>
                    <td className="py-3 px-4 text-right text-[#71717A] tabular-nums">
                      {formatRelativeTime(tx.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default AdminFinancePage;
