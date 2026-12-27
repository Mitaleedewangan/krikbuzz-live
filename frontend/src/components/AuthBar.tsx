import { useState, type FormEvent } from "react";
import { apiFetch, ApiError, setToken } from "../api/client";

export interface AuthUser {
  id?: string;
  _id?: string;
  name?: string;
  email: string;
  role?: string;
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
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const cleanEmail = email.trim().toLowerCase();
      const endpoint = mode === "signup" ? "/auth/signup" : "/auth/login";
      const payload =
        mode === "signup"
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
            setMode("signup");
            setError("");
          }}
          className={`rounded px-2.5 py-1 font-medium ${
            mode === "signup"
              ? "bg-emerald-500 text-slate-950"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Sign Up
        </button>
      </div>

      {mode === "signup" && (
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
        placeholder="you@example.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-white outline-none focus:border-emerald-400"
      />

      <div className="relative flex items-center">
        <input
          type={showPassword ? "text" : "password"}
          placeholder="Password (min 6 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
          className="rounded border border-slate-700 bg-slate-950 py-1.5 pl-3 pr-9 text-sm text-white outline-none focus:border-emerald-400"
        />
        <button
          type="button"
          onClick={() => setShowPassword((prev) => !prev)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          className="absolute right-2 text-xs text-slate-400 hover:text-slate-200"
        >
          {showPassword ? "🙈" : "👁"}
        </button>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="rounded bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
      >
        {loading ? "Please wait..." : mode === "signup" ? "Create Account" : "Login"}
      </button>

      {error && <span className="text-xs font-medium text-amber-400">{error}</span>}
    </form>
  );
}