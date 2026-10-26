/**
 * XML 1.0 text escaping for feeds and sitemaps (security review PUB-05).
 *
 * The five predefined entities are not enough: XML 1.0 forbids most C0 control characters (everything below U+0020 except tab, line feed and
 * carriage return), U+FFFE / U+FFFF and unpaired surrogates, and a conforming parser REJECTS the whole document when one appears, even escaped.
 * A single scraped title with a stray control character (a form feed from a PDF, a NUL from a bad encoding) therefore made an entire Atom feed or
 * sitemap unparseable for every reader and for search engines. Such characters are replaced by a space (they carry no meaning in a title).
 */
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export const xmlText = (v: string): string => v.replace(INVALID_XML, " ");

export const xmlEscape = (v: string): string =>
  xmlText(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
