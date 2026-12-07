/**
 * Browser-side image preparation shared by every admin uploader (media
 * library image picker and the inventory photo portal).
 *
 * Only browser APIs are used, and only inside the functions, so the module is
 * safe to import from client components.
 */

export const MAX_IMAGE_DIMENSION = 1800;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export const ACCEPTED_IMAGE_TYPES = "image/jpeg,image/png,image/webp,image/gif";
export const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

type Drawable = {
  width: number;
  height: number;
  draw: (context: CanvasRenderingContext2D, width: number, height: number) => void;
  release: () => void;
};

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The image could not be processed."))),
      type,
      quality,
    );
  });
}

async function loadDrawable(file: File): Promise<Drawable> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (context, width, height) => context.drawImage(bitmap, 0, 0, width, height),
        release: () => bitmap.close(),
      };
    } catch {
      // Fall back to the browser's image decoder below.
    }
  }

  return new Promise<Drawable>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = document.createElement("img");
    image.onload = () => {
      resolve({
        width: image.naturalWidth,
        height: image.naturalHeight,
        draw: (context, width, height) => context.drawImage(image, 0, 0, width, height),
        release: () => URL.revokeObjectURL(url),
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The file could not be read as an image."));
    };
    image.src = url;
  });
}

async function compressImage(file: File): Promise<File> {
  const source = await loadDrawable(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The image could not be processed.");

    source.draw(context, width, height);
    const type = file.type === "image/png" ? "image/webp" : "image/jpeg";
    const blob = await canvasToBlob(canvas, type, type === "image/webp" ? 0.9 : 0.88);
    if (blob.size > MAX_IMAGE_BYTES) throw new Error("the image is larger than 5 MB even after resizing.");

    const extension = type === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "product-image";
    return new File([blob], `${baseName}.${extension}`, { type });
  } finally {
    source.release();
  }
}

/** Resizes/re-encodes oversized files and passes supported files through. */
export async function prepareImage(file: File): Promise<File> {
  if (file.type === "image/gif") {
    if (file.size <= MAX_IMAGE_BYTES) return file;
    throw new Error("GIF images must be 5 MB or smaller.");
  }
  if (SUPPORTED_IMAGE_TYPES.has(file.type) && file.size <= MAX_IMAGE_BYTES) return file;
  return compressImage(file);
}

/** Human-readable reason a camera could not be used. */
export function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") {
      return "Camera permission was denied. Allow camera access in your browser, then try again.";
    }
    if (error.name === "NotFoundError") return "No camera was found on this device.";
    if (error.name === "NotReadableError") return "The camera is in use by another application.";
  }
  return error instanceof Error ? error.message : "The camera could not be started.";
}

/** Grabs one frame from a video element as an image File. */
export async function captureVideoFrame(video: HTMLVideoElement, namePrefix: string): Promise<File> {
  if (!video.videoWidth) throw new Error("The camera is not ready yet.");
  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The photo could not be captured.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
  return new File([blob], `${namePrefix}-${Date.now()}.jpg`, { type: "image/jpeg" });
}