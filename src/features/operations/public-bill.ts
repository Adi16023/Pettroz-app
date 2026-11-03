export function publicBillLink(token?: string, configuredOrigin = process.env.EXPO_PUBLIC_WEB_URL): string {
  if (!configuredOrigin) throw new Error("Set EXPO_PUBLIC_WEB_URL to the deployed customer-facing web origin to share public bills.");
  let url: URL;
  try { url = new URL(configuredOrigin); }
  catch { throw new Error("EXPO_PUBLIC_WEB_URL must be a valid deployed web origin."); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash
    || /^(localhost|127(?:\.\d+){3}|\[::1\])$/i.test(url.hostname)) {
    throw new Error("EXPO_PUBLIC_WEB_URL must be an HTTPS web origin, not an API URL, path, or localhost.");
  }
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new Error("This bill has no valid public access token. Refresh the bill before sharing.");
  return `${url.origin}/bill/${token}`;
}
