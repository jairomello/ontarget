import type { Context } from "hono";

/**
 * Public origin for links and secure cookies behind a TLS-terminating proxy.
 * Local development falls back to the incoming request origin.
 */
export function publicOrigin(c: Context): string {
  const configured = process.env.PUBLIC_URL;
  return configured ? new URL(configured).origin : new URL(c.req.url).origin;
}
