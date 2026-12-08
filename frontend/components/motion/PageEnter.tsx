/** Wraps a route so its blocks slide up in turn each time it opens (the movement itself is in globals.css). */
export function PageEnter({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
