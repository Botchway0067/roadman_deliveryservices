const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMoney(pesewas: number | null | undefined): string {
  const value = (pesewas ?? 0) / 100;
  const fixed = Math.abs(value).toFixed(2);
  const [whole, fraction] = fixed.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${value < 0 ? '-' : ''}GH₵${grouped}.${fraction}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const hours = date.getHours();
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours >= 12 ? 'pm' : 'am';
  const year = date.getFullYear() === new Date().getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}${year}, ${displayHour}:${minutes}${suffix}`;
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return 'not yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'not yet';
  const diff = Date.now() - date.getTime();
  if (diff < 45 * 1000) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

export function humanize(value: string | null | undefined): string {
  if (!value) return '—';
  const words = value.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function statusLabel(value: string | null | undefined): string {
  if (!value) return 'Unknown';
  const labels: Record<string, string> = {
    placed: 'Order placed',
    paid: 'Paid',
    accepted: 'Accepted',
    preparing: 'Preparing',
    ready: 'Ready for pickup',
    rider_assigned: 'Rider assigned',
    picked_up: 'Picked up',
    delivered: 'Delivered',
    completed: 'Completed',
    cancelled: 'Cancelled',
    payment_failed: 'Payment failed',
    refunded: 'Refunded',
    disputed: 'Disputed',
    pending: 'Pending review',
    approved: 'Approved',
    rejected: 'Rejected',
    suspended: 'Suspended',
    offered: 'Offered',
    declined: 'Declined',
    expired: 'Expired',
    withdrawn: 'Withdrawn',
    not_started: 'Not started',
    searching: 'Finding a rider',
    assigned: 'Rider assigned',
  };
  return labels[value] ?? humanize(value);
}

export function roleLabel(role: string | null | undefined): string {
  if (!role) return 'Member';
  const labels: Record<string, string> = {
    customer: 'Customer',
    vendor: 'Vendor',
    rider: 'Delivery partner',
    admin: 'Administrator',
  };
  return labels[role] ?? humanize(role);
}

export function initials(name: string | null | undefined): string {
  if (!name) return 'R';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'R';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}

export function modeLabel(mode: string | null | undefined): string {
  const labels: Record<string, string> = {
    walk: 'Walk',
    cycle: 'Cycle',
    moto: 'Moto',
    drive: 'Drive',
  };
  return mode ? labels[mode] ?? humanize(mode) : 'No mode';
}

export function categoryLabel(category: string | null | undefined): string {
  const labels: Record<string, string> = {
    food: 'Food',
    pharmacy: 'Pharmacy',
    local_store: 'Local store',
    auto_care: 'Auto care',
  };
  return category ? labels[category] ?? humanize(category) : 'Marketplace';
}
