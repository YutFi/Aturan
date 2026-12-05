import Image from "next/image";
import type { GuideImage } from "@/lib/autotrack-steps";

/** A real iPhone screenshot with the important part circled. The pictures are in public/guide. */
export function GuideShot({ image }: { image: GuideImage }) {
  return (
    <figure className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-black shadow-[var(--shadow-lg)]">
      <Image src={image.src} alt={image.alt} width={image.width} height={image.height} sizes="(min-width: 640px) 28rem, 100vw" className="block h-auto w-full" />
      {image.caption && <figcaption className="bg-surface-2 px-3 py-1.5 text-center text-xs font-medium text-muted">{image.caption}</figcaption>}
    </figure>
  );
}
