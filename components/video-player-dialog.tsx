"use client";

import { useRef } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Poster + play overlay that opens a modal video player. */
export function VideoPlayerDialog({
  src,
  poster,
  title,
  testId,
}: {
  src: string;
  poster: string;
  title: string;
  testId?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) videoRef.current?.pause();
      }}
    >
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid={testId ?? "video-play"}
          aria-label={`Play sample video: ${title}`}
          className="group relative block aspect-video w-full overflow-hidden bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {poster ? (
            <Image
              src={poster}
              alt=""
              fill
              sizes="(max-width: 640px) 100vw, 50vw"
              className="object-cover transition group-hover:scale-[1.02]"
            />
          ) : null}
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition group-hover:bg-black/35">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-primary shadow-lg transition group-hover:scale-110">
              <Play className="ml-0.5 h-6 w-6 fill-current" aria-hidden="true" />
            </span>
          </span>
          <span className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white">
            Sample video
          </span>
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl border-0 bg-black/95 p-0 sm:max-w-3xl">
        <DialogTitle className="sr-only">{`Video player: ${title}`}</DialogTitle>
        <video
          ref={videoRef}
          src={src}
          poster={poster || undefined}
          controls
          autoPlay
          playsInline
          preload="metadata"
          className="aspect-video w-full rounded-xl"
          data-testid="video-element"
        >
          Your browser does not support the video tag.
        </video>
      </DialogContent>
    </Dialog>
  );
}
