/** Browser mutation CSRF/origin guard for cookie-setting auth endpoints. */
export function isSameOriginMutation(req: Request): boolean {
  let target: string;
  try {
    target = new URL(req.url).origin;
  } catch {
    return false;
  }

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).origin === target;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin === target;
    } catch {
      return false;
    }
  }

  return false;
}
