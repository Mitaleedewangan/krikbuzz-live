import { useState, type FormEvent } from "react";
import { apiFetch, ApiError, setToken } from "../api/client";

export interface AuthUser {
  id?: string;
  name?: string;
  email: string;
}

interface AuthResponse {
  token: string;
  user?: AuthUser;
}

interface AuthBarProps {
  user: AuthUser | null;
  onAuthChange: (user: AuthUser | null) => void;
}

export function AuthBar({ user, onAuthChange }: AuthBarProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("fan@example.com");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const endpoint = mode === "register" ? "/auth/register" : "/auth/login";
      const payload =
        mode === "register"
          ? { name: name.trim(), email: cleanEmail, password }
          : { email: cleanEmail, password };

      const data = await apiFetch<AuthResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (data.token) {
        setToken(data.token);
      }
      onAuthChange(data.user ?? { name: name.trim() || undefined, email: cleanEmail });
      setPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || "Authentication failed");
      } else {
        setError("Network error");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    setToken("");
    onAuthChange(null);
  };

  if (user) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/80 px-4 py-2 text-sm text-slate-200">
        <span>
          Signed in as <strong>{user.name || user.email}</strong>
        </span>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
        >
          Logout
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 p-3"
    >
      <div className="flex rounded bg-slate-950 p-0.5 text-xs">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError("");
          }}
          className={`rounded px-2.5 py-1 font-medium ${
            mode === "login"
              ? "bg-emerald-500 text-slate-950"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Login
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError("");
          }}
          className={`rounded px-2.5 py-1 font-medium ${
            mode === "register"
              ? "bg-emerald-500 text-slate-950"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Sign Up
        </button>
      </div>

      {mode === "register" && (
        <input
          type="text"
          placeholder="Your name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white outline-none focus:border-emerald-400"
        />
      )}

      <input
        type="email"
        placeholder="fan@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white outline-none focus:border-emerald-400"
      />

      <input
        type="password"
        placeholder="Password (min 6 chars)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        minLength={6}
        required
        className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white outline-none focus:border-emerald-400"
      />

      <button
        type="submit"
        disabled={loading}
        className="rounded bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
      >
        {loading ? "Please wait..." : mode === "register" ? "Create Account" : "Login"}
      </button>

      {error && <span className="text-xs font-medium text-amber-400">{error}</span>}
    </form>
  );
}