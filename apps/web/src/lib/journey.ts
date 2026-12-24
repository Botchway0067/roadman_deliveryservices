import type { DeliveryMode } from "./delivery";

export type JourneyTone = "pidgin" | "plain";

export const JOURNEY_TONE_STORAGE_KEY = "roadman-journey-tone";

type ModeAction = {
  pidgin: string;
  plain: string;
  noun: string;
  emoji: string;
};

const MODE_ACTION: Record<DeliveryMode, ModeAction> = {
  walk: { pidgin: "dey waka", plain: "is walking", noun: "walker", emoji: "🚶" },
  cycle: { pidgin: "dey cycle", plain: "is cycling", noun: "cyclist", emoji: "🚲" },
  moto: { pidgin: "dey ride", plain: "is riding", noun: "rider", emoji: "🛵" },
  drive: { pidgin: "dey drive", plain: "is driving", noun: "driver", emoji: "🚗" },
};

export function modeEmoji(mode?: DeliveryMode | null): string {
  return mode ? MODE_ACTION[mode].emoji : "🛵";
}

export function modeNoun(mode?: DeliveryMode | null): string {
  return mode ? MODE_ACTION[mode].noun : "rider";
}

function agentLabel(partnerName: string | null | undefined, mode?: DeliveryMode | null): string {
  const first = partnerName?.trim().split(/\s+/)[0];
  if (first) return first;
  const noun = modeNoun(mode);
  return noun.charAt(0).toUpperCase() + noun.slice(1);
}

export type JourneyCopy = {
  headline: string;
  subline: string;
  emoji: string;
};

export function journeyCopy({
  stage,
  tone,
  partnerName,
  mode,
}: {
  stage: string;
  tone: JourneyTone;
  partnerName?: string | null;
  mode?: DeliveryMode | null;
}): JourneyCopy {
  const plain = tone === "plain";
  const action = mode ? MODE_ACTION[mode] : MODE_ACTION.moto;
  const name = agentLabel(partnerName, mode);
  const rider = mode ? modeNoun(mode) : "rider";

  switch (stage) {
    case "placed":
      return {
        emoji: "🧾",
        headline: plain ? "Order placed!" : "Order don land!",
        subline: plain
          ? "We've received your order. The vendor will confirm shortly."
          : "We don receive am. Vendor go confirm sharp sharp.",
      };
    case "confirmed":
      return {
        emoji: "🙌",
        headline: plain ? "Vendor accepted!" : "Vendor don accept!",
        subline: plain
          ? "They're starting on your order now."
          : "Dem dey start your order now.",
      };
    case "preparing":
      return {
        emoji: "🔥",
        headline: plain ? "Packing your order!" : "Dem dey pack am!",
        subline: plain
          ? "The vendor is preparing your items. Sit tight."
          : "Your food dey on the fire. Sit tight.",
      };
    case "ready":
      return {
        emoji: "🛍️",
        headline: plain ? "Ready for pickup!" : "Ready for pickup!",
        subline: plain
          ? "The vendor has it ready and we're matching you with a rider."
          : "Vendor don pack am finish. We dey find rider for you.",
      };
    case "rider_assigned":
      return {
        emoji: action.emoji,
        headline: plain
          ? `${name} ${action.plain} to the vendor`
          : `${name} ${action.pidgin} come pick up`,
        subline: plain
          ? "Your order is ready and pickup is next."
          : "Your order dey ready, e go soon land.",
      };
    case "on_the_way":
      return {
        emoji: action.emoji,
        headline: plain
          ? `${name} ${action.plain} with your order`
          : `${name} ${action.pidgin} come with your order`,
        subline: plain
          ? "They're heading straight to you. Keep your phone nearby."
          : "E dey come straight to you. Keep your phone near.",
      };
    case "arriving":
      return {
        emoji: "📍",
        headline: plain ? `${name} is almost at your door!` : `${name} dey your corner!`,
        subline: plain
          ? "Get your delivery PIN ready for handover."
          : "Get your delivery PIN ready for handover.",
      };
    case "delivered":
      return {
        emoji: "🎉",
        headline: plain ? "Delivered!" : "E don reach!",
        subline: plain
          ? "Your order arrived safely. Enjoy!"
          : "Enjoy! Your order land safe and sound.",
      };
    case "cancelled":
      return {
        emoji: "🚫",
        headline: plain ? "Order cancelled" : "Order don cancel",
        subline: plain
          ? "This delivery won't continue. You can place a new order anytime."
          : "This delivery no go continue. You can place a new order anytime.",
      };
    default:
      return {
        emoji: "📦",
        headline: plain ? "Order confirmed" : "Order dey come",
        subline: plain
          ? `Your ${rider} will keep you posted here.`
          : `Your ${rider} go keep you posted here.`,
      };
  }
}

export function isJourneyMilestone(stage: string): boolean {
  return stage === "ready" || stage === "on_the_way" || stage === "arriving" || stage === "delivered";
}

export function formatJourneyDuration(
  createdAt: string | null | undefined,
  deliveredAt: string | null | undefined,
): string | null {
  if (!createdAt || !deliveredAt) return null;
  const start = new Date(createdAt).getTime();
  const end = new Date(deliveredAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  const minutes = Math.max(1, Math.round((end - start) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}
