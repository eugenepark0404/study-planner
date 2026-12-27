/** Just enough of a browser to sign in: cookies, redirects and plain forms. */
type Cookie = { name: string; value: string; domain: string; hostOnly: boolean; path: string; secure: boolean };
export type Page = { url: string; status: number; body: string };

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

const attribute = (tag: string, name: string) => {
  const m = new RegExp(`[\\s"']${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? decode(m[1] ?? m[2] ?? m[3]) : null;
};

export type Form = { action: string; fields: Record<string, string> };
/** The forms on a page, with the values a browser would send. */
export function forms({ body, url }: Page): Form[] {
  return [...body.matchAll(/<form\b[^>]*>([^]*?)<\/form>/gi)].map((m) => {
    const fields: Record<string, string> = {};
    for (const [tag] of m[1].matchAll(/<input\b[^>]*>/gi)) {
      const name = attribute(tag, "name");
      const type = attribute(tag, "type")?.toLowerCase();
      if (!name || type === "submit" || type === "button" || type === "image") continue;
      if ((type === "checkbox" || type === "radio") && !/\schecked\b/i.test(tag)) continue;
      fields[name] = attribute(tag, "value") ?? "";
    }
    const action = attribute(m[0].slice(0, m[0].indexOf(">") + 1), "action");
    return { action: new URL(action ?? "", url).href, fields };
  });
}

export class Browser {
  private cookies: Cookie[];
  constructor(saved: Cookie[] = []) {
    this.cookies = saved;
  }
  save = () => this.cookies;

  private header(url: URL) {
    return this.cookies
      .filter(
        (c) =>
          (url.hostname === c.domain || (!c.hostOnly && url.hostname.endsWith(`.${c.domain}`))) &&
          (url.pathname === c.path || url.pathname.startsWith(c.path.endsWith("/") ? c.path : `${c.path}/`)) &&
          (!c.secure || url.protocol === "https:"),
      )
      .map((c) => `${c.name}=${c.value}`)
      .join("; ");
  }
  private keep(url: URL, lines: string[]) {
    for (const line of lines) {
      const [pair, ...rest] = line.split(";").map((s) => s.trim());
      const options = new Map(rest.map((o) => [o.split("=")[0].toLowerCase(), o.slice(o.indexOf("=") + 1)] as const));
      const at = pair.indexOf("=");
      const wanted = options.get("domain")?.replace(/^\./, "").toLowerCase();
      if (at < 1 || (wanted && url.hostname !== wanted && !url.hostname.endsWith(`.${wanted}`))) continue;
      const cookie: Cookie = {
        name: pair.slice(0, at),
        value: pair.slice(at + 1),
        domain: wanted ?? url.hostname,
        hostOnly: !wanted,
        path: options.get("path")?.startsWith("/") ? options.get("path")! : "/",
        secure: options.has("secure"),
      };
      this.cookies = this.cookies.filter((c) => !(c.name === cookie.name && c.domain === cookie.domain && c.path === cookie.path));
      const ended =
        Number(options.get("max-age") ?? 1) <= 0 || (!options.has("max-age") && options.has("expires") && Date.parse(options.get("expires")!) < Date.now());
      if (!ended) this.cookies.push(cookie);
    }
  }

  /** Sends a form, or JSON when given text. */
  async open(address: string, form?: Record<string, string> | string, from?: string): Promise<Page> {
    const { url, response } = await this.follow(address, form, from);
    return { url, status: response.status, body: await response.text() };
  }

  private async follow(address: string, form?: Record<string, string> | string, from?: string): Promise<{ url: string; response: Response }> {
    let url = new URL(address);
    let body = typeof form === "string" ? form : form && new URLSearchParams(form).toString();
    for (let hop = 0; hop < 15; hop++) {
      const response: Response = await fetch(url, {
        method: body === undefined ? "GET" : "POST",
        body,
        redirect: "manual",
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 study-planner",
          accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
          "accept-language": "ko-KR,ko;q=0.9",
          cookie: this.header(url),
          ...(from && { referer: from, origin: new URL(from).origin }),
          ...(body !== undefined && { "content-type": typeof form === "string" ? "application/json" : "application/x-www-form-urlencoded" }),
        },
        signal: AbortSignal.timeout(30_000),
      });
      this.keep(url, response.headers.getSetCookie());
      const next = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !next) return { url: url.href, response };
      await response.body?.cancel();
      const target = new URL(next, url);
      // Never let a redirect take the session off encryption.
      if (url.protocol === "https:" && target.protocol !== "https:") throw new Error("redirect to http");
      url = target;
      if (response.status !== 307 && response.status !== 308) body = undefined;
    }
    throw new Error("too many redirects");
  }
}
