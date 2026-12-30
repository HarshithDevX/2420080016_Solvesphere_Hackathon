import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  MicOff,
} from "lucide-react";
import {
  cleanPersonName,
  formatInr,
  HYDERABAD_LOCALITIES,
  MATERIAL_META,
} from "../../constants/localities.js";
import {
  createListing,
  fetchQuickTemplates,
} from "../../services/api.js";

const COPY = {
  en: {
    hello: "Post surplus",
    subtitle: "Publish reusable food scraps, sawdust, or packaging in seconds.",
    repeatTitle: "Repeat previous listing",
    repeatBtn: "Post again",
    voicePlaceholder: "Voice or type e.g. '25 kg food scraps Kukatpally urgent'",
    speak: "Voice input",
    stop: "Stop",
    step1: "1. Select material",
    step2: "2. Enter quantity (kg)",
    step3: "3. Pickup window & locality",
    step4: "4. Free or paid",
    freeOpt: "Donate free (₹0)",
    paidOpt: "Sell (₹/kg)",
    advanced: "Optional title & handling notes",
    estLabel: "Est. carbon saved",
    submit: "Post surplus",
  },
  te: {
    hello: "మిగులు పోస్ట్ చేయండి",
    subtitle: "ఆహార వ్యర్థాలు, రంపపు పొట్టు లేదా అట్టపెట్టెలను సెకన్లలో పోస్ట్ చేయండి.",
    repeatTitle: "మునుపటి లిస్టింగ్‌ను మళ్లీ పోస్ట్ చేయండి",
    repeatBtn: "మళ్లీ పోస్ట్",
    voicePlaceholder: "వాయిస్ లేదా టైప్: '25 kg food scraps Kukatpally urgent'",
    speak: "వాయిస్",
    stop: "ఆపు",
    step1: "1. వస్తువు ఎంచుకోండి",
    step2: "2. బరువు నమోదు చేయండి (కిలోలు)",
    step3: "3. పికప్ సమయం & ప్రాంతం",
    step4: "4. ఉచితం లేదా ధర",
    freeOpt: "ఉచిత దానం (₹0)",
    paidOpt: "విక్రయం (₹/కిలో)",
    advanced: "ఐచ్ఛిక శీర్షిక & వివరాలు",
    estLabel: "అంచనా కార్బన్ పొదుపు",
    submit: "మిగులు పోస్ట్ చేయండి",
  },
};

const WEIGHT_CHIPS = [5, 15, 25, 50, 100];
const EXPIRY_PILLS = [
  { hours: 2, label: "2h" },
  { hours: 6, label: "6h" },
  { hours: 12, label: "12h" },
  { hours: 24, label: "24h" },
  { hours: 168, label: "7d" },
];
const SAMPLE_VOICE_PHRASES = [
  "25 kg food scraps Kukatpally urgent",
  "35 kg sawdust Madhapur",
  "20 kg cardboard Miyapur",
];

function SupplierPostPage({
  currentUser,
  prefs,
  onUpdatePref,
  activeCount,
  pendingCount,
  lastSyncTick,
  onNotify,
  onPosted,
  onNavigateSection,
}) {
  const lang = prefs.language === "te" ? "te" : "en";
  const t = COPY[lang];

  const [templates, setTemplates] = useState([]);
  const [loadingTpl, setLoadingTpl] = useState(true);
  const [postingTplId, setPostingTplId] = useState(null);

  const [materialType, setMaterialType] = useState("food_scraps");
  const [quantityKg, setQuantityKg] = useState("25");
  const [expiryHours, setExpiryHours] = useState(12);
  const [locality, setLocality] = useState(
    prefs.defaultLocality || currentUser?.locality || "Madhapur"
  );
  const [pricingMode, setPricingMode] = useState("free");
  const [pricePerKg, setPricePerKg] = useState("5");

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [title, setTitle] = useState("");
  const [conditionNotes, setConditionNotes] = useState("");

  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (
      prefs.defaultLocality &&
      HYDERABAD_LOCALITIES.some((l) => l.name === prefs.defaultLocality)
    ) {
      setLocality(prefs.defaultLocality);
    }
  }, [prefs.defaultLocality]);

  const loadTemplates = useCallback(async () => {
    try {
      const data = await fetchQuickTemplates();
      setTemplates(Array.isArray(data?.templates) ? data.templates : []);
    } catch {
      // ignore template load failure cleanly
    } finally {
      setLoadingTpl(false);
    }
  }, []);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates, lastSyncTick]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const estCo2e = useMemo(() => {
    const qty = Number(quantityKg);
    const factor = MATERIAL_META[materialType]?.factor || 1.0;
    if (!Number.isFinite(qty) || qty <= 0) return "0.0";
    return (qty * factor).toFixed(1);
  }, [materialType, quantityKg]);

  const applyVoiceText = (raw) => {
    const text = String(raw || "").trim();
    setVoiceTranscript(text);
    if (!text) return;
    const lower = text.toLowerCase();
    if (/(food|scrap|peel|coffee|veg|bread|ఆహార)/.test(lower)) {
      setMaterialType("food_scraps");
    } else if (/(sawdust|wood|timber|shaving|రంప)/.test(lower)) {
      setMaterialType("sawdust");
    } else if (/(box|cardboard|carton|packaging|wrap|అట్ట)/.test(lower)) {
      setMaterialType("packaging");
    }
    const kgMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilos)/);
    if (kgMatch) {
      setQuantityKg(String(Math.max(1, Math.min(500, Math.round(Number(kgMatch[1]))))));
    }
    const matchedLoc = HYDERABAD_LOCALITIES.find((l) =>
      lower.includes(l.name.toLowerCase())
    );
    if (matchedLoc) setLocality(matchedLoc.name);
    if (/(urgent|today|tonight|soon|now)/.test(lower)) setExpiryHours(6);
  };

  const handleToggleVoice = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (onNotify) {
        onNotify(
          "info",
          "Browser speech API unavailable — tap a sample phrase below."
        );
      }
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript || "")
        .join(" ");
      setVoiceTranscript(transcript);
      if (event.results[0]?.isFinal) {
        applyVoiceText(transcript);
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const handleRepeat = async (tpl) => {
    setPostingTplId(tpl.id);
    setSuccessMsg("");
    setFormError("");
    const locObj =
      HYDERABAD_LOCALITIES.find((l) => l.name === locality) ||
      HYDERABAD_LOCALITIES[0];
    try {
      const created = await createListing({
        title: tpl.title,
        material_type: tpl.material_type,
        quantity_kg: tpl.quantity_kg,
        pricing_mode: tpl.pricing_mode,
        price_per_kg_inr: tpl.price_per_kg_inr,
        supplier_name: currentUser.name,
        locality: locObj.name,
        latitude: locObj.lat,
        longitude: locObj.lng,
        expiry_hours: tpl.expiry_hours,
        condition_notes: tpl.condition_notes,
      });
      setSuccessMsg(
        `Posted "${created.title}" (${created.quantity_kg} kg in ${created.locality}).`
      );
      if (onPosted) onPosted();
    } catch (err) {
      setFormError(err.message || "Could not post previous listing.");
    } finally {
      setPostingTplId(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSuccessMsg("");

    const qty = Number(quantityKg);
    const rate = pricingMode === "paid" ? Number(pricePerKg) : 0;
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError("Enter a weight greater than 0 kg.");
      return;
    }
    if (pricingMode === "paid" && (!Number.isFinite(rate) || rate <= 0)) {
      setFormError("Enter price per kg > ₹0 or choose Donate free.");
      return;
    }

    const locObj =
      HYDERABAD_LOCALITIES.find((l) => l.name === locality) ||
      HYDERABAD_LOCALITIES[0];
    const matLabel = MATERIAL_META[materialType]?.label || "Surplus";
    const resolvedTitle = title.trim() || `${qty} kg ${matLabel} — ${locObj.name}`;

    setSubmitting(true);
    try {
      const created = await createListing({
        title: resolvedTitle,
        material_type: materialType,
        quantity_kg: qty,
        pricing_mode: pricingMode,
        price_per_kg_inr: rate,
        supplier_name: currentUser.name,
        locality: locObj.name,
        latitude: locObj.lat,
        longitude: locObj.lng,
        expiry_hours: Number(expiryHours) || 12,
        condition_notes:
          conditionNotes.trim() ||
          `Fresh ${matLabel.toLowerCase()} ready for pickup from ${locObj.name}.`,
      });
      setTitle("");
      setConditionNotes("");
      setShowAdvanced(false);
      setSuccessMsg(
        `Posted "${created.title}" (${created.quantity_kg} kg). Nearby receivers can now request pickup.`
      );
      if (onPosted) onPosted();
    } catch (err) {
      setFormError(err.message || "Could not publish surplus batch.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header + Context + Language Switch */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            {t.hello} · {cleanPersonName(currentUser.name)}
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">{t.subtitle}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#71717A] mt-2 tabular-nums">
            <button
              type="button"
              onClick={() => onNavigateSection("surplus")}
              className="hover:text-[#18181B] underline-offset-2 hover:underline"
            >
              <strong className="text-[#18181B]">{activeCount}</strong> active surplus
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("requests")}
              className="hover:text-[#18181B] underline-offset-2 hover:underline"
            >
              <strong className="text-[#B45309]">{pendingCount}</strong> pending requests
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection("earnings")}
              className="hover:text-[#18181B] underline-offset-2 hover:underline"
            >
              EcoWallet:{" "}
              <strong className="text-[#15803D]">
                {formatInr(currentUser?.wallet_balance_inr)}
              </strong>
            </button>
          </div>
        </div>

        <div className="inline-flex bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7] shrink-0">
          <button
            type="button"
            onClick={() => onUpdatePref("language", "en")}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium ${
              lang === "en"
                ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B]"
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => onUpdatePref("language", "te")}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-medium ${
              lang === "te"
                ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B]"
            }`}
          >
            తెలుగు
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 rounded-lg bg-[#ECFDF5] border border-[#DCFCE7] text-sm text-[#15803D] flex flex-wrap items-center justify-between gap-2 font-medium">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => onNavigateSection("surplus")}
            className="text-xs underline"
          >
            View my surplus &rarr;
          </button>
        </div>
      )}

      {/* Short 4-Step Posting Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
      >
        {formError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
            {formError}
          </div>
        )}

        {/* Voice-to-Post Optional Helper */}
        <div className="space-y-2 pb-4 border-b border-[#E4E4E7]">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={voiceTranscript}
              onChange={(e) => applyVoiceText(e.target.value)}
              placeholder={t.voicePlaceholder}
              className="flex-1 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
            />
            <button
              type="button"
              onClick={handleToggleVoice}
              className={`min-h-[42px] px-4 rounded-lg text-sm font-medium inline-flex items-center justify-center gap-2 shrink-0 ${
                isListening
                  ? "bg-[#B91C1C] text-white"
                  : "bg-white hover:bg-zinc-50 border border-zinc-300 text-[#18181B]"
              }`}
            >
              {isListening ? (
                <>
                  <MicOff className="w-4 h-4" />
                  <span>{t.stop}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4 text-[#15803D]" />
                  <span>{t.speak}</span>
                </>
              )}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#71717A]">Quick fill:</span>
            {SAMPLE_VOICE_PHRASES.map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => applyVoiceText(phrase)}
                className="px-2.5 py-1 rounded-md bg-[#F8F8F6] hover:bg-[#F4F4F2] border border-[#E4E4E7] text-zinc-700"
              >
                {phrase}
              </button>
            ))}
          </div>
        </div>

        {/* 1. Material */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-[#18181B]">{t.step1}</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {["food_scraps", "sawdust", "packaging"].map((id) => {
              const meta = MATERIAL_META[id];
              const active = materialType === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMaterialType(id);
                    setExpiryHours(meta.defaultExpiryHours > 48 ? 168 : 12);
                  }}
                  className={`min-h-[64px] p-3.5 rounded-lg border text-left transition-colors ${
                    active
                      ? "border-[#15803D] bg-[#ECFDF5] ring-1 ring-[#15803D]"
                      : "border-[#E4E4E7] bg-white hover:bg-zinc-50"
                  }`}
                >
                  <div className="text-sm font-semibold text-[#18181B]">
                    {lang === "te" ? meta.teluguLabel : meta.label}
                  </div>
                  <div className="text-xs text-[#71717A] mt-0.5">
                    {meta.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Quantity + 3. Pickup window & locality */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#18181B]">{t.step2}</div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={quantityKg}
                onChange={(e) => setQuantityKg(e.target.value)}
                className="w-28 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm font-semibold tabular-nums focus:outline-none focus:border-[#15803D]"
              />
              <span className="text-xs font-medium text-[#52525B]">kg</span>
              <div className="flex flex-wrap gap-1.5 ml-1">
                {WEIGHT_CHIPS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setQuantityKg(String(w))}
                    className={`min-h-[36px] px-2.5 rounded-md border text-xs font-medium tabular-nums ${
                      Number(quantityKg) === w
                        ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                        : "border-[#E4E4E7] bg-white text-[#52525B]"
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-sm font-semibold text-[#18181B]">{t.step3}</div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap gap-1">
                {EXPIRY_PILLS.map((p) => (
                  <button
                    key={p.hours}
                    type="button"
                    onClick={() => setExpiryHours(p.hours)}
                    className={`min-h-[42px] px-2.5 rounded-lg border text-xs font-medium tabular-nums ${
                      Number(expiryHours) === p.hours
                        ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                        : "border-[#E4E4E7] bg-white text-[#52525B]"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <select
                value={locality}
                onChange={(e) => setLocality(e.target.value)}
                className="flex-1 min-w-[130px] min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D]"
              >
                {HYDERABAD_LOCALITIES.map((l) => (
                  <option key={l.name} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* 4. Free or Paid */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-[#18181B]">{t.step4}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPricingMode("free")}
              className={`min-h-[42px] px-4 rounded-lg border text-xs font-medium ${
                pricingMode === "free"
                  ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                  : "border-zinc-300 bg-white text-[#18181B]"
              }`}
            >
              {t.freeOpt}
            </button>
            <button
              type="button"
              onClick={() => setPricingMode("paid")}
              className={`min-h-[42px] px-4 rounded-lg border text-xs font-medium ${
                pricingMode === "paid"
                  ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                  : "border-zinc-300 bg-white text-[#18181B]"
              }`}
            >
              {t.paidOpt}
            </button>
            {pricingMode === "paid" && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={pricePerKg}
                  onChange={(e) => setPricePerKg(e.target.value)}
                  className="w-24 min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm tabular-nums"
                />
                <span className="text-xs text-[#71717A]">
                  Auto-discounts near expiry
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Collapsed Advanced Details */}
        <div className="border border-[#E4E4E7] rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((p) => !p)}
            className="w-full px-4 py-2.5 bg-[#F8F8F6] text-xs font-medium text-[#52525B] flex items-center justify-between"
          >
            <span>{t.advanced}</span>
            {showAdvanced ? (
              <ChevronUp className="w-4 h-4 text-[#71717A]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#71717A]" />
            )}
          </button>

          {showAdvanced && (
            <div className="p-3.5 border-t border-[#E4E4E7] grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Custom batch title"
                className="min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm"
              />
              <input
                type="text"
                value={conditionNotes}
                onChange={(e) => setConditionNotes(e.target.value)}
                placeholder="Containers, moisture, or loading hours"
                className="min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm"
              />
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-[#52525B] tabular-nums">
            {t.estLabel}: <strong className="text-[#15803D]">~{estCo2e} kg CO2e</strong>
          </span>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] px-5 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center gap-2 transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {t.submit}
          </button>
        </div>
      </form>

      {/* Repeat Previous Listing Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#18181B]">
            {t.repeatTitle}
          </h2>
          <span className="text-xs text-[#71717A]">{locality}</span>
        </div>

        {loadingTpl ? (
          <div className="text-xs text-[#71717A]">Loading recent batches...</div>
        ) : (
          <div className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]">
            {templates.map((tpl) => {
              const meta =
                MATERIAL_META[tpl.material_type] || MATERIAL_META.food_scraps;
              const busy = postingTplId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#18181B]">
                      {tpl.title}
                    </div>
                    <div className="text-xs text-[#71717A] tabular-nums mt-0.5">
                      {lang === "te" ? meta.teluguLabel : meta.label} ·{" "}
                      {tpl.quantity_kg} kg ·{" "}
                      {tpl.pricing_mode === "paid"
                        ? `${formatInr(tpl.price_per_kg_inr)}/kg`
                        : "Free"}{" "}
                      · {tpl.source}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={postingTplId !== null}
                    onClick={() => handleRepeat(tpl)}
                    className="min-h-[38px] px-3.5 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-xs font-medium text-[#18181B] inline-flex items-center gap-1.5 shrink-0"
                  >
                    {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {t.repeatBtn}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default SupplierPostPage;
