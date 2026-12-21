import Image from "next/image";

// The official VibeFlow artwork, untouched. LogoMark is the big
// gradient mark from the official brand sheet with the background
// removed (public/logo-mark.svg, transparent), the primary mark on
// light surfaces: sidebar, headers. The artwork itself is never
// redrawn or recolored.

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <Image
      src="/logo-mark.svg"
      alt=""
      width={Math.round(size * 1.65)}
      height={size}
      unoptimized
      aria-hidden="true"
      className="shrink-0"
    />
  );
}
