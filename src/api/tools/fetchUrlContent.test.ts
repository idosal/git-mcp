import { afterEach, describe, it, expect, vi } from "vitest";
import { fetchUrlContent } from "./commonTools";

describe("fetchUrlContent", () => {
  const fetchText = async (body: string) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/robots.txt")
          ? new Response("", { status: 404 })
          : new Response(body),
      ),
    );
    const env = {} as Env;
    const result = await fetchUrlContent({ url: "https://example.com/a", env });
    return result.content[0].text;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should keep Markdown that has HTML in a code sample", async () => {
    const markdown =
      '# Setup\n\nAdd the script:\n\n```html\n<body>\n  <script src="a.js"></script>\n</body>\n```\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n';
    expect(await fetchText(markdown)).toBe(markdown);
  });

  it("should keep a README that starts with an HTML block", async () => {
    const markdown =
      '<h1 align="center">Tool</h1>\n\nUse `<body class="dark">`.\n';
    expect(await fetchText(markdown)).toBe(markdown);
  });

  const page = "<h1>Prices</h1><p>A <b>saw</b></p>";

  it.each([
    [
      "a lowercase doctype and no body tag",
      `<!doctype html>\n<title>T</title>${page}`,
    ],
    [
      "an uppercase doctype",
      `<!DOCTYPE html><html><body>${page}</body></html>`,
    ],
    [
      "a comment before the doctype",
      `<!-- saved -->\n<!DOCTYPE html><html><body>${page}</body></html>`,
    ],
    ["no doctype", `\n<html><body>${page}</body></html>`],
  ])("should convert an HTML page with %s", async (_, html) => {
    const text = await fetchText(html);
    expect(text).toContain("# Prices");
    expect(text).toContain("A **saw**");
    expect(text).not.toContain("<h1>");
  });

  it("should not lose a page that the converter cannot read", async () => {
    const html = "<!DOCTYPE HTML><HTML><BODY><H1>Prices</H1></BODY></HTML>";
    expect(await fetchText(html)).toBe(html);
  });
});
