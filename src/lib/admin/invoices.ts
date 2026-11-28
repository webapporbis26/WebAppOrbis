// Invoices — MBWS Standard Invoice (Non-GST) data, storage and products.
// Mirrors the quotations lib: records live in browser localStorage (plain
// array, deliberately NOT the TTL useCollection), and the document follows
// the MBWS invoice sample PDF section by section.

import { addDaysISO, todayISO } from "./quotations";

export type InvoiceItem = {
  description: string;
  qty: number;
  rate: number;
  amount: number; // always qty × rate
};

export type InvoiceProduct = {
  id: string;
  name: string;
  rate: number;
};

export type Invoice = {
  id: string;
  number: string; // MBWS/INV/YYYY/NNN
  date: string; // yyyy-mm-dd
  dueDate: string; // yyyy-mm-dd
  paymentTerms: string;
  clientName: string;
  contactPerson: string;
  email: string;
  phone: string;
  address: string;
  items: InvoiceItem[];
  discount: number;
  amountInWords: string;
  accountName: string;
  bank: string;
  accountNo: string;
  ifsc: string;
  upiId: string;
  notes: string;
  status: "Draft" | "Sent" | "Paid";
  createdAt: string;
};

export const INVOICE_PAYMENT_TERMS = ["Due on receipt", "Net 7 days", "Net 15 days", "Net 30 days"];

const STORAGE_KEY = "wo_admin_invoices";
const PRODUCTS_KEY = "wo_admin_invoice_products";

export function invoiceSubtotal(inv: Pick<Invoice, "items">): number {
  return inv.items.reduce((s, it) => s + (Number(it.amount) || 0), 0);
}

export function invoiceTotal(inv: Pick<Invoice, "items" | "discount">): number {
  return Math.max(0, invoiceSubtotal(inv) - (Number(inv.discount) || 0));
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** Words for a number below 1000 (Indian grouping: hundreds, then tens/ones). */
function underThousand(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  if (h > 0) parts.push(`${ONES[h]} Hundred`);
  const rest = n % 100;
  if (rest >= 20) {
    parts.push(TENS[Math.floor(rest / 10)] + (rest % 10 ? ` ${ONES[rest % 10]}` : ""));
  } else if (rest > 0) {
    parts.push(ONES[rest]);
  }
  return parts.join(" ");
}

/** Words for a whole-rupee amount, Indian system (crore / lakh / thousand). */
function rupeesToWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  if (crore > 0) parts.push(`${underThousand(crore)} Crore`);
  if (lakh > 0) parts.push(`${underThousand(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${underThousand(thousand)} Thousand`);
  if (rest > 0) parts.push(underThousand(rest));
  return parts.join(" ");
}

/**
 * "Rupees Six Thousand only." — auto-filled Amount in Words for an invoice
 * total, Indian numbering with paise (e.g. 6000.50 → "Rupees Six Thousand
 * and Fifty Paise only.").
 */
export function inrAmountInWords(amount: number): string {
  const total = Math.max(0, Math.round((Number(amount) || 0) * 100) / 100);
  const rupees = Math.floor(total);
  const paise = Math.round((total - rupees) * 100);
  const words = `Rupees ${rupeesToWords(rupees)}`;
  return paise > 0 ? `${words} and ${rupeesToWords(paise)} Paise only.` : `${words} only.`;
}

function readStored<T>(key: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeStored<T>(key: string, list: T[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function nextNumber(list: Invoice[]): string {
  const year = new Date().getFullYear();
  return `MBWS/INV/${year}/${String(list.length + 1).padStart(3, "0")}`;
}

export function loadInvoices(): Invoice[] {
  return readStored<Invoice>(STORAGE_KEY);
}

export function saveInvoice(inv: Invoice): Invoice[] {
  const list = readStored<Invoice>(STORAGE_KEY);
  const idx = list.findIndex((x) => x.id === inv.id);
  const next =
    idx >= 0
      ? list.map((x) => (x.id === inv.id ? inv : x))
      : [{ ...inv, number: inv.number || nextNumber(list) }, ...list];
  writeStored(STORAGE_KEY, next);
  return next;
}

export function deleteInvoice(id: string): Invoice[] {
  const next = readStored<Invoice>(STORAGE_KEY).filter((x) => x.id !== id);
  writeStored(STORAGE_KEY, next);
  return next;
}

// Payment details repeat on every invoice — pre-fill them from the most
// recently saved invoice so they are entered once, not every time.
export function blankInvoice(): Invoice {
  const date = todayISO();
  const latest = readStored<Invoice>(STORAGE_KEY)[0];
  return {
    id: crypto.randomUUID(),
    number: "",
    date,
    dueDate: addDaysISO(date, 15),
    paymentTerms: INVOICE_PAYMENT_TERMS[0],
    clientName: "",
    contactPerson: "",
    email: "",
    phone: "",
    address: "",
    items: [],
    discount: 0,
    amountInWords: "",
    accountName: latest?.accountName ?? "",
    bank: latest?.bank ?? "",
    accountNo: latest?.accountNo ?? "",
    ifsc: latest?.ifsc ?? "",
    upiId: latest?.upiId ?? "",
    notes: "",
    status: "Draft",
    createdAt: new Date().toISOString(),
  };
}

// ---- Products (the dropdown source for invoice line items) ----

// Names only — rates are entered per business, never invented here.
function seedProducts(): InvoiceProduct[] {
  return [
    "Domain Registration",
    "Server Hosting",
    "SSL Certificate",
    "Business Email Setup",
    "Website Maintenance",
    "Website Development",
  ].map((name) => ({ id: crypto.randomUUID(), name, rate: 0 }));
}

export function loadProducts(): InvoiceProduct[] {
  const stored = readStored<InvoiceProduct>(PRODUCTS_KEY);
  if (stored.length > 0) return stored;
  const seeded = seedProducts();
  writeStored(PRODUCTS_KEY, seeded);
  return seeded;
}

export function saveProducts(list: InvoiceProduct[]): InvoiceProduct[] {
  writeStored(PRODUCTS_KEY, list);
  return list;
}
