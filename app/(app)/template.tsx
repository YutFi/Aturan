/** A template (unlike a layout) is created fresh on every navigation, so each page eases in. */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  return <div className="anim-rise">{children}</div>;
}
