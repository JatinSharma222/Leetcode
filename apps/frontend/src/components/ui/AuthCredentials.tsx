import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { AlertCircle, ArrowRight, Eye, EyeOff, Sparkles } from "lucide-react";

import AtelierLogo from "./AtelierLogo";
import { Button } from "./button";
import { Input } from "./input";
import { useAuth } from "@/context/AuthContext";
import { usePageTitle } from "@/lib/usePageTitle";

type AuthMode = "signin" | "signup";

/** Shared account created by `bun run db:seed:demo`, pre-filled so visitors can try the site. */
const DEMO_USERNAME = "demo";
const DEMO_PASSWORD = "password123";

export default function AuthCredentials() {
  const navigate = useNavigate();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [username, setUsername] = useState(DEMO_USERNAME);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  usePageTitle(mode === "signin" ? "Sign in" : "Create account");

  const validate = (): string | null => {
    const trimmedUsername = username.trim();

    if (!trimmedUsername || !password) {
      return "Enter your username and password.";
    }

    if (mode === "signup") {
      if (trimmedUsername.length < 3) {
        return "Username must be at least 3 characters.";
      }
      if (trimmedUsername.length > 30) {
        return "Username must be at most 30 characters.";
      }
      if (!/^[a-zA-Z0-9_]+$/.test(trimmedUsername)) {
        return "Username can only contain letters, numbers, and underscores.";
      }
      if (password.length < 8) {
        return "Password must be at least 8 characters.";
      }
    }

    return null;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (mode === "signin") {
        await login(username.trim(), password);
      } else {
        await register(username.trim(), password);
      }
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const isDemoFilled = username === DEMO_USERNAME && password === DEMO_PASSWORD;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    // Don't carry the demo credentials into sign-up, and offer them again on the way back.
    if (nextMode === "signup" && isDemoFilled) {
      setUsername("");
      setPassword("");
    } else if (nextMode === "signin" && !username && !password) {
      setUsername(DEMO_USERNAME);
      setPassword(DEMO_PASSWORD);
    }
  };

  const isSignIn = mode === "signin";

  return (
    <div className="mx-auto w-full max-w-[400px]">
      <div className="mb-8 flex flex-col items-center text-center">
        <AtelierLogo size={56} className="drop-shadow-[0_8px_20px_rgba(36,57,91,0.25)]" />
        <h1 className="mt-6 text-[32px] font-semibold leading-tight tracking-[-0.03em] text-ink">
          {isSignIn ? "Welcome back" : "Create your account"}
        </h1>
        <p className="mt-2 text-[15px] text-ink-secondary">
          {isSignIn ? "Sign in to continue practicing." : "Start solving problems in minutes."}
        </p>
      </div>

      <div className="glass rounded-[28px] p-6 sm:p-8">
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="mb-6 grid grid-cols-2 gap-1 rounded-full bg-fill p-1"
        >
          {(["signin", "signup"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => switchMode(value)}
              className={`h-9 rounded-full text-sm font-medium transition-all duration-200 ${
                mode === value
                  ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              {value === "signin" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>

        {isSignIn && isDemoFilled ? (
          <div className="mb-5 flex items-start gap-2 rounded-xl bg-ocean/10 px-3.5 py-2.5 text-[13px] text-ink-secondary">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-ocean-ink" />
            <span>
              Just looking around? The <span className="font-medium text-ink">demo</span> account is filled in, so
              sign in to explore.
            </span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="auth-username" className="text-[13px] font-medium text-ink-secondary">
              Username
            </label>
            <Input
              id="auth-username"
              name="username"
              type="text"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="username"
              className="h-11 text-base sm:text-[15px]"
              aria-invalid={Boolean(error)}
              aria-describedby={isSignIn ? undefined : "auth-username-hint"}
            />
            {!isSignIn ? (
              <p id="auth-username-hint" className="text-xs text-ink-muted">
                3–30 letters, numbers, or underscores.
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="text-[13px] font-medium text-ink-secondary">
              Password
            </label>
            <div className="relative">
              <Input
                id="auth-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={isSignIn ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={isSignIn ? "password" : "at least 8 characters"}
                className="h-11 pr-11 text-base sm:text-[15px]"
                aria-invalid={Boolean(error)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-fill hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-danger/8 px-3.5 py-2.5 text-[13px] text-danger"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <Button type="submit" variant="primary" size="lg" disabled={loading} className="mt-2 w-full">
            {loading ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/80 border-t-transparent" />
                {isSignIn ? "Signing in…" : "Creating account…"}
              </>
            ) : (
              <>
                {isSignIn ? "Sign in" : "Create account"}
                <ArrowRight />
              </>
            )}
          </Button>
        </form>
      </div>

      <p className="mt-6 text-center text-sm text-ink-secondary">
        {isSignIn ? "New here? " : "Already have an account? "}
        <button
          type="button"
          onClick={() => switchMode(isSignIn ? "signup" : "signin")}
          className="rounded font-medium text-ocean-ink hover:underline"
        >
          {isSignIn ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
