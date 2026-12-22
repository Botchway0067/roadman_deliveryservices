"use client";

import { Check } from "lucide-react";
import {
  TRACKING_STEPS,
  trackingStepIndex,
  type DeliveryTracking,
} from "@/lib/delivery";

export function TrackingTimeline({
  stage,
  tracking,
  compact = false,
}: {
  stage: string;
  tracking?: DeliveryTracking;
  compact?: boolean;
}) {
  const currentIndex = trackingStepIndex(stage);
  const delivered = stage === "delivered";
  const lastIndex = TRACKING_STEPS.length - 1;
  const progress = delivered ? 1 : Math.max(0, Math.min(1, currentIndex / lastIndex));

  return (
    <div className="tracking-timeline" data-stage={stage}>
      <div className="tracking-timeline-track" aria-hidden="true">
        <div
          className="tracking-timeline-fill"
          style={{ height: `${progress * 100}%` }}
        />
      </div>
      <ol className="tracking-timeline-steps">
        {TRACKING_STEPS.map((step, index) => {
          const complete = delivered ? true : index < currentIndex;
          const current = !delivered && index === currentIndex;
          const state = complete ? "complete" : current ? "current" : "upcoming";
          return (
            <li
              key={step.key}
              className={`tracking-timeline-step is-${state}`}
              aria-current={current ? "step" : undefined}
            >
              <span className={`tracking-timeline-dot is-${state}${current ? " tracking-pulse" : ""}`}>
                {complete ? (
                  <Check size={14} strokeWidth={3} aria-hidden="true" />
                ) : current ? (
                  <span className="tracking-timeline-dot-core" aria-hidden="true" />
                ) : null}
              </span>
              <span className="tracking-timeline-copy">
                <span className="tracking-timeline-label">{step.label}</span>
                {!compact ? <span className="tracking-timeline-hint">{step.hint}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {tracking?.active_delivery ? (
        <p className="tracking-timeline-note">
          {tracking.partner_location_fresh
            ? "Live updates are on while your delivery is active."
            : "Waiting for a fresh GPS signal from your partner; showing the last known position."}
        </p>
      ) : null}
    </div>
  );
}
