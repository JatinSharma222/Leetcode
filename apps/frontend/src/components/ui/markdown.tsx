import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { cn } from "@/lib/utils";

interface MarkdownProps {
  content: string;
  className?: string;
}

export function Markdown({ content, className }: MarkdownProps) {
  return (
    <div className={cn("text-[15px] leading-7 text-ink-secondary", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mb-3 mt-6 text-[19px] font-semibold tracking-[-0.02em] text-ink first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mb-2 mt-5 text-[17px] font-semibold tracking-[-0.015em] text-ink first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mb-2 mt-4 text-[15px] font-semibold text-ink first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="mb-3 last:mb-0">{children}</p>,
          strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
          em: ({ children }) => <em className="italic text-ink-secondary">{children}</em>,
          a: ({ children, href }) => (
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              className="text-ocean-ink underline underline-offset-2 hover:text-ink"
            >
              {children}
            </a>
          ),
          ul: ({ children }) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
          li: ({ children }) => <li className="pl-0.5">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-3 border-l-2 border-aqua pl-3 text-ink-muted">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-5 border-border-hairline" />,
          pre: ({ children }) => (
            <pre className="my-3 overflow-x-auto rounded-xl bg-white/60 p-4 font-mono text-[13px] leading-6 text-ink ring-1 ring-hairline [&>code]:bg-transparent [&>code]:p-0">
              {children}
            </pre>
          ),
          code: ({ className: codeClassName, children, ...props }) => (
            <code
              className={cn(
                "rounded-md bg-ocean/10 px-1.5 py-0.5 font-mono text-[0.86em] text-navy",
                codeClassName,
              )}
              {...props}
            >
              {children}
            </code>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl bg-white/50 ring-1 ring-hairline">
              <table className="w-full border-collapse text-left text-[13px]">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-fill text-ink">{children}</thead>,
          th: ({ children }) => <th className="border-b border-hairline px-3 py-2 font-semibold">{children}</th>,
          td: ({ children }) => <td className="border-b border-hairline px-3 py-2">{children}</td>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
