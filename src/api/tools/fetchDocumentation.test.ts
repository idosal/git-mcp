import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { fetchDocumentation } from "./commonTools";

describe("fetchDocumentation", () => {
  const fetchDocs = (files: Record<string, string>) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url in files
          ? new Response(files[url])
          : new Response("Not Found", { status: 404 }),
      ),
    );
    return fetchDocumentation({
      repoData: {
        owner: "myorg",
        repo: "myfork",
        urlType: "github",
        host: "gitmcp.io",
      },
      env: {} as CloudflareEnvironment,
      ctx: { waitUntil: vi.fn() },
    });
  };
  const api = "https://api.github.com/repos/myorg/myfork";
  const raw = "https://raw.githubusercontent.com/myorg/myfork/trunk";
  const notIndexed = JSON.stringify({ total_count: 0, items: [] });
  const search = "https://api.github.com/search/code?q=filename";

  beforeEach(() => {
    // Do not wait between the requests
    vi.stubGlobal("setTimeout", (callback: () => void) =>
      queueMicrotask(callback),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should find the README of a repository that code search does not index", async () => {
    const result = await fetchDocs({
      [api]: JSON.stringify({ default_branch: "trunk" }),
      [`${search}:llms.txt+repo:myorg/myfork`]: notIndexed,
      [`${search}:README+path:/+repo:myorg/myfork`]: notIndexed,
      [`${api}/readme`]: JSON.stringify({ path: "docs/README.rst" }),
      [`${raw}/docs/README.rst`]: "My fork\n=======",
    });
    expect(result.content[0].text).toBe("My fork\n=======");
    expect(result.fileUsed).toBe("README.rst");
  });

  it("should prefer llms.txt to the README", async () => {
    const result = await fetchDocs({
      [api]: JSON.stringify({ default_branch: "trunk" }),
      [`${raw}/llms.txt`]: "# For agents",
      [`${api}/readme`]: JSON.stringify({ path: "README.md" }),
      [`${raw}/README.md`]: "# For people",
    });
    expect(result.content[0].text).toBe("# For agents");
  });

  it("should say so if there is no documentation", async () => {
    const result = await fetchDocs({});
    expect(result.content[0].text).toBe("No documentation found.");
  });
});
