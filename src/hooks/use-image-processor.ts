"use client";

import { useReducer, useCallback, useRef, useEffect } from "react";
import type { ImageItem, ProcessingSettings, ImageStatus, OutputFormat } from "@/types";
import { FORMAT_QUALITY_DEFAULTS, FORMAT_EXTENSIONS, MAX_CONCURRENT } from "@/lib/constants";
import {
  LocalProcessorUnavailableError,
  processImageInBrowser,
} from "@/lib/browser-image-processor";
import { getResponseError } from "@/lib/response-error";
import { toast } from "sonner";

function showErrorToast(filename: string, message: string) {
  const fullMessage = `Failed to process ${filename}: ${message}`;
  toast.error(fullMessage, {
    duration: Infinity,
    action: {
      label: "Copy",
      onClick: () => {
        navigator.clipboard.writeText(fullMessage);
        toast.success("Error copied to clipboard", { duration: 2000 });
      },
    },
  });
}

// State
interface State {
  images: ImageItem[];
  settings: ProcessingSettings;
  showDetails: boolean;
  isDropzoneCollapsed: boolean;
}

// Actions
type Action =
  | { type: "ADD_IMAGES"; items: ImageItem[] }
  | { type: "UPDATE_IMAGE"; id: string; updates: Partial<ImageItem> }
  | { type: "REMOVE_IMAGES"; ids: string[] }
  | { type: "CLEAR_ALL" }
  | { type: "TOGGLE_SELECT"; id: string }
  | { type: "SELECT_ALL" }
  | { type: "DESELECT_ALL" }
  | { type: "SET_SETTINGS"; settings: ProcessingSettings }
  | { type: "TOGGLE_DETAILS" }
  | { type: "SET_DROPZONE_COLLAPSED"; collapsed: boolean }
  | { type: "RESET_FOR_REPROCESS" };

const initialSettings: ProcessingSettings = {
  format: "jpeg",
  quality: FORMAT_QUALITY_DEFAULTS.jpeg,
  preset: "Custom",
};

const initialState: State = {
  images: [],
  settings: initialSettings,
  showDetails: false,
  isDropzoneCollapsed: false,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "ADD_IMAGES":
      return {
        ...state,
        images: [...state.images, ...action.items],
        isDropzoneCollapsed: true,
      };
    case "UPDATE_IMAGE":
      return {
        ...state,
        images: state.images.map((img) =>
          img.id === action.id ? { ...img, ...action.updates } : img
        ),
      };
    case "REMOVE_IMAGES":
      return {
        ...state,
        images: state.images.filter((img) => !action.ids.includes(img.id)),
      };
    case "CLEAR_ALL":
      return {
        ...state,
        images: [],
        isDropzoneCollapsed: false,
      };
    case "TOGGLE_SELECT":
      return {
        ...state,
        images: state.images.map((img) =>
          img.id === action.id ? { ...img, selected: !img.selected } : img
        ),
      };
    case "SELECT_ALL":
      return {
        ...state,
        images: state.images.map((img) => ({ ...img, selected: true })),
      };
    case "DESELECT_ALL":
      return {
        ...state,
        images: state.images.map((img) => ({ ...img, selected: false })),
      };
    case "SET_SETTINGS":
      return { ...state, settings: action.settings };
    case "TOGGLE_DETAILS":
      return { ...state, showDetails: !state.showDetails };
    case "SET_DROPZONE_COLLAPSED":
      return { ...state, isDropzoneCollapsed: action.collapsed };
    case "RESET_FOR_REPROCESS":
      return {
        ...state,
        images: state.images.map((img) => ({
          ...img,
          status: "pending" as ImageStatus,
          processedBlob: undefined,
          processedUrl: undefined,
          processedSize: undefined,
          processedWidth: undefined,
          processedHeight: undefined,
          processingTimeMs: undefined,
          outputFormat: undefined,
          error: undefined,
        })),
      };
    default:
      return state;
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2, 9);
}

function getOutputFilename(originalName: string, format: OutputFormat): string {
  const baseName = originalName.replace(/\.[^.]+$/, "");
  return baseName + FORMAT_EXTENSIONS[format];
}

export function useImageProcessor() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const abortControllerRef = useRef<AbortController | null>(null);
  const processingRef = useRef(false);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      state.images.forEach((img) => {
        URL.revokeObjectURL(img.previewUrl);
        if (img.processedUrl) URL.revokeObjectURL(img.processedUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const processImage = useCallback(
    async (item: ImageItem, settings: ProcessingSettings, signal: AbortSignal) => {
      dispatch({ type: "UPDATE_IMAGE", id: item.id, updates: { status: "processing" } });

      try {
        let blob: Blob;
        let processedWidth: number;
        let processedHeight: number;
        let processingTimeMs: number;

        try {
          const result = await processImageInBrowser(item.file, settings, signal);
          blob = result.blob;
          processedWidth = result.width;
          processedHeight = result.height;
          processingTimeMs = result.processingTimeMs;
        } catch (localError) {
          if (signal.aborted) return;

          // Older browsers without cross-origin isolation can still use the
          // server route for files that fit within their hosting platform.
          const localUnavailable = localError instanceof LocalProcessorUnavailableError;
          if (!localUnavailable) throw localError;

          const formData = new FormData();
          formData.append("file", item.file);
          formData.append("format", settings.format);
          formData.append("quality", settings.quality.toString());
          if (settings.maxWidth) formData.append("maxWidth", settings.maxWidth.toString());
          if (settings.maxHeight) formData.append("maxHeight", settings.maxHeight.toString());

          const response = await fetch("/api/process", {
            method: "POST",
            body: formData,
            signal,
          });

          if (!response.ok) throw new Error(await getResponseError(response));

          blob = await response.blob();
          processedWidth = parseInt(response.headers.get("X-Width") || "0", 10);
          processedHeight = parseInt(response.headers.get("X-Height") || "0", 10);
          processingTimeMs = parseInt(
            response.headers.get("X-Processing-Time-Ms") || "0",
            10
          );
        }

        if (signal.aborted) return;
        const processedUrl = URL.createObjectURL(blob);

        dispatch({
          type: "UPDATE_IMAGE",
          id: item.id,
          updates: {
            status: "done",
            processedBlob: blob,
            processedUrl,
            processedSize: blob.size,
            processedWidth,
            processedHeight,
            processingTimeMs,
            outputFormat: settings.format,
            filename: getOutputFilename(item.file.name, settings.format),
          },
        });
      } catch (error) {
        if (signal.aborted) return;
        const message = error instanceof Error ? error.message : "Processing failed";
        dispatch({
          type: "UPDATE_IMAGE",
          id: item.id,
          updates: { status: "error", error: message },
        });
        showErrorToast(item.file.name, message);
      }
    },
    []
  );

  const processAll = useCallback(
    async (images: ImageItem[], settings: ProcessingSettings) => {
      if (processingRef.current) return;
      processingRef.current = true;

      // Cancel any existing processing
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const pending = images.filter((img) => img.status === "pending");
      let index = 0;

      const processNext = async (): Promise<void> => {
        while (index < pending.length) {
          if (controller.signal.aborted) return;
          const currentIndex = index++;
          await processImage(pending[currentIndex], settings, controller.signal);
        }
      };

      // Run up to MAX_CONCURRENT workers
      const workers = Array.from({ length: Math.min(MAX_CONCURRENT, pending.length) }, () =>
        processNext()
      );

      try {
        await Promise.all(workers);
      } finally {
        // An older cancelled batch must not unlock or clear the controller
        // belonging to a newer reprocessing run.
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          processingRef.current = false;
        }
      }
    },
    [processImage]
  );

  const addFiles = useCallback(
    (files: File[]) => {
      const items: ImageItem[] = files.map((file) => ({
        id: generateId(),
        file,
        previewUrl: URL.createObjectURL(file),
        status: "pending" as ImageStatus,
        selected: false,
        originalSize: file.size,
        filename: file.name,
      }));

      dispatch({ type: "ADD_IMAGES", items });

      // Process the new items with current settings
      // We need to use a timeout so the state update propagates
      setTimeout(() => {
        processAll(items, state.settings);
      }, 0);
    },
    [processAll, state.settings]
  );

  const removeSelected = useCallback(() => {
    const selectedIds = state.images.filter((img) => img.selected).map((img) => img.id);
    // Cleanup URLs
    state.images
      .filter((img) => selectedIds.includes(img.id))
      .forEach((img) => {
        URL.revokeObjectURL(img.previewUrl);
        if (img.processedUrl) URL.revokeObjectURL(img.processedUrl);
      });
    dispatch({ type: "REMOVE_IMAGES", ids: selectedIds });
  }, [state.images]);

  const clearAll = useCallback(() => {
    // Cancel any in-flight requests
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    processingRef.current = false;
    // Cleanup URLs
    state.images.forEach((img) => {
      URL.revokeObjectURL(img.previewUrl);
      if (img.processedUrl) URL.revokeObjectURL(img.processedUrl);
    });
    dispatch({ type: "CLEAR_ALL" });
  }, [state.images]);

  const updateSettings = useCallback(
    (settings: ProcessingSettings) => {
      dispatch({ type: "SET_SETTINGS", settings });

      // If there are processed images, reprocess them with new settings
      if (state.images.length > 0) {
        // Cancel current processing
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
          abortControllerRef.current = null;
        }
        processingRef.current = false;

        // Cleanup old processed URLs
        state.images.forEach((img) => {
          if (img.processedUrl) URL.revokeObjectURL(img.processedUrl);
        });

        dispatch({ type: "RESET_FOR_REPROCESS" });

        // Reprocess with new settings
        setTimeout(() => {
          const resetImages = state.images.map((img) => ({
            ...img,
            status: "pending" as ImageStatus,
            processedBlob: undefined,
            processedUrl: undefined,
          }));
          processAll(resetImages, settings);
        }, 0);
      }
    },
    [state.images, processAll]
  );

  const toggleSelect = useCallback((id: string) => {
    dispatch({ type: "TOGGLE_SELECT", id });
  }, []);

  const toggleDetails = useCallback(() => {
    dispatch({ type: "TOGGLE_DETAILS" });
  }, []);

  const setDropzoneCollapsed = useCallback((collapsed: boolean) => {
    dispatch({ type: "SET_DROPZONE_COLLAPSED", collapsed });
  }, []);

  const isProcessing = state.images.some(
    (img) => img.status === "processing" || img.status === "pending"
  );

  const selectedCount = state.images.filter((img) => img.selected).length;
  const completedCount = state.images.filter((img) => img.status === "done").length;

  return {
    images: state.images,
    settings: state.settings,
    showDetails: state.showDetails,
    isDropzoneCollapsed: state.isDropzoneCollapsed,
    isProcessing,
    selectedCount,
    completedCount,
    addFiles,
    updateSettings,
    toggleSelect,
    removeSelected,
    clearAll,
    toggleDetails,
    setDropzoneCollapsed,
  };
}
