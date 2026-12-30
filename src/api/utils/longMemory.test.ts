import { afterEach, describe, expect, it } from "vitest";
import {
  createLongMemoryProvider,
  type LongMemoryProvider,
} from "./longMemory.js";

describe("LongMemory provider", () => {
  let provider: LongMemoryProvider | undefined;

  afterEach(async () => {
    await provider?.close();
    provider = undefined;
  });

  it("ingests and recalls evidence with the installed longmemory package", async () => {
    provider = await createLongMemoryProvider();

    await provider.ingest({
      user_id: "alice",
      text: "I prefer TypeScript",
    });

    const result = await provider.recall({
      text: "What language?",
      mode: "strict",
    });

    expect(result).toBeTruthy();
    expect(typeof result).toBe("object");
  });
});
