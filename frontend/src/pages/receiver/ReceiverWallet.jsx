import React, { useCallback, useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { formatInr, formatRelativeTime } from "../../constants/localities.js";
import { fetchMyWallet, fetchRequests } from "../../services/api.js";

function ReceiverWallet({ lastSyncTick, onNotify, onOpenReceipt }) {
  const [wallet, setWallet] = useState(null);
  const [completedOrders, setCompletedOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [wData, reqData] = await Promise.all([
        fetchMyWallet(),
        fetchRequests("completed").catch(() => []),
      ]);
      setWallet(wData);
      setCompletedOrders(Array.isArray(reqData) ? reqData : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load wallet.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData, lastSyncTick]);

  const orderById = new Map();
  completedOrders.forEach((req) => orderById.set(req.id, req));

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
          Wallet &amp; receipts
        </h1>
        <p className="text-sm text-[#52525B] mt-0.5">
          View EcoWallet funds held in escrow, refunds, and printable diversion receipts.
        </p>
      </div>

      {/* Hairline Financial Summary Strip */}
      <section className="bg-white border border-[#E4E4E7] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7] grid grid-cols-1 sm:grid-cols-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">EcoWallet balance</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !wallet ? "—" : formatInr(wallet?.wallet_balance_inr, 2)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Total escrowed / paid</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !wallet ? "—" : formatInr(wallet?.total_spent_inr, 2)}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Held in escrow</div>
          <div className="text-[26px] font-semibold text-[#B45309] tabular-nums mt-1">
            {loading && !wallet ? "—" : formatInr(wallet?.pending_escrow_inr, 2)}
          </div>
        </div>
      </section>

      {/* Transactions Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="px-5 py-4 border-b border-[#E4E4E7]">
          <h2 className="text-base font-semibold text-[#18181B]">
            Transactions ({wallet?.transactions?.length || 0})
          </h2>
        </div>

        {!wallet?.transactions?.length ? (
          <div className="p-6 text-sm text-[#52525B]">
            No paid escrow transactions recorded yet; completed free pickups still generate receipts under My Pickups.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Parties</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">When</th>
                  <th className="py-3 px-4 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] text-xs">
                {wallet.transactions.map((tx) => {
                  const reqMatch = tx.request_id
                    ? orderById.get(tx.request_id)
                    : null;
                  return (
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
                      <td className="py-3 px-4 text-[#71717A] tabular-nums">
                        {formatRelativeTime(tx.created_at)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {reqMatch ? (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(reqMatch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-zinc-300 bg-white hover:bg-zinc-50 text-[#18181B] font-medium"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        ) : (
                          <span className="text-[#71717A]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default ReceiverWallet;
