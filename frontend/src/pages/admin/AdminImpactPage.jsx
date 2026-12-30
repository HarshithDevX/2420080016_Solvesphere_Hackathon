import React, { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download, Loader2 } from "lucide-react";
import { MATERIAL_META } from "../../constants/localities.js";
import { downloadCsvReport, fetchImpactAnalytics } from "../../services/api.js";

function AdminImpactPage({ lastSyncTick, onNotify }) {
  const [impact, setImpact] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadImpact = useCallback(async () => {
    try {
      const data = await fetchImpactAnalytics();
      setImpact(data);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load impact data.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadImpact();
  }, [loadImpact, lastSyncTick]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsvReport();
      if (onNotify) {
        onNotify("exchange_completed", "Exported ecoconnect_impact_report.csv");
      }
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "CSV export failed.");
    } finally {
      setExporting(false);
    }
  };

  const materialSeries = impact?.by_material || [];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            Environmental reports
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Material diversion comparison, exportable ESG report, and demo factor disclosure.
          </p>
        </div>

        <button
          type="button"
          disabled={exporting}
          onClick={handleExport}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium"
        >
          {exporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          Export CSV report
        </button>
      </div>

      <section className="bg-white border border-[#E4E4E7] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#E4E4E7] grid grid-cols-2 lg:grid-cols-4 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Total diverted</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !impact ? "—" : `${impact?.total_kg_diverted ?? 0} kg`}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Est. CO2e avoided</div>
          <div className="text-[26px] font-semibold text-[#15803D] tabular-nums mt-1">
            {loading && !impact ? "—" : `${impact?.total_co2e_avoided_kg ?? 0} kg`}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Completed exchanges</div>
          <div className="text-[26px] font-semibold text-[#18181B] tabular-nums mt-1">
            {loading && !impact ? "—" : impact?.completed_exchanges ?? 0}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="text-xs text-[#71717A]">Active urgent (&le;6h)</div>
          <div className="text-[26px] font-semibold text-[#B91C1C] tabular-nums mt-1">
            {loading && !impact ? "—" : impact?.urgent_listings_count ?? 0}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <h2 className="text-base font-semibold text-[#18181B]">
            Weight diverted vs. estimated CO2e avoided
          </h2>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={materialSeries}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#F4F4F5" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: "#52525B" }}
                  axisLine={{ stroke: "#E4E4E7" }}
                />
                <YAxis
                  tick={{ fontSize: 12, fill: "#52525B" }}
                  axisLine={{ stroke: "#E4E4E7" }}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="kg_diverted"
                  name="Diverted kg"
                  fill="#15803D"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="co2e_avoided_kg"
                  name="Est. CO2e kg"
                  fill="#0F766E"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <h2 className="text-base font-semibold text-[#18181B]">
            Share by material category
          </h2>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={materialSeries}
                  dataKey="kg_diverted"
                  nameKey="label"
                  innerRadius={62}
                  outerRadius={95}
                  paddingAngle={2}
                >
                  {materialSeries.map((entry, idx) => {
                    const colors = ["#15803D", "#B45309", "#0F766E"];
                    return (
                      <Cell
                        key={entry.material}
                        fill={colors[idx % colors.length]}
                      />
                    );
                  })}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <section className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        <h2 className="text-base font-semibold text-[#18181B]">
          Demo data &amp; emission factor disclosure
        </h2>
        <p className="text-xs text-[#52525B] leading-relaxed">
          {impact?.disclaimer} {impact?.assumptions?.methodology_note}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
          {Object.entries(impact?.assumptions?.factors || {}).map(
            ([mat, factor]) => (
              <div
                key={mat}
                className="p-3 rounded-lg bg-[#F8F8F6] border border-[#E4E4E7] flex items-center justify-between"
              >
                <span className="font-medium text-[#18181B]">
                  {MATERIAL_META[mat]?.label || mat}
                </span>
                <span className="font-semibold text-[#15803D] tabular-nums">
                  {factor} kg CO2e/kg
                </span>
              </div>
            )
          )}
        </div>
      </section>
    </div>
  );
}

export default AdminImpactPage;
