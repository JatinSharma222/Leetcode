import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { LogOut, Menu, UserRound, X } from "lucide-react";

import AtelierLogo from "./AtelierLogo";
import { useAuth } from "@/context/AuthContext";
import { getSavedUsername } from "@/lib/api";
import { getInitials } from "@/lib/ui";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { to: "/", label: "Problems" },
  { to: "/submissions", label: "Submissions" },
  { to: "/leaderboard", label: "Leaderboard" },
] as const;

export default function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileRef = useRef<HTMLDivElement>(null);

  const username = user?.username || getSavedUsername() || "Developer";

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/" || location.pathname.startsWith("/problem");
    if (path === "/leaderboard") return location.pathname === path || location.pathname.startsWith("/u/");
    return location.pathname === path;
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    setMobileOpen(false);
    await logout();
    navigate("/auth");
  };

  useEffect(() => {
    setMenuOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen && !mobileOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuOpen && !menuRef.current?.contains(target)) setMenuOpen(false);
      if (mobileOpen && !mobileRef.current?.contains(target)) setMobileOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, mobileOpen]);

  return (
    <header className="sticky top-0 z-50 px-4 pt-3 sm:px-6">
      <div
        ref={mobileRef}
        className="glass mx-auto w-full max-w-[1200px] rounded-[22px] md:rounded-full"
      >
        <div className="flex h-14 items-center justify-between gap-4 pl-3 pr-2.5 sm:pl-4">
          <Link to="/" className="flex items-center gap-2.5 rounded-full transition-opacity hover:opacity-80">
            <AtelierLogo size={30} />
            <span className="text-[17px] font-semibold tracking-[-0.02em] text-ink">AtelierCode</span>
          </Link>

          <nav
            aria-label="Primary"
            className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full bg-fill p-1 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-full px-4 py-1.5 text-sm font-medium transition-all duration-200",
                    active
                      ? "bg-white text-ink shadow-[0_1px_3px_rgba(36,57,91,0.14)]"
                      : "text-ink-secondary hover:text-ink",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5">
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen((open) => !open);
                  setMobileOpen(false);
                }}
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 transition-colors hover:bg-fill sm:pr-3"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-ocean to-navy text-[12px] font-semibold text-white">
                  {getInitials(username)}
                </span>
                <span className="hidden max-w-[140px] truncate text-sm font-medium text-ink-secondary sm:inline">
                  {username}
                </span>
              </button>

              {menuOpen ? (
                <div
                  role="menu"
                  aria-label="Account"
                  className="glass-strong absolute right-0 z-50 mt-2 w-60 rounded-2xl p-1.5 shadow-float animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-ink">{username}</p>
                    <p className="text-xs text-ink-muted">Signed in</p>
                  </div>
                  <div className="mx-2 my-1 h-px bg-hairline" />
                  <Link
                    to={`/u/${encodeURIComponent(username)}`}
                    role="menuitem"
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary transition-colors hover:bg-fill hover:text-ink"
                  >
                    <UserRound className="h-4 w-4" />
                    Your profile
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary transition-colors hover:bg-fill hover:text-ink"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full text-ink-secondary transition-colors hover:bg-fill md:hidden"
              onClick={() => {
                setMobileOpen((open) => !open);
                setMenuOpen(false);
              }}
              aria-label={mobileOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen ? (
          <nav id="mobile-navigation" aria-label="Mobile" className="flex flex-col gap-1 px-2.5 pb-2.5 md:hidden">
            {NAV_ITEMS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                aria-current={isActive(item.to) ? "page" : undefined}
                className={cn(
                  "rounded-xl px-3.5 py-2.5 text-[15px] font-medium",
                  isActive(item.to) ? "bg-white/80 text-ink" : "text-ink-secondary hover:bg-fill",
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
    </header>
  );
}
