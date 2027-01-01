import { afterEach, describe, it, expect, vi } from "vitest";
import { fetchFileWithRobotsTxtCheck } from "./robotsTxt";

describe("fetchFileWithRobotsTxtCheck", () => {
  const isBlocked = async (robotsTxt: string, path: string) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async (url: string) =>
          new Response(url.endsWith("/robots.txt") ? robotsTxt : "page"),
      ),
    );
    const result = await fetchFileWithRobotsTxtCheck(
      `https://example.com${path}`,
      {} as Env,
    );
    expect(result.content).toBe(result.blockedByRobots ? null : "page");
    return result.blockedByRobots;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    // The longest match wins, Allow wins a tie
    ["Allow: /\nDisallow: /private/", "/private/a", true],
    ["Allow: /\nDisallow: /private/", "/open", false],
    ["Disallow: /private/\nAllow: /private/open/", "/private/open/a", false],
    ["Disallow: /private/\nAllow: /private/open/", "/private/a", true],
    ["Disallow: /a\nAllow: /a", "/a", false],
    ["Disallow: /", "/a", true],
    ["Disallow:", "/a", false],
    // A comment after the rule
    ["Disallow: /private/ # not for bots", "/private/a", true],
    // Wildcards
    ["Disallow: /*.pdf$", "/docs/a.pdf", true],
    ["Disallow: /*.pdf$", "/docs/a.pdf.html", false],
    ["Disallow: /*/drafts/", "/en/drafts/a", true],
    ["Disallow: /a*b*c", "/a-c-b", false],
    ["Disallow: /search?*q=", "/search?lang=en&q=a", true],
    ["Disallow: /a$", "/a", true],
    ["Disallow: /a$", "/ab", false],
  ])("should apply %j to %s", async (rules, path, blocked) => {
    expect(await isBlocked(`User-agent: *\n${rules}\n`, path)).toBe(blocked);
  });

  it("should give the rules of a group to every user agent in it", async () => {
    const robotsTxt =
      "User-agent: *\nUser-agent: ExampleBot\nDisallow: /private/\n";
    expect(await isBlocked(robotsTxt, "/private/a")).toBe(true);
  });

  it("should not mix the rules of different groups", async () => {
    const robotsTxt =
      "User-agent: ExampleBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private/\n";
    expect(await isBlocked(robotsTxt, "/a")).toBe(false);
    expect(await isBlocked(robotsTxt, "/private/a")).toBe(true);
  });

  it("should close a group with an empty Disallow", async () => {
    const robotsTxt =
      "User-agent: *\nDisallow:\nUser-agent: ExampleBot\nDisallow: /\n";
    expect(await isBlocked(robotsTxt, "/a")).toBe(false);
  });

  it("should combine the groups of the same user agent", async () => {
    const robotsTxt =
      "User-agent: *\nDisallow: /a/\n\nUser-agent: *\nDisallow: /b/\n";
    expect(await isBlocked(robotsTxt, "/a/1")).toBe(true);
    expect(await isBlocked(robotsTxt, "/b/1")).toBe(true);
  });
});
