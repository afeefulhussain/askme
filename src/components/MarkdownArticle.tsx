"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

interface MarkdownArticleProps {
  content: string;
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith("**") && token.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith("`") && token.endsWith("`")) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-void-subtle border border-void-border font-mono text-xs text-cyan-axon"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="my-6 rounded-lg overflow-hidden border border-void-border bg-void-card">
      <div className="flex items-center justify-between px-4 py-2 bg-void-subtle border-b border-void-border font-mono text-[11px] text-ink-muted">
        <span className="uppercase text-cyan-axon">{language || "code"}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 hover:text-ink transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-circuit-green" />
              <span className="text-circuit-green">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-xs font-mono text-ink leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export default function MarkdownArticle({ content }: MarkdownArticleProps) {
  const blocks: React.ReactNode[] = [];
  const lines = content.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim().startsWith("```")) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(
        <CodeBlock key={`code-${i}`} language={lang} code={codeLines.join("\n")} />
      );
      i++;
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push(
        <h3
          key={`h3-${i}`}
          className="font-serif text-xl sm:text-2xl font-bold text-ink mt-8 mb-3"
        >
          {renderInline(line.slice(4))}
        </h3>
      );
      i++;
      continue;
    }

    if (line.startsWith("## ")) {
      blocks.push(
        <h2
          key={`h2-${i}`}
          className="font-serif text-2xl sm:text-3xl font-bold text-ink mt-10 mb-4"
        >
          {renderInline(line.slice(3))}
        </h2>
      );
      i++;
      continue;
    }

    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-5 border-l-2 border-cyan-axon bg-void-card px-4 py-3 text-sm text-slate-800 dark:text-slate-200 italic font-serif rounded-r"
        >
          {renderInline(line.slice(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    if (line.trim().startsWith("- ")) {
      const listItems: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("- ")) {
        listItems.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className="my-4 space-y-2 list-disc pl-6 text-slate-700 dark:text-slate-300"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s/.test(line.trim())) {
      const listItems: string[] = [];
      while (i < lines.length && /^\d+\.\s/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s/, ""));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className="my-4 space-y-2 list-decimal pl-6 text-slate-700 dark:text-slate-300"
        >
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    blocks.push(
      <p
        key={`p-${i}`}
        className="text-slate-700 dark:text-slate-300 leading-relaxed my-4"
      >
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="font-sans text-base">{blocks}</div>;
}
