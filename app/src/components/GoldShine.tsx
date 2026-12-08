// Headline phrase. The design system forbids accenting one phrase of a headline, so this
// now renders plain text; kept as a component so existing pages don't change shape.
export default function GoldShine({ children }: { children: string }) {
  return <>{children}</>;
}
