import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import Navbar from "@/components/ui/Navbar";
import { Button } from "@/components/ui/button";
import { usePageTitle } from "@/lib/usePageTitle";

export default function NotFound() {
  usePageTitle("Page not found");

  return (
    <div className="min-h-dvh">
      <Navbar />
      <main className="mx-auto flex w-full max-w-xl flex-col items-center px-4 pt-28 text-center">
        <p className="bg-gradient-to-br from-aqua via-ocean to-navy bg-clip-text text-[96px] font-semibold leading-none tracking-[-0.05em] text-transparent">
          404
        </p>
        <h1 className="mt-6 text-[28px] font-semibold tracking-[-0.025em] text-ink">This page drifted away.</h1>
        <p className="mt-2 text-[17px] text-ink-secondary">It doesn't exist, or it may have moved.</p>
        <Button variant="primary" size="lg" asChild className="mt-8">
          <Link to="/">
            <ArrowLeft />
            Back to problems
          </Link>
        </Button>
      </main>
    </div>
  );
}
