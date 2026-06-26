"use client";

import { useCallback } from "react";
import { useDropzone } from "react-dropzone";
import { SUPPORTED_IMAGE_TYPES } from "@/lib/constants";
import { Upload } from "lucide-react";

interface DropZoneProps {
  onDrop: (files: File[]) => void;
  isProcessing: boolean;
  compact?: boolean;
}

export function DropZone({ onDrop, isProcessing, compact }: DropZoneProps) {
  const handleDrop = useCallback(
    (acceptedFiles: File[]) => {
      if (acceptedFiles.length > 0) {
        onDrop(acceptedFiles);
      }
    },
    [onDrop]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop: handleDrop,
    accept: SUPPORTED_IMAGE_TYPES,
    multiple: true,
    disabled: isProcessing,
  });

  return (
    <div
      {...getRootProps()}
      className={`
        flex flex-col items-center justify-center cursor-pointer
        border-2 border-dashed rounded-lg transition-all duration-200
        ${compact ? "min-h-[120px] py-6" : "min-h-[200px] flex-1 py-12"}
        ${isDragActive
          ? "border-pulp-accent bg-pulp-accent/5"
          : "border-pulp-border hover:border-pulp-border-hover hover:bg-white/[0.02]"
        }
        ${isProcessing ? "pointer-events-none" : ""}
      `}
      style={
        isProcessing
          ? { animation: "pulseBorder 1.6s ease-in-out infinite" }
          : undefined
      }
    >
      <input {...getInputProps()} />
      {isProcessing ? (
        <>
          <div className="w-6 h-6 border-2 border-pulp-border border-t-white rounded-full animate-spin mb-3" />
          <p className="text-pulp-text-secondary text-lg">Processing images...</p>
        </>
      ) : (
        <>
          <Upload className="w-8 h-8 text-pulp-text-muted mb-3" />
          <p className="text-pulp-text-secondary text-lg mb-1">
            {isDragActive
              ? "Drop images here"
              : "Drag & drop images here, or click to select"}
          </p>
          <p className="text-pulp-text-muted text-sm">
            Supports JPEG, PNG, WebP, AVIF, TIFF, GIF, HEIC, BMP
          </p>
        </>
      )}
    </div>
  );
}
