/**
 * Optional LongMemory memory provider.
 *
 * LongMemory is an optional dependency: importing this module has no side
 * effects, and the package is only loaded when `createLongMemoryProvider` is
 * called. Runtime requirements when opting in:
 * - Node.js >= 20 (longmemory@2.1.6 is ESM-only)
 * - npm install longmemory@2.1.6 (or install it with the package manager used
 *   by the runtime that enables this provider; GitMCP declares it under
 *   optionalDependencies)
 *
 * In-memory setup:
 *   const provider = await createLongMemoryProvider();
 *   await provider.ingest({ user_id: "alice", text: "I prefer TypeScript" });
 *   const result = await provider.recall({ text: "What language?", mode: "strict" });
 *   await provider.close();
 *
 * Persistent setup:
 *   await createLongMemoryProvider({
 *     store: "sqlite",
 *     db_path: "./longmemory.db",
 *     tenant_id: "acme",
 *     user_id: "alice",
 *   });
 */

export interface LongMemoryIngestInput {
  user_id: string;
  text: string;
}

export interface LongMemoryRecallInput {
  text: string;
  mode?: "strict";
}

export interface LongMemoryProviderOptions {
  store?: "sqlite";
  db_path?: string;
  tenant_id?: string;
  user_id?: string;
}

export interface LongMemoryProvider {
  ingest(input: LongMemoryIngestInput): Promise<unknown>;
  recall(input: LongMemoryRecallInput): Promise<unknown>;
  close(): Promise<void>;
}

interface LongMemoryModule {
  createMemory(
    options?: LongMemoryProviderOptions,
  ): Promise<LongMemoryProvider>;
}

export async function createLongMemoryProvider(
  options: LongMemoryProviderOptions = {},
): Promise<LongMemoryProvider> {
  // @ts-ignore longmemory is optional and is only resolved when this provider is enabled.
  const longmemory = (await import("longmemory")) as LongMemoryModule;
  return longmemory.createMemory(options);
}
