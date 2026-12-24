"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Share2, Sparkles } from "lucide-react";
import {
  DELIVERY_MODES,
  formatDistanceKm,
  type DeliveryMode,
  type DeliveryTracking,
} from "@/lib/delivery";
import {
  JOURNEY_TONE_STORAGE_KEY,
  formatJourneyDuration,
  isJourneyMilestone,
  journeyCopy,
  modeEmoji,
  modeNoun,
  type JourneyTone,
} from "@/lib/journey";
import { haversineKm } from "@/lib/tracking-geo";
import { formatPesewas } from "@/lib/workspace";

const CONFETTI_PIECES = 12;
const TONE_CHANGE_EVENT = "roadman-journey-tone-change";

function subscribeTone(callback: () => void) {
  window.addEventListener(TONE_CHANGE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(TONE_CHANGE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function readTone(): JourneyTone {
  try {
    return window.localStorage.getItem(JOURNEY_TONE_STORAGE_KEY) === "plain" ? "plain" : "pidgin";
  } catch {
    return "pidgin";
  }
}

function serverTone(): JourneyTone {
  return "pidgin";
}

export function JourneyBanner({
  stage,
  tracking,
  deliveryMode,
}: {
  stage: string;
  tracking?: DeliveryTracking;
  deliveryMode?: DeliveryMode | null;
}) {
  const tone = useSyncExternalStore(subscribeTone, readTone, serverTone);

  const chooseTone = (next: JourneyTone) => {
    try {
      window.localStorage.setItem(JOURNEY_TONE_STORAGE_KEY, next);
      window.dispatchEvent(new Event(TONE_CHANGE_EVENT));
    } catch {
      // Ignore storage failures in private browsing.
    }
  };

  const mode = tracking?.partner_mode ?? deliveryMode ?? null;
  const copy = journeyCopy({
    stage,
    tone,
    partnerName: tracking?.partner_name,
    mode,
  });
  const showBurst = isJourneyMilestone(stage);

  return (
    <section className="journey-banner" data-stage={stage} aria-live="polite">
      {showBurst ? (
        <div className="journey-confetti" key={stage} aria-hidden="true">
          {Array.from({ length: CONFETTI_PIECES }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : null}
      <span className="journey-banner-orb" aria-hidden="true" />
      <div className="journey-banner-icon" aria-hidden="true">
        <span>{copy.emoji}</span>
      </div>
      <div className="journey-banner-copy">
        <span className="journey-banner-kicker">
          <span className="journey-banner-dot" aria-hidden="true" />
          RoadMan Live Journey
        </span>
        <h2>{copy.headline}</h2>
        <p>{copy.subline}</p>
      </div>
      <div className="journey-tone-toggle" role="group" aria-label="Status language">
        <button
          type="button"
          aria-pressed={tone === "pidgin"}
          className={tone === "pidgin" ? "is-active" : ""}
          onClick={() => chooseTone("pidgin")}
        >
          Pidgin
        </button>
        <button
          type="button"
          aria-pressed={tone === "plain"}
          className={tone === "plain" ? "is-active" : ""}
          onClick={() => chooseTone("plain")}
        >
          Plain
        </button>
      </div>
    </section>
  );
}

export type StoryOrder = {
  id: string;
  status: string;
  delivery_mode: DeliveryMode | null;
  total_pesewas: number;
  created_at: string | null;
  items: { product_name: string; quantity: number }[];
};

export function DeliveryStory({
  order,
  tracking,
}: {
  order: StoryOrder;
  tracking?: DeliveryTracking;
}) {
  const [copied, setCopied] = useState(false);
  const deliveredAt = tracking?.delivered_at ?? null;
  const mode = tracking?.partner_mode ?? tracking?.delivery_mode ?? order.delivery_mode;
  const modeLabel = mode ? DELIVERY_MODES[mode].label : "RoadMan delivery";
  const partnerName = tracking?.partner_name?.trim();
  const partner = partnerName || `your RoadMan ${modeNoun(mode)}`;
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const itemNames = order.items
    .map((item) => item.product_name)
    .slice(0, 2)
    .join(" + ");
  const duration = formatJourneyDuration(order.created_at, deliveredAt);
  const distance =
    tracking?.pickup_latitude != null &&
    tracking.pickup_longitude != null &&
    tracking.delivery_latitude != null &&
    tracking.delivery_longitude != null
      ? haversineKm(
          { latitude: tracking.pickup_latitude, longitude: tracking.pickup_longitude },
          { latitude: tracking.delivery_latitude, longitude: tracking.delivery_longitude },
        )
      : null;
  const distanceLabel = distance != null ? formatDistanceKm(distance) : null;

  const shareStory = async () => {
    const text = [
      `My RoadMan order #${order.id.slice(0, 8).toUpperCase()} is delivered!`,
      `${itemCount} item${itemCount === 1 ? "" : "s"}${duration ? ` · ${duration}` : ""} · ${modeLabel}`,
      `Delivered by ${partner}.`,
    ].join("\n");
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My RoadMan delivery story", text });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Clipboard can be unavailable on insecure origins; sharing is optional.
    }
  };

  return (
    <section className="journey-story" aria-labelledby="delivery-story-heading">
      <span className="journey-story-glow" aria-hidden="true" />
      <div className="journey-story-head">
        <span className="journey-story-badge">
          <Sparkles size={14} aria-hidden="true" /> Delivery story
        </span>
        <h2 id="delivery-story-heading">
          E don reach! <span aria-hidden="true">🎉</span>
        </h2>
        <p>
          Delivered by {partner} · {modeLabel}
        </p>
      </div>

      <dl className="journey-story-stats">
        <div>
          <dt>Items</dt>
          <dd>{itemCount}</dd>
          <small>{itemNames || "Order"}</small>
        </div>
        <div>
          <dt>Travel time</dt>
          <dd>{duration ?? "—"}</dd>
          <small>Order to doorstep</small>
        </div>
        <div>
          <dt>Distance</dt>
          <dd>{distanceLabel ?? "—"}</dd>
          <small>Pickup to drop-off</small>
        </div>
        <div>
          <dt>Handover</dt>
          <dd className="is-text">PIN verified</dd>
          <small>Total {formatPesewas(order.total_pesewas)}</small>
        </div>
      </dl>

      <div className="journey-story-footer">
        <span className="journey-story-stamp">
          <span aria-hidden="true">{modeEmoji(mode)}</span> RoadMan Fresh · Accra
        </span>
        <button type="button" className="journey-story-share" onClick={() => void shareStory()}>
          {copied ? (
            <>
              <Check size={15} aria-hidden="true" /> Copied!
            </>
          ) : (
            <>
              <Share2 size={15} aria-hidden="true" /> Share story
            </>
          )}
        </button>
      </div>
    </section>
  );
}
