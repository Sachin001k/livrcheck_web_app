// Rough browser / OS / device type from a User-Agent string, for visitor
// stats. Good enough for "mobile vs desktop" and the top browsers.

export const BOT_RE =
  /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|quora link preview|whatsapp|telegrambot|preview|headless|lighthouse|pagespeed|gtmetrix|uptime|monitor|curl|wget|python-requests|axios|node-fetch|go-http-client|java\//i;

export interface UaInfo { device: "mobile" | "tablet" | "desktop"; browser: string; os: string }

export function parseUserAgent(ua: string): UaInfo {
  const tablet = /ipad|tablet|(android(?!.*mobile))|kindle|silk/i.test(ua);
  const mobile = !tablet && /mobi|iphone|ipod|android.*mobile|windows phone|opera mini/i.test(ua);
  const browser =
    /edg\//i.test(ua) ? "Edge"
    : /opr\/|opera/i.test(ua) ? "Opera"
    : /samsungbrowser/i.test(ua) ? "Samsung Internet"
    : /ucbrowser/i.test(ua) ? "UC Browser"
    : /firefox|fxios/i.test(ua) ? "Firefox"
    : /chrome|crios|chromium/i.test(ua) ? "Chrome"
    : /safari/i.test(ua) ? "Safari"
    : "Other";
  const os =
    /windows/i.test(ua) ? "Windows"
    : /iphone|ipad|ipod/i.test(ua) ? "iOS"
    : /android/i.test(ua) ? "Android"
    : /mac os x|macintosh/i.test(ua) ? "macOS"
    : /cros/i.test(ua) ? "ChromeOS"
    : /linux/i.test(ua) ? "Linux"
    : "Other";
  return { device: tablet ? "tablet" : mobile ? "mobile" : "desktop", browser, os };
}
