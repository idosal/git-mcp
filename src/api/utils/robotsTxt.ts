import {
  cacheRobotsTxt,
  fetchUrlContent,
  getCachedRobotsTxt,
} from "./cache.js";
/**
 * Interface for robots.txt rule
 */
export interface RobotsRule {
  userAgent: string;
  disallow: string[];
  allow: string[];
}

/**
 * Parse robots.txt content into structured rules
 * @param content - The content of robots.txt
 * @returns Array of parsed rules
 */
function parseRobotsTxt(content: string): RobotsRule[] {
  const lines = content.split("\n");
  const rules: RobotsRule[] = [];

  // A group may name several user agents, all of them share its rules
  let group: RobotsRule[] = [];
  let groupHasRules = false;

  for (const line of lines) {
    // Drop comments, they may also follow a rule
    const trimmedLine = line.split("#")[0].trim();

    if (!trimmedLine) {
      continue;
    }

    // Split into directive and value
    const [directive, ...valueParts] = trimmedLine.split(":");
    const value = valueParts.join(":").trim();

    const directiveLower = directive.trim().toLowerCase();

    if (directiveLower === "user-agent" && value) {
      // A User-agent line after the rules starts a new group
      if (groupHasRules) {
        group = [];
        groupHasRules = false;
      }
      const rule = { userAgent: value, disallow: [], allow: [] };
      group.push(rule);
      rules.push(rule);
    } else if (directiveLower === "disallow" || directiveLower === "allow") {
      groupHasRules = true;
      // An empty value, as in "Disallow:", matches nothing
      if (value) {
        group.forEach((rule) => rule[directiveLower].push(value));
      }
    }
  }

  return rules;
}

/**
 * Check if a rule matches a path: "*" stands for any characters and a final
 * "$" for the end of the path
 * @param pattern - The path of an Allow or Disallow rule
 * @param path - The path to check
 * @returns boolean indicating if the rule applies to the path
 */
function matchesRule(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const [first, ...rest] = (anchored ? pattern.slice(0, -1) : pattern).split(
    "*",
  );

  if (!path.startsWith(first)) {
    return false;
  }

  let position = first.length;
  const last = rest.pop();
  for (const part of rest) {
    const index = path.indexOf(part, position);
    if (index === -1) {
      return false;
    }
    position = index + part.length;
  }

  if (last === undefined) {
    return !anchored || path.length === position;
  }
  return anchored
    ? path.endsWith(last) && path.length - last.length >= position
    : path.includes(last, position);
}

/**
 * Check if a path is allowed according to robots.txt rules. The longest
 * matching rule wins, and Allow wins a tie (RFC 9309, section 2.2.2)
 * @param rules - The parsed robots.txt rules
 * @param path - The path to check
 * @returns boolean indicating if access is allowed
 */
function isPathAllowed(rules: RobotsRule[], path: string): boolean {
  // Path should start with a slash
  if (!path.startsWith("/")) {
    path = "/" + path;
  }

  // First find the applicable rule set (for * or for our user agent)
  // We'll use * since we don't specify a specific user agent
  let applicableRules = rules.filter((rule) => rule.userAgent === "*");

  // If no wildcard rules, check if any rules apply at all
  if (applicableRules.length === 0) {
    applicableRules = rules.slice(0, 1); // Use the first rule as default
  }

  const longestMatch = (patterns: string[]) =>
    Math.max(
      -1,
      ...patterns
        .filter((pattern) => matchesRule(pattern, path))
        .map((pattern) => pattern.length),
    );

  return (
    longestMatch(applicableRules.flatMap((rule) => rule.allow)) >=
    longestMatch(applicableRules.flatMap((rule) => rule.disallow))
  );
}

/**
 * Check if a specific URL is allowed according to robots.txt rules
 * @param domain - The domain to check
 * @param path - The complete path to check including the file (should start with /)
 * @param env - Environment with Cloudflare bindings
 * @returns boolean indicating if access is allowed
 */
export async function checkRobotsTxt(
  domain: string,
  path: string,
  env: Env,
): Promise<boolean> {
  try {
    const cachedRules = await getCachedRobotsTxt(domain, env);

    if (cachedRules) {
      console.log(
        `Using cached robots.txt rules for ${domain} to check ${path}`,
      );
      return isPathAllowed(cachedRules, path);
    }

    // Fetch robots.txt if not in cache
    const robotsTxtUrl = `https://${domain}/robots.txt`;
    console.log(`Fetching robots.txt from ${robotsTxtUrl}`);
    const response = await fetch(robotsTxtUrl);

    // If robots.txt doesn't exist or can't be accessed, allow access by default
    if (!response.ok) {
      console.log(`No robots.txt found for ${domain} or couldn't be accessed`);
      // Cache empty rules for domains without robots.txt
      await cacheRobotsTxt(domain, [], env);
      return true;
    }

    const content = await response.text();
    const rules = parseRobotsTxt(content);

    // Cache the parsed rules in Upstash
    await cacheRobotsTxt(domain, rules, env);
    console.log(`Cached robots.txt rules for ${domain}`);

    return isPathAllowed(rules, path);
  } catch (error) {
    console.warn(`Error checking robots.txt for ${domain}:`, error);
    // In case of errors, allow access by default
    return true;
  }
}

/**
 * Safely fetch a file after checking robots.txt permissions
 * @param url - Complete URL to fetch
 * @param env - Environment with Cloudflare bindings
 * @returns File content or null if not allowed or not found
 */
export async function fetchFileWithRobotsTxtCheck(
  url: string,
  env: Env,
): Promise<{ content: string | null; blockedByRobots: boolean }> {
  try {
    const urlObj = new URL(url);
    // Create path from URL path + filename, rules may also name the query
    const path = urlObj.pathname + urlObj.search;

    // Check robots.txt before attempting to fetch
    const isAllowed = await checkRobotsTxt(urlObj.hostname, path, env);

    if (!isAllowed) {
      console.log(`Access to ${url} disallowed by robots.txt`);
      return { content: null, blockedByRobots: true };
    }

    // If allowed, use cached content or fetch
    const content = await fetchUrlContent({
      url,
      format: "text",
    });

    return {
      content: content,
      blockedByRobots: false,
    };
  } catch (error) {
    console.warn(`Error fetching ${url}: ${error}`);
    return { content: null, blockedByRobots: false };
  }
}
