"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Play,
  Trash2,
  UploadCloud,
} from "lucide-react";

import type { BatchUploadStatus, ScoredBatchEntry } from "@/lib/types";

export type UploadStatus = BatchUploadStatus;
export type UploadedCsvItem = ScoredBatchEntry;

interface FileUploadCardProps {
  files: UploadedCsvItem[];
  activeFileId: string | null;
  disabled?: boolean;
  onFilesAdded: (files: File[]) => void;
  onFileSelect: (id: string) => void;
  onFileRemove: (id: string) => void;
  onRunSampleBatch: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function FileUploadCard({
  files,
  activeFileId,
  disabled = false,
  onFilesAdded,
  onFileSelect,
  onFileRemove,
  onRunSampleBatch,
}: FileUploadCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleBrowseChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    if (picked.length > 0) {
      onFilesAdded(picked);
    }
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (disabled) return;
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      onFilesAdded(dropped);
    }
  };

  return (
    <div className="soc-card overflow-hidden">
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4D4D8] px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] text-[#E85002]">
            <UploadCloud className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#000000]">
              Upload Transaction Batch
            </h2>
            <p className="text-[11px] text-[#646464]">
              Accepts <span className="tabular-mono font-mono font-semibold text-[#111111]">.csv</span> files matching the 14 standard transaction schema columns
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onRunSampleBatch}
          className="soc-btn-primary inline-flex w-full shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold text-white transition active:scale-[0.98] disabled:opacity-50 sm:w-auto sm:py-1.5"
        >
          {disabled ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Scoring 25-Row Batch...
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-white" />
              Run 25-Row Sample Batch
            </>
          )}
        </button>
      </div>

      {/* Dropzone */}
      <div className="p-4 sm:p-5">
        <div
          role="button"
          tabIndex={0}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => !disabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !disabled) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer select-none flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition sm:px-6 sm:py-8 ${
            dragActive
              ? "border-[#E85002] bg-[#FFF3E8]/70"
              : "border-[#D4D4D8] bg-[#F9F9F9] hover:border-[#E85002] hover:bg-[#FFF3E8]/40"
          } ${disabled ? "pointer-events-none opacity-60" : ""}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            multiple
            onChange={handleBrowseChange}
            className="hidden"
          />

          <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#D4D4D8] bg-white shadow-xs">
            <FileSpreadsheet className="h-5 w-5 text-[#E85002]" />
          </div>

          <p className="mt-3 text-sm font-bold text-[#111111]">
            Drop your CSV file here, or{" "}
            <span className="text-[#E85002] underline decoration-[#E85002]/40 underline-offset-2">
              browse
            </span>
          </p>
          <p className="mt-1 text-xs text-[#646464]">
            Required: <span className="tabular-mono font-mono">transaction_id</span> + 13 raw transaction features
          </p>
        </div>

        {/* Uploaded / Scored Files List */}
        {files.length > 0 && (
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-bold tracking-wider text-[#646464] uppercase">
              <span className="whitespace-nowrap">Scoring Queue ({files.length})</span>
              <span className="hidden sm:inline">Click any completed batch to inspect</span>
              <span className="sm:hidden">Tap batch to inspect</span>
            </div>

            {files.map((item) => {
              const isSelected = item.id === activeFileId;
              const isUploading = item.status === "uploading";
              const isDone = item.status === "completed";
              const isErr = item.status === "error";

              return (
                <div
                  key={item.id}
                  onClick={() => isDone && onFileSelect(item.id)}
                  className={`rounded-xl border p-3 transition ${
                    isDone ? "cursor-pointer" : ""
                  } ${
                    isSelected
                      ? "border-[#F88F22] bg-[#FFF3E8]/45"
                      : isErr
                        ? "border-[#FBCFC2] bg-[#FFF1EC]/60"
                        : "border-[#D4D4D8] bg-[#F9F9F9] hover:border-[#D4D4D8]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                      <span className="tabular-mono inline-flex h-8 w-10 shrink-0 items-center justify-center rounded-lg border border-[#FFE3B3] bg-[#FFF3E8] text-[10px] font-extrabold text-[#E85002]">
                        CSV
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-bold text-[#111111]">
                            {item.file.name}
                          </span>
                          {isSelected && isDone && (
                            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#FFE3B3] bg-white px-2 py-0.5 text-[10px] font-bold text-[#E85002]">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="tabular-mono mt-0.5 flex flex-col gap-0.5 text-[11px] text-[#646464] sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5">
                          <span>{formatFileSize(item.file.size)}</span>
                          <span className="hidden sm:inline">•</span>
                          {isUploading && (
                            <span className="font-medium text-[#E85002]">
                              Scoring with ensemble...
                            </span>
                          )}
                          {isDone && (
                            <span className="font-semibold text-[#15803D]">
                              {item.summaryText || "Verified"}
                            </span>
                          )}
                          {isErr && (
                            <span className="font-semibold text-[#C10801]">
                              {item.errorText || "Validation failed"}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isUploading && (
                        <Loader2 className="h-4 w-4 animate-spin text-[#E85002]" />
                      )}
                      {isDone && (
                        <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                      )}
                      {isErr && (
                        <AlertTriangle className="h-4 w-4 text-[#C10801]" />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onFileRemove(item.id);
                        }}
                        aria-label={`Remove ${item.file.name}`}
                        className="select-none rounded-lg p-1 text-[#A7A7A7] transition hover:bg-white hover:text-[#C10801]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Smooth Progress Bar */}
                  <div className="mt-2.5 flex items-center gap-2.5">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EAECEF]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isDone
                            ? "bg-[#10B981]"
                            : isErr
                              ? "bg-[#C10801]"
                              : "sunset-gradient"
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                    <span className="tabular-mono w-9 text-right text-[10px] font-bold text-[#646464]">
                      {item.progress}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
