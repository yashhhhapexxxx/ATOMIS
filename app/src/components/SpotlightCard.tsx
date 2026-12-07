import type { HTMLAttributes, PointerEvent } from "react";

type SpotlightCardProps = HTMLAttributes<HTMLDivElement>;

export default function SpotlightCard({ className = "", onPointerMove, ...props }: SpotlightCardProps) {
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--spot-x", `${event.clientX - box.left}px`);
    event.currentTarget.style.setProperty("--spot-y", `${event.clientY - box.top}px`);
    onPointerMove?.(event);
  };

  return <div {...props} onPointerMove={move} className={`card spotlight ${className}`} />;
}
