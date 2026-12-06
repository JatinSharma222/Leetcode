import { Toaster as SonnerToaster } from "sonner";

export function Toaster() {
  return (
    <SonnerToaster
      theme="light"
      position="bottom-center"
      closeButton
      toastOptions={{
        classNames: {
          toast: "!glass-strong !rounded-2xl !text-ink !font-sans",
          title: "!text-[14px] !font-semibold",
          description: "!text-ink-muted",
          actionButton: "!rounded-full !bg-navy !text-white",
          cancelButton: "!rounded-full !bg-fill !text-ink-secondary",
          success: "[&_[data-icon]]:!text-success",
          error: "[&_[data-icon]]:!text-danger",
        },
      }}
    />
  );
}
