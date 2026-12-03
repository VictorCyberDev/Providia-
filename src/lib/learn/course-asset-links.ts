const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\(https:\/\/[^)\s]+\))/g;

const INLINE_WITH_ASSETS = new RegExp(INLINE.source.replace(/\)$/, "|\\[[^\\]]+\\]\\(\\/course-assets\\/[^)\\s]+\\))"), "g");

export function splitCourseInline(text: string, allowCourseAssets = false): string[] {
  return text.split(allowCourseAssets ? INLINE_WITH_ASSETS : INLINE);
}

/** Opt-in same-origin lesson download links. No traversal, encoding, query or fragment. */
export function courseAssetLink(markdown: string): { label: string; href: string } | null {
  const match = /^\[([^\]\r\n]+)\]\((\/course-assets\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)+[a-z0-9]+(?:-[a-z0-9]+)*\.(?:csv|md))\)$/.exec(markdown);
  return match ? { label: match[1]!, href: match[2]! } : null;
}
