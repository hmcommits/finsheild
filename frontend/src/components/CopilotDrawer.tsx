"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bot, Eraser, Send, Sparkles, Tag, X } from "lucide-react";
import { useSoc } from "./SocContext";

const STATIC_STARTER_PROMPTS = [
  "Why XGBoost + CatBoost + ExtraTrees?",
  "Why threshold 0.172 not 0.50?",
  "Explain top-risk ZD00811",
  "How do you win tie-breakers?",
];

function renderFormattedInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-bold text-[#000000]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="tabular-mono rounded bg-[#FFF3E8] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#C10801]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedReply({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-[#333333]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("* ") || trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#E85002]" />
              <span>{renderFormattedInline(trimmed.slice(2))}</span>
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
    health,
    backendOnline,
  } = useSoc();

  const starterPrompts = data
    ? [
        "Why XGBoost + CatBoost + ExtraTrees?",
        `Why threshold ${data.meta.chosen_threshold.toFixed(3)} not 0.50?`,
        "Explain top-risk ZD00811",
        "How do you win tie-breakers?",
      ]
    : STATIC_STARTER_PROMPTS;

  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [copilotMessages, copilotLoading, copilotOpen]);

  if (!copilotOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || copilotLoading) return;
    const text = input;
    setInput("");
    await sendCopilotMessage(text);
  };

  const providerBadge = backendOnline
    ? `${health?.llm_provider || "deterministic_fallback"} · ${
        health?.llm_model || "finsheild-grounded-rules-v1"
      }`
    : "backend offline";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs">
      <div
        className="fixed inset-0"
        onClick={() => setCopilotOpen(false)}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-[#EAECEF] bg-[#FFFFFF] shadow-2xl">
        {/* Header */}
        <div className="border-b border-[#EAECEF] px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] text-[#E85002]">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-[#000000]">
                  AI Fraud Analyst Copilot
                </h2>
                <div className="tabular-mono mt-0.5 flex items-center gap-1.5 text-[10px] text-[#646464]">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      backendOnline ? "bg-[#10B981]" : "bg-[#E85002]"
                    }`}
                  />
                  <span className="max-w-[165px] truncate sm:max-w-[230px]">
                    {providerBadge}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {copilotMessages.length > 0 && (
                <button
                  type="button"
                  onClick={clearCopilotChat}
                  title="Clear conversation"
                  className="rounded-lg border border-[#EAECEF] bg-[#F9F9F9] p-1.5 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#111111]"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setCopilotOpen(false)}
                className="rounded-lg border border-[#EAECEF] bg-[#F9F9F9] p-1.5 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#111111]"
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
                className="text-[11px] font-semibold text-[#E85002] hover:text-[#C10801]"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Starter Prompts */}
        <div className="border-b border-[#EAECEF] bg-[#F9F9F9] px-4 py-2.5 sm:px-5 sm:py-3">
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
                className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#333333] transition hover:border-[#F88F22] hover:bg-[#FFF3E8] hover:text-[#C10801] disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
          {copilotMessages.length === 0 ? (
            <div className="rounded-2xl border border-[#EAECEF] bg-[#F9F9F9] p-4 text-xs leading-relaxed text-[#646464]">
              <p className="font-bold text-[#000000]">
                Grounded to real FINSHEILD CV &amp; Test Artifacts
              </p>
              <p className="mt-1.5">
                Ask any modeling, threshold, tie-breaker, or transaction-level
                question (e.g.,{" "}
                <span className="tabular-mono font-semibold text-[#C10801]">
                  ZD00811
                </span>
                ). Responses pull exact numbers from{" "}
                <span className="tabular-mono font-mono text-[#111111]">
                  dashboard_data.json
                </span>
                .
              </p>
            </div>
          ) : (
            copilotMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[92%] break-words rounded-2xl px-3.5 py-2.5 ${
                    msg.role === "user"
                      ? "bg-[#141414] text-xs font-medium text-white shadow-sm"
                      : "border border-[#EAECEF] bg-[#F9F9F9] text-[#111111]"
                  }`}
                >
                  {msg.role === "user" ? (
                    <p className="text-xs">{msg.content}</p>
                  ) : (
                    <>
                      <FormattedReply content={msg.content} />
                      {(msg.provider || msg.groundedTransactionId) && (
                        <div className="tabular-mono mt-2 flex flex-wrap items-center gap-2 border-t border-[#EAECEF] pt-1.5 text-[10px] text-[#737373]">
                          {msg.provider && <span>{msg.provider}</span>}
                          {msg.groundedTransactionId && (
                            <span className="rounded-full bg-[#FFF3E8] px-2 py-0.5 font-semibold text-[#E85002]">
                              Grounded: {msg.groundedTransactionId}
                            </span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}

          {copilotLoading && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#EAECEF] bg-[#F9F9F9] px-3.5 py-2.5 text-xs text-[#646464]">
              <span className="h-2 w-2 animate-ping rounded-full bg-[#E85002]" />
              Analyzing model artifacts...
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={handleSubmit}
          className="border-t border-[#EAECEF] bg-[#F9F9F9] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about F1, cutoff, or ZD00811..."
              className="flex-1 rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-[13px] text-[#111111] placeholder-[#A7A7A7] focus:border-[#E85002] focus:outline-none sm:py-2 sm:text-xs"
            />
            <button
              type="submit"
              disabled={!input.trim() || copilotLoading}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[#E85002] px-3.5 text-white transition hover:bg-[#C10801] disabled:cursor-not-allowed disabled:opacity-40 sm:h-9"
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
