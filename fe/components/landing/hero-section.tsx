"use client";

import { useEffect, useRef } from "react";
import { Icon } from "@/components/icons";
import { SmartLink } from "@/components/smart-link";
import type { HomepageContent, HomepageVideo } from "@/lib/homepage-api";

export function HeroSection({
  onPlayVideo,
  content,
  photoUrl,
  videos = [],
}: {
  onPlayVideo?: () => void;
  content: HomepageContent["hero"];
  photoUrl?: string | null;
  videos?: HomepageVideo[];
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const playableVideos = videos.filter((item) => Boolean(item.video?.url));
  const featuredVideo = playableVideos[0] ?? null;
  const featuredMedia = featuredVideo?.video ?? null;

  useEffect(() => {
    if (!featuredMedia?.url) return;
    videoRef.current?.play().catch(() => {});
  }, [featuredMedia?.url]);

  return (
    <section aria-labelledby="hero-title" className="lp-hero">
      <div className="lp-wrap lp-hero-grid">
        <div className="lp-hero-copy">
          <span className="lp-eyebrow">{content.eyebrow}</span>
          <h1 id="hero-title">
            <span>{content.titleLine1}</span>
            {content.titleLine2 ? <span className="lp-hero-accent">{content.titleLine2}</span> : null}
          </h1>
          <p>{content.description}</p>
          <div className="lp-hero-actions">
            <SmartLink className="lp-btn lp-btn-primary" href={content.primaryHref}>
              {content.primaryLabel} <Icon name="arrow" size={16} />
            </SmartLink>
            <SmartLink className="lp-link lp-link-quiet" href={content.secondaryHref}>
              {content.secondaryLabel}
            </SmartLink>
          </div>
        </div>

        <figure className="lp-hero-media">
          <div
            className={`lp-hero-photo${photoUrl && !featuredMedia ? " has-photo" : ""}${
              featuredMedia ? " has-video" : ""
            }`}
            style={photoUrl && !featuredMedia ? { backgroundImage: `url("${photoUrl}")` } : undefined}
          >
            {featuredMedia ? (
              <video
                ref={videoRef}
                aria-label={featuredVideo?.title ?? "Video kampus Universitas LIA"}
                autoPlay
                className="lp-hero-video"
                controls
                loop
                muted
                playsInline
                poster={featuredMedia.thumbnailUrl ?? undefined}
                preload="auto"
                src={featuredMedia.url}
              />
            ) : null}
          </div>
          {content.caption || content.imageNote || (playableVideos.length > 1 && onPlayVideo) ? (
            <figcaption>
              <span>{content.caption}</span>
              <span className="lp-hero-meta-right">
                {playableVideos.length > 1 && onPlayVideo ? (
                  <button
                    className="lp-hero-more-videos"
                    onClick={onPlayVideo}
                    type="button"
                  >
                    Lihat semua video ({playableVideos.length})
                  </button>
                ) : null}
                {content.imageNote ? <span className="lp-hero-note">{content.imageNote}</span> : null}
              </span>
            </figcaption>
          ) : null}
        </figure>
      </div>
    </section>
  );
}
