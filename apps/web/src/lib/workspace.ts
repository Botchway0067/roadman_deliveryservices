export function formatPesewas(value: number): string {
  return `GH₵${(value / 100).toFixed(2)}`;
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en-GH", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function statusLabel(value: string): string {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function errorMessage(error: unknown): string {
  if (!error || typeof error !== "object" || !("response" in error)) {
    return "Something went wrong. Please try again.";
  }
  const response = error.response;
  if (!response || typeof response !== "object" || !("data" in response)) {
    return "Something went wrong. Please try again.";
  }
  const detail = response.data && typeof response.data === "object" && "detail" in response.data
    ? response.data.detail
    : null;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    const first = detail[0];
    if (first && typeof first === "object" && "msg" in first && typeof first.msg === "string") {
      return first.msg;
    }
  }
  return "Something went wrong. Please try again.";
}
