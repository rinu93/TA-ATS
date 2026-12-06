/**
 * Re-mounts on every careers navigation, so each page rises in with the
 * page-enter transition. Motion is skipped under prefers-reduced-motion.
 */
export default function CareersTemplate({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
