import React, { useState } from "react";
import { Eye, EyeOff, Loader2, Recycle } from "lucide-react";
import {
  HYDERABAD_LOCALITIES,
  MATERIAL_META,
  ROLE_META,
} from "../constants/localities.js";
import { demoLogin, loginUser, registerUser } from "../services/api.js";

const ROLE_ORDER = ["buyer", "supplier", "agent", "admin"];

function AuthScreen({ backendOffline, onRetryHealth, onAuthSuccess }) {
  const [selectedRole, setSelectedRole] = useState("buyer");
  const [tab, setTab] = useState("login"); // "login" | "register"

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [regName, setRegName] = useState("");
  const [regLocality, setRegLocality] = useState(HYDERABAD_LOCALITIES[0].name);
  const [regPreferredMaterial, setRegPreferredMaterial] = useState("food_scraps");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const roleCfg = ROLE_META[selectedRole] || ROLE_META.buyer;

  const handleSelectRole = (role) => {
    setSelectedRole(role);
    setError("");
    if (!ROLE_META[role]?.selfRegister) {
      setTab("login");
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError("Enter both your email address and password.");
      return;
    }
    setLoading(true);
    try {
      const data = await loginUser(email.trim(), password, selectedRole);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message || "Invalid email or password.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    if (!roleCfg.selfRegister) {
      setError("EV Agent and Admin accounts must be created by an administrator.");
      return;
    }
    if (regName.trim().length < 2) {
      setError("Enter your full name or business name.");
      return;
    }
    if (!email.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    const locObj =
      HYDERABAD_LOCALITIES.find((l) => l.name === regLocality) ||
      HYDERABAD_LOCALITIES[0];

    setLoading(true);
    try {
      const data = await registerUser({
        name: regName.trim(),
        email: email.trim(),
        password,
        role: selectedRole,
        locality: locObj.name,
        latitude: locObj.lat,
        longitude: locObj.lng,
        preferred_material: selectedRole === "buyer" ? regPreferredMaterial : null,
      });
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoEntry = async () => {
    setError("");
    setLoading(true);
    try {
      const data = await demoLogin(selectedRole);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(err.message || "Demo sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F8F6] text-[#18181B]">
      {/* Simple Top Bar */}
      <header className="bg-white border-b border-[#E4E4E7] h-14">
        <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <Recycle className="w-4 h-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-[#18181B]">
              EcoConnect
            </span>
            <span className="hidden sm:inline text-xs text-[#71717A] border-l border-[#E4E4E7] pl-2.5">
              Circular raw-material exchange · Hyderabad
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendOffline ? "bg-[#B91C1C]" : "bg-[#15803D]"
              }`}
            />
            <span className={backendOffline ? "text-[#B91C1C]" : "text-[#52525B]"}>
              {backendOffline ? "API offline" : "API connected"}
            </span>
            {backendOffline && (
              <button
                type="button"
                onClick={onRetryHealth}
                className="underline font-medium text-[#18181B] ml-1"
              >
                Retry
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Entry Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 grid grid-cols-1 md:grid-cols-[1.05fr_1fr] gap-8 items-start">
        {/* Left: Product Context + Account Type Selection + Separated Demo Controls */}
        <div className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
              Connect surplus materials to nearby buyers
            </h1>
            <p className="text-sm text-[#52525B] leading-relaxed">
              Food scraps, sawdust, and reusable packaging from local shops matched with receivers and EV pickup agents. Select your account type to continue.
            </p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-[#71717A]">
              1. Select your account type
            </div>
            <div
              role="radiogroup"
              aria-label="Account type"
              className="bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7]"
            >
              {ROLE_ORDER.map((roleKey) => {
                const item = ROLE_META[roleKey];
                const active = selectedRole === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleSelectRole(roleKey)}
                    className={`w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 transition-colors first:rounded-t-lg last:rounded-b-lg ${
                      active
                        ? "bg-[#F8F8F6] border-l-2 border-l-[#15803D]"
                        : "hover:bg-[#F8F8F6]/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#18181B]">
                        {item.title}
                      </div>
                      <div className="text-xs text-[#52525B] mt-0.5">
                        {item.tagline}
                      </div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                        active ? "border-[#15803D]" : "border-zinc-300"
                      }`}
                    >
                      {active && (
                        <span className="w-2 h-2 rounded-full bg-[#15803D]" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Separated Demo Judging Box */}
          <div className="border border-dashed border-zinc-300 rounded-lg p-3.5 bg-white/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#52525B]">
                Hackathon demo access (per-tab session)
              </span>
              <code className="text-[11px] text-[#52525B]">
                {roleCfg.demoEmail} / demo123
              </code>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#71717A]">{roleCfg.demoSummary}</span>
              <button
                type="button"
                disabled={loading}
                onClick={handleDemoEntry}
                className="min-h-[36px] px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-300 text-xs font-medium text-[#18181B]"
              >
                Enter as Demo {roleCfg.label}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Focused Login / Registration Form */}
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-5 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
          <div>
            <h2 className="text-lg font-semibold text-[#18181B]">
              {roleCfg.title} sign in
            </h2>
            <p className="text-xs text-[#52525B] mt-0.5">
              2. Sign in to open your {roleCfg.portalTitle.toLowerCase()}.
            </p>
          </div>

          {roleCfg.selfRegister ? (
            <div className="grid grid-cols-2 bg-[#F4F4F2] p-0.5 rounded-lg border border-[#E4E4E7]">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError("");
                }}
                className={`min-h-[38px] rounded-md text-xs font-medium ${
                  tab === "login"
                    ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-[#52525B]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setError("");
                }}
                className={`min-h-[38px] rounded-md text-xs font-medium ${
                  tab === "register"
                    ? "bg-white text-[#18181B] shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
                    : "text-[#52525B]"
                }`}
              >
                Create account
              </button>
            </div>
          ) : (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#F8F8F6] border border-[#E4E4E7] text-xs text-[#52525B]">
              {roleCfg.title} accounts are provisioned by an administrator. Sign in with your assigned credentials.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]"
            >
              {error}
            </div>
          )}

          {tab === "login" || !roleCfg.selfRegister ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-[#18181B] mb-1"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={roleCfg.demoEmail}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D]"
                />
              </div>

              <div>
                <label
                  htmlFor="auth-password"
                  className="block text-xs font-medium text-[#18181B] mb-1"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full min-h-[42px] pl-3 pr-10 rounded-lg border border-zinc-300 bg-white text-sm text-[#18181B] focus:outline-none focus:border-[#15803D] focus:ring-1 focus:ring-[#15803D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#71717A] hover:text-[#18181B]"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign in as {roleCfg.label}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Business / full name
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder={
                    selectedRole === "supplier"
                      ? "e.g. Sri Lakshmi Tiffins"
                      : "e.g. Deccan Compost Works"
                  }
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-[#15803D]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@business.in"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-[#15803D]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Password (min 6 characters)
                </label>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-[#15803D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Hyderabad locality
                  </label>
                  <select
                    value={regLocality}
                    onChange={(e) => setRegLocality(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-[#15803D]"
                  >
                    {HYDERABAD_LOCALITIES.map((l) => (
                      <option key={l.name} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedRole === "buyer" && (
                  <div>
                    <label className="block text-xs font-medium text-[#18181B] mb-1">
                      Preferred material
                    </label>
                    <select
                      value={regPreferredMaterial}
                      onChange={(e) => setRegPreferredMaterial(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm focus:outline-none focus:border-[#15803D]"
                    >
                      {Object.entries(MATERIAL_META).map(([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Create {roleCfg.label} account
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

export default AuthScreen;
