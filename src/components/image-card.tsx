"use client";

import type { ImageItem } from "@/types";
import { formatFileSize, getCompressionRatio } from "@/lib/utils";
import { Download, Check, AlertTriangle, Copy } from "lucide-react";
import { toast } from "sonner";

interface ImageCardProps {
  image: ImageItem;
  showDetails: boolean;
  onToggleSelect: (id: string) => void;
  onDownload: (image: ImageItem) => void;
}

export function ImageCard({ image, showDetails, onToggleSelect, onDownload }: ImageCardProps) {
  const isDone = image.status === "done";
  const isError = image.status === "error";
  const isProcessing = image.status === "processing" || image.status === "pending";

  const handleClick = () => {
    if (isDone) {
      onDownload(image);
    }
  };

  const handleSelect = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggleSelect(image.id);
  };

  const handleCopyError = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (image.error) {
      navigator.clipboard.writeText(image.error);
      toast.success("Error copied to clipboard", { duration: 2000 });
    }
  };

  return (
    <div className="relative cursor-pointer group">
      {/* Image preview */}
      <div
        className="relative aspect-square rounded-lg overflow-hidden bg-pulp-surface"
        onClick={handleClick}
      >
        {isError ? (
          /* Error placeholder — no broken <img> */
          <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-4 bg-pulp-surface">
            <div className="w-10 h-10 rounded-full bg-pulp-error/10 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-pulp-error" />
            </div>
            <span className="text-xs text-pulp-text-muted text-center leading-relaxed line-clamp-3">
              {image.error || "Processing failed"}
            </span>
            <button
              onClick={handleCopyError}
              className="flex items-center gap-1.5 text-[11px] text-pulp-text-muted hover:text-white transition-colors mt-1"
            >
              <Copy className="w-3 h-3" />
              Copy error
            </button>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={image.processedUrl || image.previewUrl}
            alt={image.filename}
            className="w-full h-full object-cover"
          />
        )}

        {/* Selection circle */}
        <button
          onClick={handleSelect}
          className={`
            absolute top-2 right-2 w-6 h-6 rounded-full flex items-center justify-center z-20
            transition-all duration-150
            ${image.selected
              ? "bg-white border-2 border-black"
              : "bg-black/20 border-2 border-white/20 hover:border-white/60"
            }
          `}
        >
          {image.selected && <Check className="w-4 h-4 text-black" strokeWidth={3} />}
        </button>

        {/* Selection border */}
        {image.selected && (
          <div className="absolute inset-0 border-2 border-pulp-accent rounded-lg pointer-events-none z-10" />
        )}

        {/* Error border — subtle, not the old red overlay */}
        {isError && (
          <div className="absolute inset-0 border border-pulp-error/40 rounded-lg pointer-events-none z-10" />
        )}

        {/* Processing spinner */}
        {isProcessing && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-15">
            <div className="w-6 h-6 border-2 border-pulp-border border-t-white rounded-full animate-spin" />
          </div>
        )}

        {/* Hover overlay with stats (only for done/processing — error state already shows info) */}
        {!isError && (
          <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 p-4 text-center">
            {isDone && image.processedSize != null ? (
              <>
                <div className="text-xs font-semibold uppercase tracking-wide text-pulp-success mb-2">
                  Compressed
                </div>
                <div className="text-xs text-pulp-text-secondary mb-1">
                  {formatFileSize(image.originalSize)} → {formatFileSize(image.processedSize)}
                </div>
                <div className="text-sm font-semibold text-white">
                  {getCompressionRatio(image.originalSize, image.processedSize)} smaller
                </div>
                <Download className="w-5 h-5 text-white mt-2" />
              </>
            ) : (
              <div className="text-xs font-semibold uppercase tracking-wide text-pulp-accent">
                Processing...
              </div>
            )}
          </div>
        )}
      </div>

      {/* File info */}
      <div className="flex justify-between items-center mt-2">
        <span className="text-sm font-medium text-pulp-text-muted truncate flex-1">
          {image.filename}
        </span>
        {!showDetails && isDone && image.processedSize != null && (
          <span className="text-sm font-medium text-white ml-2 whitespace-nowrap">
            {getCompressionRatio(image.originalSize, image.processedSize)}
          </span>
        )}
        {isError && (
          <span className="text-xs font-medium text-pulp-error/70 ml-2">Failed</span>
        )}
      </div>

      {/* Detailed view */}
      {showDetails && isDone && image.processedSize != null && (
        <div className="mt-2 text-sm text-pulp-text-muted">
          <div className="flex justify-between py-1">
            <span>Original:</span>
            <span className="text-white">{formatFileSize(image.originalSize)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span>Compressed:</span>
            <span className="text-white">{formatFileSize(image.processedSize)}</span>
          </div>
          <div className="flex justify-between py-1">
            <span>Saved:</span>
            <span className="text-pulp-success">
              {getCompressionRatio(image.originalSize, image.processedSize)}
            </span>
          </div>
          <div className="flex justify-between py-1">
            <span>Format:</span>
            <span className="text-white">{image.outputFormat?.toUpperCase()}</span>
          </div>
          {image.processedWidth && image.processedHeight && (
            <div className="flex justify-between py-1">
              <span>Dimensions:</span>
              <span className="text-white">
                {image.processedWidth} x {image.processedHeight}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
