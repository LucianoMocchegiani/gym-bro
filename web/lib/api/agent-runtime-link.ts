/**
 * URL de la UI de Agent Runtime con la sesión del staff en el fragmento.
 * El fragmento no viaja al servidor ni en `Referer`; la UI lo limpia apenas lo lee.
 */
export function agentRuntimeSessionUrl(input: {
  baseUrl?: string;
  accessToken?: string | null;
  refreshToken?: string | null;
}): string | null {
  const base = input.baseUrl?.trim().replace(/\/$/, '');
  if (!base || !input.accessToken || !input.refreshToken) return null;
  const hash = new URLSearchParams({
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
  });
  return `${base}/#${hash}`;
}
