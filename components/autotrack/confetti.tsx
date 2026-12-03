const COLORS = ["#8b5cf6", "#c026d3", "#fbbf24", "#7dd3ae", "#f0abfc", "#60a5fa"];

/** A short burst of falling confetti. Hidden for people who prefer less motion (see globals.css). */
export function Confetti() {
  return (
    <div aria-hidden="true">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          className="at-confetti"
          style={{
            left: `${(i * 97) % 100}%`,
            background: COLORS[i % COLORS.length],
            "--d": `${(i % 9) * 0.12}s`,
            "--fall": `${2.4 + (i % 5) * 0.35}s`,
            "--spin": `${360 + (i % 4) * 180}deg`,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
}
