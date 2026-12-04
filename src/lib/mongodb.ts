import mongoose from "mongoose";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  throw new Error("MONGODB_URI is not set");
}

const uri: string = MONGODB_URI;

const CONNECT_OPTIONS = {
  bufferCommands: false,
  serverSelectionTimeoutMS: 30000,
  // Keep the pool small: the storefront is served from the ISR/static cache and
  // every invocation reuses one connection.
  maxPoolSize: 10,
} as const;

const READY_TIMEOUT_MS = 30000;

let connectStarted = false;

/**
 * Starts the single connection attempt. The promise is deliberately never
 * awaited anywhere: Next.js `"use cache"` refuses to await a promise created
 * outside its own scope ("awaiting a promise created outside it"), which the
 * previous module-scoped connection promise triggered whenever several cached
 * functions raced on the first connect.
 */
function startConnect(): void {
  if (connectStarted) return;
  connectStarted = true;
  mongoose.connect(uri, CONNECT_OPTIONS).catch(() => {
    // Allow a later call to retry the connection.
    connectStarted = false;
  });
}

/**
 * Resolves once the driver handshake is complete. The promise is created per
 * call (inside the calling scope) and Mongoose's `asPromise()` resolves
 * immediately when already connected, so this never shares a foreign promise.
 * A timeout turns a lost connection attempt into a clear error instead of a
 * hang.
 */
function waitForConnected(): Promise<void> {
  const connection = mongoose.connection;
  if (connection.readyState === 1) return Promise.resolve();

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("MongoDB connection timed out.")), READY_TIMEOUT_MS);
  });

  const ready = connection.asPromise().then(() => undefined);
  return Promise.race([ready, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function connectToDatabase() {
  startConnect();
  await waitForConnected();
  return mongoose;
}