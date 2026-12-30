import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, UserPlus, X } from "lucide-react";
import {
  formatInr,
  HYDERABAD_LOCALITIES,
  ROLE_META,
} from "../../constants/localities.js";
import {
  createAdminUser,
  fetchAdminUsers,
  moderateAdminUser,
} from "../../services/api.js";

const ROLE_FILTERS = [
  { id: "all", label: "All roles" },
  { id: "buyer", label: "Receivers" },
  { id: "supplier", label: "Suppliers" },
  { id: "agent", label: "EV Agents" },
  { id: "admin", label: "Admins" },
];

function AdminUsersPage({ currentUser, lastSyncTick, onNotify }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState("all");
  const [busyUserId, setBusyUserId] = useState(null);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("agent");
  const [locality, setLocality] = useState(HYDERABAD_LOCALITIES[0].name);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState("");

  const loadUsers = useCallback(async () => {
    try {
      const data = await fetchAdminUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not load users.");
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers, lastSyncTick]);

  const filteredUsers = useMemo(() => {
    if (roleFilter === "all") return users;
    return users.filter((u) => u.role === roleFilter);
  }, [users, roleFilter]);

  const handleToggleActive = async (user) => {
    setBusyUserId(user.id);
    try {
      await moderateAdminUser(user.id, { is_active: !user.is_active });
      loadUsers();
    } catch (err) {
      if (onNotify) onNotify("error", err.message || "Could not update user.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateErr("");
    if (name.trim().length < 2 || !email.includes("@") || password.length < 6) {
      setCreateErr("Provide a valid name, email, and min 6-character password.");
      return;
    }
    const locObj =
      HYDERABAD_LOCALITIES.find((l) => l.name === locality) ||
      HYDERABAD_LOCALITIES[0];

    setCreating(true);
    try {
      await createAdminUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        locality: locObj.name,
        latitude: locObj.lat,
        longitude: locObj.lng,
      });
      setShowCreate(false);
      setName("");
      setEmail("");
      setPassword("");
      loadUsers();
    } catch (err) {
      setCreateErr(err.message || "Could not provision account.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#18181B]">
            User management
          </h1>
          <p className="text-sm text-[#52525B] mt-0.5">
            Provision EV Agents and Administrators, inspect wallets, and moderate accounts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateErr("");
            setShowCreate(true);
          }}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium"
        >
          <UserPlus className="w-4 h-4" />
          Provision user
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {ROLE_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setRoleFilter(f.id)}
            className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium ${
              roleFilter === f.id
                ? "border-[#15803D] bg-[#ECFDF5] text-[#15803D]"
                : "border-[#E4E4E7] bg-white text-[#52525B]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <section className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
        {loading ? (
          <div className="p-6 text-xs text-[#71717A]">Loading users...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8F8F6] border-b border-[#E4E4E7] text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Locality</th>
                  <th className="py-3 px-4">EcoWallet</th>
                  <th className="py-3 px-4">Trust</th>
                  <th className="py-3 px-4 text-right">Account status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7] text-xs">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-[#F8F8F6]">
                    <td className="py-3 px-4 font-medium text-[#18181B]">
                      {u.name}
                    </td>
                    <td className="py-3 px-4 text-[#52525B]">
                      {ROLE_META[u.role]?.label || u.role}
                    </td>
                    <td className="py-3 px-4 text-[#52525B]">{u.locality}</td>
                    <td className="py-3 px-4 font-medium tabular-nums">
                      {formatInr(u.wallet_balance_inr, 2)}
                    </td>
                    <td className="py-3 px-4 tabular-nums">
                      ★ {Number(u.trust_rating || 4.8).toFixed(1)} ({u.ratings_count})
                    </td>
                    <td className="py-3 px-4 text-right">
                      {u.id === currentUser.id ? (
                        <span className="text-[#15803D] font-medium">
                          Active (you)
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyUserId === u.id}
                          onClick={() => handleToggleActive(u)}
                          className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                            u.is_active
                              ? "border-zinc-300 bg-white text-zinc-700 hover:text-[#B91C1C]"
                              : "border-[#B91C1C] bg-red-50 text-[#B91C1C]"
                          }`}
                        >
                          {u.is_active ? "Active · Suspend" : "Suspended · Restore"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-xl border border-[#E4E4E7] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#18181B]">
                Provision user account
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#71717A] hover:text-[#18181B]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-5 space-y-3.5">
              {createErr && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-[#B91C1C]">
                  {createErr}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1">
                  Temporary password (min 6 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm"
                  >
                    <option value="agent">EV Agent</option>
                    <option value="admin">Administrator</option>
                    <option value="supplier">Supplier</option>
                    <option value="buyer">Receiver</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18181B] mb-1">
                    Locality
                  </label>
                  <select
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-zinc-300 bg-white text-sm"
                  >
                    {HYDERABAD_LOCALITIES.map((l) => (
                      <option key={l.name} value={l.name}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[42px] px-4 rounded-lg border border-zinc-300 bg-white text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="min-h-[42px] px-4 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium inline-flex items-center gap-2"
                >
                  {creating && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminUsersPage;
