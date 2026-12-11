"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Heart, X } from "lucide-react";
import { v4 as uuidv4 } from "uuid";

import { MarketplaceLayout } from "../../../components/pages/marketplace/MarketplaceLayout";

const API_BASE =
  "https://staging-api.usebridgee.com/escrow-service/api/v1/partner";
const API_KEY = "<your staging key>"; // demo only
const FEE_PER_SELLER = 10;

const BUYER = {
  externalId: "b_88",
  name: "Toluwalase",
  email: "toluwalase@example.com",
  phone: "08030000001",
};

// Demo: hardcoded wishlist across 5 vendors
const DEMO_PRODUCTS = [
  { id: "laptop", name: "MacBook Pro 14-inch Laptop", vendor: "TechHub", price: 1800000, keyword: "laptop" },
  { id: "headphones", name: "Wireless Noise-Cancelling Headphones", vendor: "TeeGadgets", price: 120000, keyword: "headphones" },
  { id: "speaker", name: "Bluetooth Speaker", vendor: "TeeGadgets", price: 85000, keyword: "speaker" },
  { id: "watch", name: "Smart Watch Series 8", vendor: "WristWorld", price: 150000, keyword: "smartwatch" },
  { id: "sneakers", name: "Running Sneakers", vendor: "SoleStreet", price: 60000, keyword: "sneakers" },
  { id: "handbag", name: "Leather Handbag", vendor: "Urban Threads", price: 40000, keyword: "handbag" },
];

type Product = (typeof DEMO_PRODUCTS)[number];

type EscrowStatus =
  | "AwaitingPayment"
  | "Confirmed"
  | "Delivered"
  | "Completed"
  | "PayoutFailed"
  | "Cancelled";

const STATUS_LABELS: Record<EscrowStatus, string> = {
  AwaitingPayment: "Awaiting Payment",
  Confirmed: "Confirmed",
  Delivered: "Delivered",
  Completed: "Completed",
  PayoutFailed: "Payout Failed",
  Cancelled: "Cancelled",
};

const STATUS_STYLES: Record<EscrowStatus, string> = {
  AwaitingPayment: "bg-amber-50 text-amber-700",
  Confirmed: "bg-sky-50 text-sky-700",
  Delivered: "bg-indigo-50 text-indigo-700",
  Completed: "bg-emerald-50 text-emerald-700",
  PayoutFailed: "bg-rose-50 text-rose-600",
  Cancelled: "bg-rose-50 text-rose-600",
};

const naira = (value: number) =>
  `₦${value.toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;

const ICONS: Record<string, string> = {
  laptop: "💻",
  headphones: "🎧",
  speaker: "🔊",
  smartwatch: "⌚",
  sneakers: "👟",
  handbag: "👜",
};

// Inline SVG: always renders, no network or next.config needed.
const productImage = (p: Product) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="266" height="184">
      <rect width="100%" height="100%" fill="#f5e6ef"/>
      <text x="50%" y="50%" font-size="72" text-anchor="middle" dominant-baseline="central">${ICONS[p.keyword] ?? "🛍️"}</text>
    </svg>`,
  )}`;

// Demo: every vendor uses the same staging test account.
const sellerFor = (vendor: string) => ({
  name: vendor,
  email: `${vendor.toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`,
  bankCode: "035",
  accountNumber: "0123456789",
});

const toItems = (list: Product[]) =>
  list.map((p) => ({ name: p.name, quantity: 1, unitPrice: p.price }));

async function bridge(path: string, method = "GET", body?: unknown) {
  const res = await fetch(`${API_BASE}/${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": API_KEY,
      "Idempotency-Key": uuidv4(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!json.isSuccess || !json.data) throw new Error(json.message);
  return json.data;
}

function StatusPill({ status }: { status: EscrowStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export default function WishlistPage() {
  const [items, setItems] = useState<Product[]>(DEMO_PRODUCTS);
  const [purchase, setPurchase] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const byVendor = new Map<string, Product[]>();
  items.forEach((p) =>
    byVendor.set(p.vendor, [...(byVendor.get(p.vendor) ?? []), p]),
  );
  const vendors = [...byVendor];

  const subtotal = items.reduce((sum, p) => sum + p.price, 0);
  const total = subtotal + vendors.length * FEE_PER_SELLER;

  const copyValue = async (value: string, key: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const checkout = async () => {
    setError(null);
    setBusy(true);

    const partnerReference = `ORD-${Date.now()}`;
    const base = {
      partnerReference,
      buyer: BUYER,
      description: `Wishlist checkout (${items.length} items)`,
      metadata: { channel: "web" },
    };

    // One vendor: same request as before. Several: "sellers" array.
    const payload =
      vendors.length === 1
        ? {
            ...base,
            seller: sellerFor(vendors[0][0]),
            items: toItems(vendors[0][1]),
            feeAmount: FEE_PER_SELLER,
          }
        : {
            ...base,
            sellers: vendors.map(([vendor, list], i) => ({
              reference: `${partnerReference}-${String.fromCharCode(65 + i)}`,
              seller: sellerFor(vendor),
              items: toItems(list),
              feeAmount: FEE_PER_SELLER,
            })),
          };

    await bridge("transactions", "POST", payload)
      .then((data) =>
        // Single seller returns one transaction, multi returns a purchase.
        setPurchase(
          data.transactions
            ? data
            : {
                ...data,
                purchaseReference: data.purchaseReference ?? data.partnerReference,
                transactions: [data],
              },
        ),
      )
      .catch((e) => setError(e.message || "Couldn't create payment."))
      .finally(() => setBusy(false));
  };

  const checkStatus = async () => {
    setError(null);
    setBusy(true);

    await Promise.all(
      purchase.transactions.map((t: any) =>
        bridge(`transactions/${t.transactionId}`),
      ),
    )
      .then((latest) =>
        setPurchase({
          ...purchase,
          transactions: purchase.transactions.map((t: any, i: number) => ({
            ...t,
            status: latest[i].status,
          })),
        }),
      )
      .catch((e) => setError(e.message || "Couldn't check status."))
      .finally(() => setBusy(false));
  };

  // Cancelling one transaction cancels the whole cart.
  const cancel = async () => {
    setError(null);
    setBusy(true);

    await bridge(
      `transactions/${purchase.transactions[0].transactionId}/cancel`,
      "POST",
    )
      .then(() => setPurchase(null))
      .catch((e) => setError(e.message || "Couldn't cancel."))
      .finally(() => setBusy(false));
  };

  return (
    <MarketplaceLayout wishlistCount={items.length}>
      <main className="min-h-screen bg-[#f7f8fa] p-4 text-[#20202a] md:p-6">
        <div className="mx-auto max-w-[1450px]">
          <p className="mb-4 text-[13px] text-[#777781]">
            Hello <strong className="text-[#20202a]">{BUYER.name}</strong>
          </p>
          <div className="mb-4 flex items-center gap-3 text-[11px]">
            <span>Marketplace</span>
            <span className="text-[#9da0aa]">›</span>
            <span className="flex items-center gap-1 font-semibold text-[#b5096e]">
              <Heart size={12} /> Wishlist
            </span>
          </div>

          <div className="flex flex-col gap-5 xl:flex-row">
            <div className="min-w-0 flex-1 space-y-6">
              {items.length === 0 && (
                <div className="rounded-2xl bg-white p-12 text-center text-sm text-[#777781] shadow-sm">
                  Your wishlist is empty.
                </div>
              )}

              {vendors.map(([vendor, list]) => (
                <section key={vendor} className="space-y-4">
                  <h3 className="text-[12px] font-bold text-[#687080]">
                    Sold by {vendor}
                  </h3>
                  {list.map((product) => (
                    <article
                      key={product.id}
                      className="flex min-h-[119px] items-center gap-4 rounded-2xl bg-white p-3 shadow-[0_5px_16px_rgba(31,35,45,0.08)] sm:gap-7"
                    >
                      <img
                        src={productImage(product)}
                        alt={product.name}
                        className="h-[92px] w-[110px] shrink-0 rounded-xl object-cover sm:w-[133px]"
                      />
                      <div className="min-w-0 flex-1 py-1">
                        <h2 className="truncate text-[12px] font-bold">
                          {product.name}
                        </h2>
                        <p className="mt-3 text-[10px] text-[#687080]">
                          {product.vendor}
                        </p>
                        <p className="mt-2 text-[17px] font-bold text-[#c3004f]">
                          {naira(product.price)}
                        </p>
                      </div>
                      {!purchase && (
                        <button
                          aria-label={`Remove ${product.name}`}
                          onClick={() =>
                            setItems((cur) => cur.filter((i) => i.id !== product.id))
                          }
                          className="mr-1 rounded-lg border border-[#737b89] p-1 text-[#737b89] transition hover:border-[#b5096e] hover:text-[#b5096e]"
                        >
                          <X size={17} strokeWidth={1.2} />
                        </button>
                      )}
                    </article>
                  ))}
                </section>
              ))}
            </div>

            {purchase ? (
              <PaymentDetails
                purchase={purchase}
                busy={busy}
                error={error}
                copied={copied}
                onCopy={copyValue}
                onConfirmSent={checkStatus}
                onCancel={cancel}
                onClose={() => setPurchase(null)}
              />
            ) : (
              <aside className="h-fit w-full rounded-2xl bg-white p-4 shadow-[0_5px_16px_rgba(31,35,45,0.08)] xl:w-[343px]">
                <h2 className="text-[17px] font-bold">Order Summary</h2>

                <div className="mt-5 space-y-2 text-[10px] font-semibold">
                  {vendors.map(([vendor, list]) => (
                    <div key={vendor} className="flex justify-between">
                      <span>
                        {vendor} ({list.length})
                      </span>
                      <span>{naira(list.reduce((s, p) => s + p.price, 0))}</span>
                    </div>
                  ))}
                  <div className="flex justify-between text-[#687080]">
                    <span>
                      Fees ({vendors.length} seller{vendors.length === 1 ? "" : "s"})
                    </span>
                    <span>{naira(vendors.length * FEE_PER_SELLER)}</span>
                  </div>
                </div>

                <div className="my-5 border-t border-[#d9dce2]" />
                <div className="flex justify-between text-[11px] font-bold">
                  <span>Total:</span>
                  <span className="text-[17px] text-[#b5096e]">{naira(total)}</span>
                </div>

                {vendors.length > 1 && (
                  <p className="mt-3 text-[10px] text-[#687080]">
                    {vendors.length} sellers in your cart. You pay once, to one
                    account.
                  </p>
                )}

                {error && (
                  <p className="mt-3 text-[11px] font-semibold text-red-600">
                    {error}
                  </p>
                )}

                <button
                  onClick={checkout}
                  disabled={!items.length || busy}
                  className="mt-5 h-9 w-full rounded-md bg-[#b5096e] text-[13px] font-bold text-white transition hover:bg-[#99085e] disabled:opacity-50"
                >
                  {busy ? "Setting up payment..." : "Pay with Escrow"}
                </button>
              </aside>
            )}
          </div>
        </div>
      </main>
    </MarketplaceLayout>
  );
}

function PaymentDetails({
  purchase,
  busy,
  error,
  copied,
  onCopy,
  onConfirmSent,
  onCancel,
  onClose,
}: {
  purchase: any;
  busy: boolean;
  error: string | null;
  copied: string | null;
  onCopy: (value: string, key: string) => void;
  onConfirmSent: () => void;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(9 * 60 + 36);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(
      () => setSecondsLeft((s) => Math.max(s - 1, 0)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const countdown = `${Math.floor(secondsLeft / 60)}:${(secondsLeft % 60)
    .toString()
    .padStart(2, "0")}`;

  const { virtualAccount, transactions } = purchase;
  const amount = naira(purchase.amountExpected ?? transactions[0].totalAmount);
  const unpaid = transactions.every((t: any) => t.status === "AwaitingPayment");
  const multi = transactions.length > 1;

  return (
    <section className="w-full rounded-2xl bg-white p-6 shadow-[0_5px_16px_rgba(31,35,45,0.08)] sm:p-8 xl:w-[450px]">
      <div className="flex items-start justify-between border-b border-[#8b8f98] pb-6">
        <div>
          <h2 className="text-base font-medium">{BUYER.name}</h2>
          <p className="text-base text-[#687080]">{BUYER.email}</p>
          <p className="mt-1 text-sm text-[#687080]">
            Order {purchase.purchaseReference}
          </p>
        </div>
        {!multi && <StatusPill status={transactions[0].status} />}
      </div>

      {unpaid && virtualAccount ? (
        <>
          <h2 className="mt-5 text-base font-semibold">
            Transfer NGN to the Collection Account Below
          </h2>

          <div className="mt-6 space-y-8 rounded-2xl bg-[#f5f5f5] p-7 text-base text-[#687080]">
            <p>{virtualAccount.bankName}</p>

            <div>
              <p>ACCOUNT NAME</p>
              <p>{virtualAccount.accountName}</p>
            </div>

            <CopyRow
              label="ACCOUNT NUMBER"
              value={virtualAccount.accountNumber}
              copied={copied === "account"}
              onCopy={() => onCopy(virtualAccount.accountNumber, "account")}
            />

            <CopyRow
              label={multi ? "TOTAL AMOUNT" : "AMOUNT"}
              value={amount}
              copied={copied === "amount"}
              onCopy={() => onCopy(amount, "amount")}
            />
          </div>

          {multi && (
            <ul className="mt-4 space-y-1 text-sm text-[#687080]">
              {transactions.map((t: any) => (
                <li key={t.transactionId} className="flex justify-between">
                  <span>{t.seller?.name ?? t.reference}</span>
                  <span>{naira(t.amountExpected)}</span>
                </li>
              ))}
              <li className="pt-1 text-xs">
                One transfer of {amount} covers every seller above.
              </li>
            </ul>
          )}

          <div className="my-10 border-t border-dashed border-[#8b8f98]" />

          <p className="text-center text-base leading-relaxed">
            The account is for this transaction only and expires in
            <br />
            <strong className="text-2xl font-medium text-[#00aa7d]">
              {countdown}
            </strong>
          </p>

          {error && (
            <p className="mt-4 text-center text-sm font-semibold text-red-600">
              {error}
            </p>
          )}

          <button
            onClick={onConfirmSent}
            disabled={busy}
            type="button"
            className="mt-10 h-14 w-full cursor-pointer rounded-xl bg-[#b5096e] text-lg font-bold text-white hover:bg-[#99085e] disabled:opacity-60"
          >
            {busy ? "Checking payment..." : "I've sent the money"}
          </button>

          <button
            onClick={onCancel}
            disabled={busy}
            type="button"
            className="mt-4 flex h-14 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-[#737b89] text-lg font-medium"
          >
            <X size={24} strokeWidth={1.5} />
            {multi ? "Cancel Whole Order" : "Cancel Payment"}
          </button>
          {multi && (
            <p className="mt-2 text-center text-xs text-[#687080]">
              Cancelling cancels the order for every seller.
            </p>
          )}
        </>
      ) : (
        <>
          <div className="mt-6 space-y-3 rounded-2xl bg-[#f5f5f5] p-7">
            {transactions.map((t: any) => (
              <div
                key={t.transactionId}
                className="flex items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-semibold text-[#20202a]">
                    {t.seller?.name ?? "Seller"}
                  </p>
                  <p className="text-xs text-[#687080]">Ref: {t.reference}</p>
                </div>
                <StatusPill status={t.status} />
              </div>
            ))}
          </div>

          {error && (
            <p className="mt-4 text-center text-sm font-semibold text-red-600">
              {error}
            </p>
          )}

          <button
            onClick={onClose}
            type="button"
            className="mt-6 flex h-14 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border-2 border-[#737b89] text-lg font-medium"
          >
            <X size={24} strokeWidth={1.5} />
            Close
          </button>
        </>
      )}
    </section>
  );
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <span>{label}</span>
        <p>{value}</p>
      </div>
      <button
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={onCopy}
        className="text-[#20202a]"
      >
        {copied ? <Check size={16} /> : <Copy size={16} strokeWidth={1.6} />}
      </button>
    </div>
  );
}