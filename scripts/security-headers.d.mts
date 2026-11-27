export const SECURITY_HEADERS: Readonly<Record<string, string>>;
export function securityHeadersMiddleware(
  req: unknown,
  res: { setHeader(name: string, value: string): unknown },
  next: () => void,
): void;
