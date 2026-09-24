/** Re-mounts on every in-app navigation: a quick CSS fade + 4px settle (off the main thread). */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="pv-route">{children}</div>;
}
