/** Static CSS gold coin shown when WebGL is unavailable (or while the canvas loads). */
export default function CoinFallback() {
  return (
    <div aria-hidden className="flex h-full w-full items-center justify-center">
      <div
        className="relative flex aspect-square w-[min(46%,260px)] items-center justify-center rounded-full"
        style={{
          background: "radial-gradient(circle at 32% 28%,#f7dc9a 0%,#d4a24c 38%,#a8792f 72%,#8a6122 100%)",
          boxShadow:
            "inset 0 0 0 6px #b98a3c, inset 0 0 0 9px #e6c27a, inset 0 -10px 24px rgba(90,60,15,.35), 0 24px 50px -18px rgba(140,100,30,.45)",
        }}
      >
        <span
          className="select-none text-[clamp(3rem,9vw,6rem)] font-semibold leading-none"
          style={{ color: "#b8873a", textShadow: "1px 1px 0 #f3d38e, -1px -1px 0 #8f6626" }}
        >
          A
        </span>
      </div>
    </div>
  );
}
