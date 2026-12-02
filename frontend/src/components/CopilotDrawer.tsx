"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bot, Eraser, Send, Sparkles, Tag, X } from "lucide-react";
import { useSoc } from "./SocContext";

const STATIC_STARTER_PROMPTS = [
  "Why XGBoost + CatBoost + ExtraTrees?",
  "Why threshold 0.172 not 0.50?",
  "Inspect high-risk transaction ZD00811",
  "How does FINSHEILD balance Precision & Recall?",
];

const METRIC_SPLIT_REGEX =
  /(\bZD\d{5}\b|\b\d{1,3}(?:,\d{3})*(?:\.\d+)?%|\$[\d,]+(?:\.\d+)?|\b0\.\d{2,4}\b)/g;
const METRIC_TOKEN_REGEX =
  /^(?:ZD\d{5}|\d{1,3}(?:,\d{3})*(?:\.\d+)?%|\$[\d,]+(?:\.\d+)?|0\.\d{2,4})$/;

function highlightMetricsInPlainText(
  text: string,
  keyPrefix: string
): React.ReactNode[] {
  const cleanText = text.replace(/`/g, "");
  const segments = cleanText.split(METRIC_SPLIT_REGEX);
  return segments.map((seg, i) => {
    if (!seg) return null;
    if (METRIC_TOKEN_REGEX.test(seg)) {
      return (
        <span
          key={`${keyPrefix}-m-${i}`}
          className="tabular-mono font-bold text-[#111111]"
        >
          {seg}
        </span>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${i}`}>{seg}</React.Fragment>;
  });
}

function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      const inner = part.slice(2, -2).replace(/`/g, "");
      return (
        <strong key={idx} className="tabular-mono font-bold text-[#000000]">
          {inner}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      const inner = part.slice(1, -1).replace(/`/g, "");
      return (
        <strong key={idx} className="tabular-mono font-semibold text-[#111111]">
          {inner}
        </strong>
      );
    }
    return (
      <React.Fragment key={idx}>
        {highlightMetricsInPlainText(part, `p-${idx}`)}
      </React.Fragment>
    );
  });
}

function FormattedReply({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[#333333]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        if (/^#{1,3}\s+/.test(trimmed)) {
          const heading = trimmed.replace(/^#{1,3}\s+/, "");
          return (
            <p key={i} className="pt-1 text-xs font-bold text-[#000000]">
              {renderFormattedInline(heading)}
            </p>
          );
        }

        const numberedMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numberedMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-0.5">
              <span className="tabular-mono mt-0.5 inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-[#FFF3E8] px-1 text-[10px] font-bold text-[#C10801]">
                {numberedMatch[1]}
              </span>
              <span className="min-w-0 flex-1">
                {renderFormattedInline(numberedMatch[2])}
              </span>
            </div>
          );
        }

        if (trimmed.startsWith("* ") || trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E85002]" />
              <span className="min-w-0 flex-1">
                {renderFormattedInline(trimmed.slice(2))}
              </span>
            </div>
          );
        }

        return <p key={i}>{renderFormattedInline(trimmed)}</p>;
      })}
    </div>
  );
}

export function CopilotDrawer() {
  const {
    data,
    copilotOpen,
    setCopilotOpen,
    copilotLoading,
    copilotMessages,
    copilotSelectedTxId,
    setCopilotSelectedTxId,
    sendCopilotMessage,
    clearCopilotChat,
    backendOnline,
  } = useSoc();

  const starterPrompts = data
    ? [
        "Why XGBoost + CatBoost + ExtraTrees?",
        `Why threshold ${data.meta.chosen_threshold.toFixed(3)} not 0.50?`,
        "Inspect high-risk transaction ZD00811",
        "How does FINSHEILD balance Precision & Recall?",
      ]
    : STATIC_STARTER_PROMPTS;

  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const latestUserMsgRef = useRef<HTMLDivElement | null>(null);

  const hasConversation = copilotMessages.length > 0 || copilotLoading;
  const lastUserMsgIndex = copilotMessages.reduce(
    (acc, msg, idx) => (msg.role === "user" ? idx : acc),
    -1
  );

  useEffect(() => {
    if (!copilotOpen) return;
    const raf = requestAnimationFrame(() => {
      if (latestUserMsgRef.current) {
        latestUserMsgRef.current.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      } else if (bottomRef.current) {
        bottomRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
      } else if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [copilotMessages, copilotLoading, copilotOpen]);

  if (!copilotOpen) return null;

  const submitCurrentInput = async () => {
    if (!input.trim() || copilotLoading) return;
    const text = input;
    setInput("");
    await sendCopilotMessage(text);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitCurrentInput();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submitCurrentInput();
    }
  };

  const statusText = backendOnline
    ? "Ready · Verified FINSHEILD Metrics"
    : "Offline · Reconnecting...";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs">
      <div
        className="fixed inset-0"
        onClick={() => setCopilotOpen(false)}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#D1D5DB] bg-[#FFFFFF] shadow-2xl">
        {/* Header */}
        <div className="border-b border-[#D1D5DB] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] text-[#E85002]">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-[#000000]">
                  AI Fraud Analyst Copilot
                </h2>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#646464]">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      backendOnline ? "bg-[#10B981]" : "bg-[#E85002]"
                    }`}
                  />
                  <span className="truncate">{statusText}</span>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {copilotMessages.length > 0 && (
                <div className="group relative">
                  <button
                    type="button"
                    onClick={clearCopilotChat}
                    aria-label="Clear conversation"
                    className="select-none rounded-lg border border-[#D1D5DB] bg-[#F9F9F9] p-1.5 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#111111]"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                  </button>
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute top-full right-0 z-30 mt-1.5 whitespace-nowrap rounded-md bg-[#111111] px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
                  >
                    Clear conversation
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={() => setCopilotOpen(false)}
                className="select-none rounded-lg border border-[#D1D5DB] bg-[#F9F9F9] p-1.5 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#111111]"
                aria-label="Close Copilot"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {copilotSelectedTxId && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] px-3 py-1.5 text-xs">
              <span className="flex items-center gap-1.5 text-[#333333]">
                <Tag className="h-3.5 w-3.5 text-[#E85002]" />
                Context Locked:{" "}
                <strong className="tabular-mono text-[#000000]">
                  {copilotSelectedTxId}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setCopilotSelectedTxId(null)}
                className="select-none text-[11px] font-semibold text-[#E85002] hover:text-[#C10801]"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Starter Prompts */}
        <div className="border-b border-[#D1D5DB] bg-[#F9F9F9] px-4 py-2.5 sm:px-5 sm:py-3">
          <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-[#646464] uppercase">
            <Sparkles className="h-3 w-3 text-[#E85002]" />
            Quick Analysis Prompts
          </div>
          <div className="flex flex-wrap gap-1.5">
            {starterPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={copilotLoading}
                onClick={() => void sendCopilotMessage(prompt)}
                className="select-none rounded-full border border-[#CBD5E1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#333333] transition hover:border-[#F88F22] hover:bg-[#FFF3E8] hover:text-[#C10801] disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 space-y-3 overflow-y-auto px-4 pt-5 pb-4 sm:px-5 sm:pt-5 sm:pb-5"
        >
          {!hasConversation ? (
            <div className="rounded-2xl border border-[#D1D5DB] bg-[#F9F9F9] p-4 text-xs leading-relaxed text-[#646464]">
              <p className="font-bold text-[#000000]">
                FINSHEILD Fraud Analyst
              </p>
              <p className="mt-1.5">
                Ask any question about ensemble weights, threshold selection (
                <span className="tabular-mono font-semibold text-[#111111]">
                  0.172
                </span>
                ), tie-breaker metrics, or specific transactions like{" "}
                <span className="tabular-mono font-semibold text-[#C10801]">
                  ZD00811
                </span>
                .
              </p>
            </div>
          ) : (
            copilotMessages.map((msg, idx) => (
              <div
                key={msg.id}
                ref={idx === lastUserMsgIndex ? latestUserMsgRef : undefined}
                className={`flex scroll-mt-5 flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] break-words rounded-2xl px-3.5 py-2.5 ${
                    msg.role === "user"
                      ? "bg-[#141414] text-xs font-medium text-white shadow-sm"
                      : "border border-[#D1D5DB] bg-[#F9F9F9] text-[#111111]"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="text-xs leading-relaxed">{msg.content}</p>
                  ) : (
                    <>
                      <FormattedReply content={msg.content} />
                      {msg.groundedTransactionId && (
                        <div className="tabular-mono mt-2 flex flex-wrap items-center gap-2 border-t border-[#D1D5DB] pt-1.5 text-[10px] text-[#737373]">
                          <span className="rounded-full bg-[#FFF3E8] px-2 py-0.5 font-semibold text-[#E85002]">
                            Transaction: {msg.groundedTransactionId}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}

          {copilotLoading && (
            <div className="flex items-start">
              <div className="inline-flex items-center gap-2.5 rounded-2xl border border-[#D1D5DB] bg-[#F9F9F9] px-3.5 py-2.5 text-xs font-medium text-[#646464]">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E85002] [animation-delay:-0.24s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E85002] [animation-delay:-0.12s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#E85002]" />
                </span>
                <span>Analyzing metrics...</span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#D1D5DB] bg-[#F9F9F9] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Ask about F1, cutoff, or ZD00811..."
              className="flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2.5 text-[13px] text-[#111111] placeholder-[#A7A7A7] focus:border-[#E85002] focus:outline-none sm:py-2 sm:text-xs"
            />
            <button
              type="submit"
              disabled={!input.trim() || copilotLoading}
              className="inline-flex h-10 shrink-0 select-none items-center justify-center rounded-xl bg-[#E85002] px-3.5 text-white transition hover:bg-[#C10801] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9"
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
