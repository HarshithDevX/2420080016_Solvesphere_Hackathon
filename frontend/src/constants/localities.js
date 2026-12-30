export const HYDERABAD_LOCALITIES = [
  { name: "Kukatpally", lat: 17.4849, lng: 78.4138 },
  { name: "Madhapur", lat: 17.4483, lng: 78.3915 },
  { name: "Miyapur", lat: 17.4968, lng: 78.3614 },
  { name: "Gachibowli", lat: 17.4401, lng: 78.3489 },
  { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
  { name: "Uppal", lat: 17.4018, lng: 78.5602 },
  { name: "Secunderabad", lat: 17.4399, lng: 78.4983 },
  { name: "Kondapur", lat: 17.46, lng: 78.3657 },
];

export const MATERIAL_META = {
  food_scraps: {
    label: "Food Scraps",
    teluguLabel: "ఆహార వ్యర్థాలు",
    shortCode: "F",
    factor: 1.9,
    defaultExpiryHours: 12,
    chartColor: "#15803D",
    description: "Kitchen peels, coffee grounds, bakery trimmings",
  },
  sawdust: {
    label: "Sawdust",
    teluguLabel: "రంపపు పొట్టు",
    shortCode: "S",
    factor: 0.8,
    defaultExpiryHours: 336,
    chartColor: "#B45309",
    description: "Untreated wood shavings, carpentry offcuts",
  },
  packaging: {
    label: "Packaging",
    teluguLabel: "అట్టపెట్టెలు",
    shortCode: "P",
    factor: 1.2,
    defaultExpiryHours: 168,
    chartColor: "#0F766E",
    description: "Flattened cartons, kraft wrap, reusable mailers",
  },
};

export const ROLE_META = {
  buyer: {
    role: "buyer",
    label: "Receiver",
    title: "Receiver",
    tagline: "Find affordable surplus materials nearby",
    portalTitle: "Receiver Portal",
    selfRegister: true,
    demoEmail: "buyer@ecoconnect.demo",
    demoSummary: "GreenGrow Urban Composters · Kukatpally",
    defaultSection: "marketplace",
  },
  supplier: {
    role: "supplier",
    label: "Supplier",
    title: "Supplier",
    tagline: "Sell or donate daily food scraps, sawdust & cartons",
    portalTitle: "Supplier Portal",
    selfRegister: true,
    demoEmail: "supplier@ecoconnect.demo",
    demoSummary: "Deccan Kitchen & Woodworks · Madhapur",
    defaultSection: "post",
  },
  agent: {
    role: "agent",
    label: "EV Agent",
    title: "EV Delivery Agent",
    tagline: "Collect assigned batches and verify OTP handovers",
    portalTitle: "EV Dispatch",
    selfRegister: false,
    demoEmail: "agent@ecoconnect.demo",
    demoSummary: "Ravi Kumar · EcoFleet EV Dispatch · Miyapur",
    defaultSection: "active",
  },
  admin: {
    role: "admin",
    label: "Administrator",
    title: "Administrator",
    tagline: "Oversee platform exchanges, escrow, users & impact",
    portalTitle: "Admin Portal",
    selfRegister: false,
    demoEmail: "admin@ecoconnect.demo",
    demoSummary: "Meera Nair · Hyderabad Operations",
    defaultSection: "overview",
  },
};

export function parseUtcDate(isoStr) {
  if (!isoStr || typeof isoStr !== "string") {
    return new Date(NaN);
  }
  const trimmed = isoStr.trim();
  const hasTimezone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  return new Date(hasTimezone ? trimmed : `${trimmed}Z`);
}

export function formatRelativeTime(isoStr) {
  const date = parseUtcDate(isoStr);
  if (Number.isNaN(date.getTime())) {
    return "Just now";
  }
  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSeconds < 15) return "Just now";
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export function formatInr(amount, decimals = 0) {
  return `₹${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function cleanPersonName(fullName) {
  if (!fullName) return "Partner";
  return fullName.split(" (")[0].split(" — ")[0];
}
