"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Camera, CheckCircle2, Eye, ImageIcon, Loader2, Trash2, Upload, X } from "lucide-react";
import { attachProductPhotosAction, deleteProductPhotoAction, updateProductPriceAction } from "@/app/(admin)/admin/(dashboard)/inventory/actions";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import {
  ACCEPTED_IMAGE_TYPES,
  cameraErrorMessage,
  captureVideoFrame,
  prepareImage,
} from "@/lib/images/client-image";

export type PhotoBoardProduct = {
  id: string;
  name: string;
  spec: string;
  category: string;
  categorySlug: string;
  superSlug: string | null;
  price: number | null;
  priceLabel: string;
  imageUrl: string | null;
  photoCount: number;
  photos: Array<{ src: string; thumbSrc: string | null }>;
};

type Shot = { file: File; preview: string };

const MAX_BATCH = 4;

export default function ProductPhotoBoard({
  products,
  categories,
  initialCategory,
  initialQuery,
  initialNoImage,
  initialNoPrice,
}: {
  products: PhotoBoardProduct[];
  categories: Array<{ name: string; slug: string }>;
  initialCategory: string;
  initialQuery: string;
  initialNoImage: string;
  initialNoPrice: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // The rows live locally so a saved photo paints instantly; a server render
  // (filter navigation) hands back the authoritative list again.
  const [rows, setRows] = useState(products);
  const [category, setCategory] = useState(initialCategory);
  const [query, setQuery] = useState(initialQuery);
  const [noImage, setNoImage] = useState(initialNoImage);
  const [noPrice, setNoPrice] = useState(initialNoPrice);

  useEffect(() => {
    setRows(products);
  }, [products]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; message: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [cameraFor, setCameraFor] = useState<PhotoBoardProduct | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceValue, setEditingPriceValue] = useState<string>("");
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [savingPrice, setSavingPrice] = useState(false);
  const shotsRef = useRef<Shot[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Captured shots are object URLs; they are released as soon as they leave
  // the strip, when the modal closes, and when the board unmounts.
  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);

  useEffect(() => {
    return () => {
      shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview));
    };
  }, []);

  // The saved confirmation clears itself so the board stays calm.
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(null), 6000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  const dropShots = useCallback(() => {
    shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.preview));
    setShots([]);
  }, []);

  const removeShot = (shot: Shot) => {
    URL.revokeObjectURL(shot.preview);
    setShots((current) => current.filter((entry) => entry !== shot));
  };

  // ------------------------------------------------------------- filtering
  const syncUrl = useCallback(
    (next: { q: string; category: string; noImage: string; noPrice: string }) => {
      const params = new URLSearchParams();
      if (next.q.trim()) params.set("q", next.q.trim());
      if (next.category) params.set("category", next.category);
      if (next.noImage) params.set("noImage", next.noImage);
      if (next.noPrice) params.set("noPrice", next.noPrice);
      const url = `/admin/inventory${params.toString() ? `?${params.toString()}` : ""}`;
      if (url !== `/admin/inventory${searchParams.toString() ? `?${searchParams.toString()}` : ""}`) {
        router.replace(url, { scroll: false });
      }
    },
    [router, searchParams],
  );

  // Auto filter the moment a category (or search term) is picked — no submit
  // click: the list narrows instantly and the URL keeps the selection.
  const handleCategory = (value: string) => {
    setCategory(value);
    syncUrl({ q: query, category: value, noImage, noPrice });
  };

  const handleQuery = (value: string) => {
    setQuery(value);
    syncUrl({ q: value, category, noImage, noPrice });
  };

  const handleNoImageChange = (value: string) => {
    setNoImage(value);
    syncUrl({ q: query, category, noImage: value, noPrice });
  };

  const handleNoPriceChange = (value: string) => {
    setNoPrice(value);
    syncUrl({ q: query, category, noImage, noPrice: value });
  };

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (product) =>
        (needle ? product.name.toLowerCase().includes(needle) || product.spec.toLowerCase().includes(needle) : true),
    );
  }, [rows, query]);

  // ---------------------------------------------------------------- upload
  const attachFiles = useCallback(async (productId: string, files: File[]) => {
    if (!files.length) return;
    setBusyId(productId);
    setErrors((current) => ({ ...current, [productId]: "" }));
    try {
      const formData = new FormData();
      formData.set("productId", productId);
      files.forEach((file) => formData.append("files", file, file.name));
      const result = await attachProductPhotosAction(formData);
      if (!result.ok) {
        setErrors((current) => ({ ...current, [productId]: result.error }));
        return;
      }
      setSaved({
        id: productId,
        message: `${result.data.added} photo${result.data.added === 1 ? "" : "s"} saved to Cloudinary.`,
      });
      const warnings = result.data.errors.join(" ");
      setErrors((current) => ({ ...current, [productId]: warnings }));
      // Paint the new photos, count and thumbnail without a page refresh.
      setRows((current) =>
        current.map((row) =>
          row.id === productId
            ? {
                ...row,
                photoCount: result.data.photoCount,
                imageUrl: result.data.imageUrl || row.imageUrl,
                photos: result.data.photos,
              }
            : row,
        ),
      );
    } catch (error) {
      setErrors((current) => ({
        ...current,
        [productId]: error instanceof Error ? error.message : "The upload failed. Please try again.",
      }));
    } finally {
      setBusyId(null);
    }
  }, []);

  const handleFilesPicked = async (productId: string, files: File[]) => {
    if (!files.length) return;
    const prepared: File[] = [];
    const problems: string[] = [];
    const results = await Promise.allSettled(files.map((file) => prepareImage(file)));
    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        prepared.push(result.value);
      } else {
        const reason = result.reason instanceof Error ? result.reason.message : "could not be processed";
        problems.push(`${files[index].name || "Photo"}: ${reason}`);
      }
    });
    if (!prepared.length) {
      setErrors((current) => ({ ...current, [productId]: problems.join(" ") || "The photos could not be uploaded." }));
      return;
    }
    if (problems.length) setErrors((current) => ({ ...current, [productId]: problems.join(" ") }));
    await attachFiles(productId, prepared.slice(0, MAX_BATCH));
  };

  // ------------------------------------------------------------ view & delete
  const viewing = viewingId ? rows.find((row) => row.id === viewingId) ?? null : null;

  const deletePhoto = async (productId: string, url: string) => {
    setBusyId(productId);
    setDeletingUrl(url);
    setErrors((current) => ({ ...current, [productId]: "" }));
    try {
      const result = await deleteProductPhotoAction({ productId, url });
      if (!result.ok) {
        setErrors((current) => ({ ...current, [productId]: result.error }));
        return;
      }
      setSaved({ id: productId, message: "Photo deleted." });
      setRows((current) =>
        current.map((row) =>
          row.id === productId
            ? {
                ...row,
                photos: result.data.photos,
                photoCount: result.data.photoCount,
                imageUrl: result.data.imageUrl || null,
              }
            : row,
        ),
      );
    } catch (error) {
      setErrors((current) => ({
        ...current,
        [productId]: error instanceof Error ? error.message : "The photo could not be deleted.",
      }));
    } finally {
      setDeletingUrl(null);
      setBusyId(null);
    }
  };

  // ---------------------------------------------------------------- camera
  const openCamera = (product: PhotoBoardProduct) => {
    setSaved(null);
    setErrors((current) => ({ ...current, [product.id]: "" }));
    dropShots();
    setCameraReady(false);
    setCameraError(null);
    setCapturing(false);
    setCameraFor(product);
  };

  const closeCamera = () => {
    dropShots();
    setCameraFor(null);
  };

  useEffect(() => {
    if (!cameraFor) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const video = videoRef.current;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera capture is not supported in this browser. Use “Upload image” instead.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        // Radix mounts the dialog content one render after this effect runs,
        // so the preview node is resolved when the stream arrives.
        const node = video ?? videoRef.current;
        if (!node) {
          stream.getTracks().forEach((track) => track.stop());
          setCameraError("The camera preview could not start. Close and try again.");
          return;
        }
        node.srcObject = stream;
        void node.play().catch(() => undefined);
      } catch (error) {
        if (!cancelled) setCameraError(cameraErrorMessage(error));
      }
    };

    void start();

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [cameraFor]);

  const captureShot = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady || !video.videoWidth) return;
    if (shots.length >= MAX_BATCH) {
      setCameraError(`Save these ${MAX_BATCH} photos first, then capture more.`);
      return;
    }
    setCapturing(true);
    setCameraError(null);
    try {
      const file = await captureVideoFrame(video, `angle-${shots.length + 1}`);
      setShots((current) => [...current, { file, preview: URL.createObjectURL(file) }]);
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : "The photo could not be captured.");
    } finally {
      setCapturing(false);
    }
  };

  const attachShots = async () => {
    if (!cameraFor || !shots.length) return;
    setAttaching(true);
    setCameraError(null);
    try {
      await attachFiles(
        cameraFor.id,
        shots.map((shot, index) => new File([shot.file], `angle-${index + 1}.jpg`, { type: shot.file.type })),
      );
      closeCamera();
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : "The photos could not be saved.");
    } finally {
      setAttaching(false);
    }
  };

  const missingCount = rows.filter((product) => product.photoCount === 0).length;

  return (
    <div className="space-y-4">
      {/* How to shoot: white board, at least two angles. */}
      <section className="rounded-[8px] border border-brand/25 bg-brand/5 px-4 py-3">
        <h2 className="text-[13px] font-bold text-ink">Shooting guide</h2>
        <p className="mt-1 text-[12px] leading-5 text-admin-muted">
          Place each product on a <span className="font-semibold text-ink">white board</span> (plain white background, no
          shadows) and capture <span className="font-semibold text-ink">at least two photos from different angles</span> —
          one head-on and one from the side. Photos upload straight to Cloudinary and the first one becomes the product
          image, ready on the storefront.
        </p>
        {missingCount ? (
          <p className="mt-2 text-[12px] font-semibold text-brand-deep">
            {missingCount} product{missingCount === 1 ? "" : "s"} still waiting for a photo.
          </p>
        ) : null}
      </section>

      {/* Category filter — applies the instant it is picked. */}
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className="admin-label" htmlFor="photo-category">
            Category
          </label>
          <select
            id="photo-category"
            value={category}
            onChange={(event) => handleCategory(event.target.value)}
            className="admin-field w-[220px]"
          >
            <option value="">All categories</option>
            {categories.map((entry) => (
              <option key={entry.slug} value={entry.slug}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="admin-label" htmlFor="photo-search">
            Find product
          </label>
          <input
            id="photo-search"
            value={query}
            onChange={(event) => handleQuery(event.target.value)}
            className="admin-field w-[260px]"
            placeholder="Product name"
          />
        </div>
        <div>
          <label className="admin-label" htmlFor="photo-no-image">
            Images
          </label>
          <select
            id="photo-no-image"
            value={noImage}
            onChange={(event) => handleNoImageChange(event.target.value)}
            className="admin-field w-[160px]"
          >
            <option value="">All</option>
            <option value="1">Missing images</option>
          </select>
        </div>
        <div>
          <label className="admin-label" htmlFor="photo-no-price">
            Price
          </label>
          <select
            id="photo-no-price"
            value={noPrice}
            onChange={(event) => handleNoPriceChange(event.target.value)}
            className="admin-field w-[160px]"
          >
            <option value="">All</option>
            <option value="1">No price (0)</option>
          </select>
        </div>
        {category || query || noImage || noPrice ? (
          <button
            type="button"
            onClick={() => {
              setCategory("");
              setQuery("");
              setNoImage("");
              setNoPrice("");
              syncUrl({ q: "", category: "", noImage: "", noPrice: "" });
            }}
            className="inline-flex h-9 items-center rounded-[6px] border border-admin-line bg-white px-3 text-[13px] text-ink hover:bg-tile"
          >
            Clear
          </button>
        ) : null}
        <p className="ml-auto text-[12px] text-admin-muted">
          {visible.length} product{visible.length === 1 ? "" : "s"}
        </p>
      </div>

      {saved ? (
        <p className="flex items-center gap-2 rounded-[8px] border border-success/30 bg-success/5 px-4 py-2.5 text-[13px] text-success" role="status">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {saved.message}
        </p>
      ) : null}

      {/* One row per product: name, quick spec, upload/camera on the right. */}
      <div className="overflow-hidden rounded-[8px] border border-admin-line bg-white">
        {visible.length ? (
          <ul className="divide-y divide-admin-line">
            {visible.map((product) => {
              const busy = busyId === product.id;
              return (
                <li
                  key={product.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap"
                  data-product={product.id}
                >
                  <span className="relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-[6px] border border-admin-line bg-tile">
                    {product.imageUrl ? (
                      // A plain tag keeps legacy local/external image URLs
                      // out of the Cloudinary next/image loader's way.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center text-admin-muted">
                        <ImageIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-ink">{product.name}</span>
                      <span className="rounded-full bg-tile px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-admin-muted">
                        {product.category}
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="rounded-full bg-tile px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-admin-muted">
                          {product.priceLabel}
                        </span>
                        <button
                          type="button"
                          disabled={busy || savingPrice}
                          onClick={() => {
                            setEditingPriceId(product.id);
                            setEditingPriceValue(product.price == null ? "" : String(product.price));
                          }}
                          title="Edit price"
                          className="p-1 rounded-[4px] text-admin-muted hover:text-ink hover:bg-tile disabled:opacity-50"
                          aria-label={`Edit price for ${product.name}`}
                        >
                          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                        </button>
                      </span>
                      {product.photoCount === 0 ? (
                        <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-warning">
                          No photo
                        </span>
                      ) : (
                        <span className="rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-brand-deep">
                          {product.photoCount} photo{product.photoCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-admin-muted">
                      {product.spec || "No specification yet"}
                    </span>
                  </span>

                  <span className="ml-auto flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingId(product.id)}
                      title={product.photoCount ? `View the ${product.photoCount} photo${product.photoCount === 1 ? "" : "s"}` : "No photos yet"}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-admin-line bg-white px-3 text-[12px] font-medium text-ink hover:bg-tile"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      View images{product.photoCount ? ` (${product.photoCount})` : ""}
                    </button>
                    <input
                      ref={(node) => {
                        if (node) fileInputs.current.set(product.id, node);
                        else fileInputs.current.delete(product.id);
                      }}
                      type="file"
                      accept={ACCEPTED_IMAGE_TYPES}
                      multiple
                      className="sr-only"
                      aria-label={`Upload image for ${product.name}`}
                      onChange={(event) => {
                        const files = event.target.files ? Array.from(event.target.files) : [];
                        event.target.value = "";
                        void handleFilesPicked(product.id, files);
                      }}
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fileInputs.current.get(product.id)?.click()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-admin-line bg-white px-3 text-[12px] font-medium text-ink hover:bg-tile disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                      {busy ? "Uploading..." : "Upload image"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || attaching}
                      onClick={() => openCamera(product)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-navy px-3 text-[12px] font-medium text-white hover:bg-navy-deep disabled:opacity-50"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Take a photo
                    </button>
                  </span>

                  {errors[product.id] ? (
                    <span className="w-full text-[11px] leading-5 text-danger" role="alert">
                      {errors[product.id]}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-10 text-center text-[13px] text-admin-muted">
            No products match this filter. Pick another category or clear the search.
          </p>
        )}
      </div>

      {/* View the photos already on a product, with delete per photo. */}
      <Dialog.Root
        open={Boolean(viewing)}
        onOpenChange={(open) => {
          if (!open) setViewingId(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-navy-deep/60" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[min(760px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[8px] border border-admin-line bg-white">
            <div className="flex items-start justify-between gap-3 border-b border-admin-line px-5 py-4">
              <div>
                <Dialog.Title className="text-[15px] font-semibold text-ink">
                  {viewing ? `${viewing.name} — photos` : "Product photos"}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-[12px] text-admin-muted">
                  {viewing?.photoCount
                    ? "Delete any shot that is blurred or wrong. The first photo is the storefront image."
                    : "This product has no photos yet — capture one from the list."}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close photos"
                  className="rounded-[4px] p-1 text-admin-muted hover:bg-tile hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <div className="max-h-[60vh] overflow-y-auto p-5">
              {viewing && viewing.photos.length ? (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {viewing.photos.map((photo, index) => {
                    const isMain = photo.src === viewing.imageUrl;
                    return (
                      <li
                        key={photo.src}
                        className="group relative overflow-hidden rounded-[6px] border border-admin-line bg-tile"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={photo.thumbSrc || photo.src}
                          alt={`${viewing.name} — photo ${index + 1}`}
                          className="aspect-[4/3] w-full object-cover"
                          loading="lazy"
                        />
                        {isMain ? (
                          <span className="absolute left-2 top-2 rounded-full bg-brand/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-white">
                            Product image
                          </span>
                        ) : null}
                        <span className="absolute bottom-2 right-2">
                          <ConfirmDialog
                            title="Delete this photo?"
                            description={
                              isMain
                                ? "This is the product's main image. The next photo becomes the main image; with none left, the category image stands in."
                                : "The photo is removed from this product and deleted when nothing else uses it."
                            }
                            confirmLabel="Delete photo"
                            pending={deletingUrl === photo.src}
                            trigger={
                              <button
                                type="button"
                                disabled={deletingUrl === photo.src}
                                className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-danger/30 bg-white px-2.5 text-[12px] font-medium text-danger hover:bg-danger-pale disabled:opacity-50"
                              >
                                {deletingUrl === photo.src ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                                Delete
                              </button>
                            }
                            onConfirm={() => void deletePhoto(viewing.id, photo.src)}
                          />
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="py-10 text-center text-[13px] text-admin-muted">No photos on this product yet.</p>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Camera capture — take as many angles as the product needs. */}
      <Dialog.Root
        open={Boolean(cameraFor)}
        onOpenChange={(open) => {
          if (!open) closeCamera();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-navy-deep/60" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[min(720px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[8px] border border-admin-line bg-white">
            <div className="flex items-start justify-between gap-3 border-b border-admin-line px-5 py-4">
              <div>
                <Dialog.Title className="text-[15px] font-semibold text-ink">
                  {cameraFor ? `Photograph ${cameraFor.name}` : "Take a photo"}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-[12px] leading-5 text-admin-muted">
                  Keep the product on the white board. Capture the front, then turn it and capture a second angle — two
                  shots are better than one.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close camera"
                  onClick={closeCamera}
                  className="rounded-[4px] p-1 text-admin-muted hover:bg-tile hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <div className="bg-navy-deep p-3">
              <div className="relative aspect-video overflow-hidden rounded-[6px] bg-black">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  onCanPlay={() => setCameraReady(true)}
                  className="h-full w-full object-cover"
                  aria-label="Camera preview"
                />
                {!cameraReady && !cameraError ? (
                  <p className="absolute inset-0 flex items-center justify-center text-[12px] text-white/80">
                    Starting camera...
                  </p>
                ) : null}
                {cameraError ? (
                  <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[12px] leading-5 text-white">
                    {cameraError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-3 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void captureShot()}
                  disabled={!cameraReady || capturing || attaching || shots.length >= MAX_BATCH}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-navy px-4 text-[13px] font-medium text-white hover:bg-navy-deep disabled:opacity-50"
                >
                  {capturing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
                  {capturing ? "Capturing..." : `Capture angle ${shots.length + 1}`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = cameraFor?.id ?? "";
                    closeCamera();
                    window.setTimeout(() => fileInputs.current.get(id)?.click(), 60);
                  }}
                  disabled={attaching}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-admin-line bg-white px-4 text-[13px] font-medium text-ink hover:bg-tile disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  Upload instead
                </button>
                <button
                  type="button"
                  onClick={() => void attachShots()}
                  disabled={!shots.length || attaching || capturing}
                  className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-brand/40 bg-brand/10 px-4 text-[13px] font-semibold text-brand-deep hover:bg-brand/15 disabled:opacity-50"
                >
                  {attaching ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {attaching ? "Saving..." : shots.length ? `Save ${shots.length} photo${shots.length === 1 ? "" : "s"}` : "Capture a photo first"}
                </button>
              </div>

              {shots.length ? (
                <ul className="flex flex-wrap gap-2">
                  {shots.map((shot, index) => (
                    <li key={shot.preview} className="relative h-[64px] w-[80px] overflow-hidden rounded-[6px] border border-admin-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={shot.preview} alt={`Angle ${index + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        aria-label={`Remove angle ${index + 1}`}
                        onClick={() => removeShot(shot)}
                        className="absolute right-0.5 top-0.5 rounded-[4px] bg-navy-deep/70 p-0.5 text-white hover:bg-navy-deep"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[12px] text-admin-muted">
                  Nothing captured yet. The first photo you save becomes the product image; extra angles join its
                  gallery.
                </p>
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Edit Price Dialog */}
      <Dialog.Root
        open={Boolean(editingPriceId)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingPriceId(null);
            setEditingPriceValue("");
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[100] bg-navy-deep/60" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] w-[min(400px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[8px] border border-admin-line bg-white">
            <div className="flex items-start justify-between gap-3 border-b border-admin-line px-5 py-4">
              <div>
                <Dialog.Title className="text-[15px] font-semibold text-ink">Edit Price</Dialog.Title>
                <Dialog.Description className="mt-0.5 text-[12px] text-admin-muted">
                  Set the product price in RWF. Leave empty for &ldquo;Price on request&rdquo;.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button type="button" aria-label="Close" className="rounded-[4px] p-1 text-admin-muted hover:bg-tile hover:text-ink">
                  <X className="h-4 w-4" />
                </button>
              </Dialog.Close>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label htmlFor="edit-price" className="admin-label">Price (RWF)</label>
                <input
                  id="edit-price"
                  type="number"
                  min="0"
                  step="1"
                  value={editingPriceValue}
                  onChange={(e) => setEditingPriceValue(e.target.value)}
                  className="admin-field w-full"
                  placeholder="Leave empty for price on request"
                  autoFocus
                />
                <p className="mt-1 text-[11px] text-admin-muted">Enter the price in Rwandan Francs. Empty = &ldquo;Price on request&rdquo;.</p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-admin-line bg-white px-4 text-[13px] font-medium text-ink hover:bg-tile"
                  >
                    Cancel
                  </button>
                </Dialog.Close>
                <button
                  type="button"
                  disabled={savingPrice}
                  onClick={async () => {
                    const productId = editingPriceId;
                    if (!productId) return;
                    setSavingPrice(true);
                    try {
                      const priceValue = editingPriceValue === "" ? null : Number(editingPriceValue);
                      const result = await updateProductPriceAction({ productId, price: priceValue });
                      if (!result.ok) {
                        setErrors((current) => ({ ...current, [productId]: result.error }));
                        return;
                      }
                      // Update local state
                      setRows((current) =>
                        current.map((row) =>
                          row.id === productId
                            ? { ...row, price: result.data.price, priceLabel: result.data.priceLabel }
                            : row
                        ),
                      );
                      setSaved({
                        id: productId,
                        message: `Price updated to ${result.data.priceLabel}.`,
                      });
                      setEditingPriceId(null);
                      setEditingPriceValue("");
                    } catch (error) {
                      setErrors((current) => ({
                        ...current,
                        [productId]: error instanceof Error ? error.message : "Failed to update price.",
                      }));
                    } finally {
                      setSavingPrice(false);
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-brand/40 bg-brand/10 px-4 text-[13px] font-semibold text-brand-deep hover:bg-brand/15 disabled:opacity-50"
                >
                  {savingPrice ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {savingPrice ? "Saving..." : "Save Price"}
                </button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}