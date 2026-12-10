"use client";

import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { v4 as uuidv4 } from "uuid";
import { formatNaira, getProductById } from "../../../data/marketplace";
import { Product } from "../../../types/marketplace";
import { MarketplaceLayout } from "../../../components/pages/marketplace/MarketplaceLayout";
import Loading from "../../../components/common/Loading";

type EscrowStatus =
  | "AwaitingPayment"
  | "Confirmed"
  | "Delivered"
  | "Completed"
  | "PayoutFailed"
  | "Cancelled"
  | "Unknown";

interface CartLine {
  product: Product;
  quantity: number;
}

interface EscrowTransaction {
  transactionId: string;
  reference: string;
  purchaseReference: string;
  status: EscrowStatus;
  virtualAccount: {
    accountNumber: string;
    accountName: string;
    bankName: string;
  } | null;
  purchaseAmountExpected: number;
  sellerTransactionCount: number;
}

interface ApiResponse {
  isSuccess?: boolean;
  message?: string;
  data?: Record<string, unknown>;
  [key: string]: unknown;
}

const STATUS_LABELS: Record<EscrowStatus, string> = {
  AwaitingPayment: "Awaiting Payment",
  Confirmed: "Confirmed",
  Delivered: "Delivered",
  Completed: "Completed",
  PayoutFailed: "Payout Failed",
  Cancelled: "Cancelled",
  Unknown: "Status unavailable",
};

const STATUS_STYLES: Record<
  EscrowStatus,
  { dot: string; text: string; bg: string }
> = {
  AwaitingPayment: { dot: "bg-amber-500", text: "text-amber-700", bg: "bg-amber-50" },
  Confirmed: { dot: "bg-sky-500", text: "text-sky-700", bg: "bg-sky-50" },
  Delivered: { dot: "bg-indigo-500", text: "text-indigo-700", bg: "bg-indigo-50" },
  Completed: { dot: "bg-emerald-500", text: "text-emerald-700", bg: "bg-emerald-50" },
  PayoutFailed: { dot: "bg-rose-400", text: "text-rose-600", bg: "bg-rose-50" },
  Cancelled: { dot: "bg-rose-400", text: "text-rose-600", bg: "bg-rose-50" },
  Unknown: { dot: "bg-neutral-400", text: "text-neutral-600", bg: "bg-neutral-100" },
};

function getObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function getValue(
  object: Record<string, unknown>,
  camelName: string,
  pascalName: string,
): unknown {
  return object[camelName] ?? object[pascalName];
}

function normalizeStatus(value: unknown): EscrowStatus {
  const status = String(value || "").replace(/[\s_-]/g, "").toLowerCase();
  const statuses: EscrowStatus[] = [
    "AwaitingPayment",
    "Confirmed",
    "Delivered",
    "Completed",
    "PayoutFailed",
    "Cancelled",
  ];
  const match = statuses.find(
    (label) => label.toLowerCase() === status,
  );
  return match || "Unknown";
}

function normalizeTransaction(
  response: ApiResponse,
  previous?: EscrowTransaction,
): EscrowTransaction {
  const data = getObject(response.data ?? response);
  const transactions = Array.isArray(data.transactions)
    ? data.transactions
    : Array.isArray(data.Transactions)
      ? data.Transactions
      : [];
  const firstTransaction = getObject(transactions[0] ?? data);
  const account = getObject(
    getValue(data, "virtualAccount", "VirtualAccount") ??
      getValue(firstTransaction, "virtualAccount", "VirtualAccount"),
  );
  const accountNumber = getValue(account, "accountNumber", "AccountNumber");
  const amount = Number(
    getValue(data, "purchaseAmountExpected", "PurchaseAmountExpected") ??
      getValue(data, "amountExpected", "AmountExpected") ??
      getValue(firstTransaction, "purchaseAmountExpected", "PurchaseAmountExpected") ??
      getValue(firstTransaction, "amountExpected", "AmountExpected") ??
      previous?.purchaseAmountExpected ??
      0,
  );

  return {
    transactionId: String(
      getValue(firstTransaction, "transactionId", "TransactionId") ??
        getValue(firstTransaction, "id", "Id") ??
        previous?.transactionId ??
        "",
    ),
    reference: String(
      getValue(firstTransaction, "reference", "Reference") ??
        previous?.reference ??
        "",
    ),
    purchaseReference: String(
      getValue(data, "purchaseReference", "PurchaseReference") ??
        getValue(firstTransaction, "purchaseReference", "PurchaseReference") ??
        getValue(firstTransaction, "partnerReference", "PartnerReference") ??
        previous?.purchaseReference ??
        "",
    ),
    status: normalizeStatus(
      getValue(firstTransaction, "status", "Status") ??
        getValue(data, "status", "Status") ??
        previous?.status,
    ),
    virtualAccount: accountNumber
      ? {
          accountNumber: String(accountNumber),
          accountName: String(
            getValue(account, "accountName", "AccountName") || "",
          ),
          bankName: String(getValue(account, "bankName", "BankName") || ""),
        }
      : previous?.virtualAccount || null,
    purchaseAmountExpected: Number.isFinite(amount) ? amount : 0,
    sellerTransactionCount: transactions.length || previous?.sellerTransactionCount || 1,
  };
}

function StatusPill({ status }: { status: EscrowStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${style.bg} ${style.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {STATUS_LABELS[status]}
    </span>
  );
}

export default function Page() {
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedVendors, setSelectedVendors] = useState<string[]>([]);
  const [transaction, setTransaction] = useState<EscrowTransaction | null>(null);
  const [isCreatingTransaction, setIsCreatingTransaction] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedCart = JSON.parse(localStorage.getItem("marketplace-cart") || "[]");
      const vendors = JSON.parse(
        localStorage.getItem("marketplace-selected-vendors") || "[]",
      );
      const lines = Array.isArray(savedCart)
        ? savedCart
            .map((item) => {
              const product = getProductById(item.productId);
              const quantity = Number(item.quantity);
              return product && Number.isInteger(quantity) && quantity > 0
                ? { product, quantity }
                : null;
            })
            .filter((line): line is CartLine => line !== null)
        : [];
      const availableVendors = Array.from(
        new Set(lines.map((line) => line.product.vendor)),
      );

      setCart(lines);
      setSelectedVendors(
        Array.isArray(vendors)
          ? availableVendors.filter((vendor) => vendors.includes(vendor))
          : availableVendors,
      );
    } catch {
      setCart([]);
      setSelectedVendors([]);
    }
  }, []);

  const selectedCart = cart.filter((line) =>
    selectedVendors.includes(line.product.vendor),
  );
  const itemTotal = selectedCart.reduce(
    (total, line) => total + line.product.price * line.quantity,
    0,
  );

  const copyValue = async (value: string, key: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(key);
    window.setTimeout(() => setCopied(null), 1600);
  };

  const handleProceedToCheckout = async () => {
    if (!selectedCart.length || isCreatingTransaction) return;

    setCheckoutError(null);
    setIsCreatingTransaction(true);

    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partnerReference: `CART-${uuidv4()}`,
          buyer: {
            externalId: "b_88",
            name: "Toluwalase",
            email: "toluwalase@example.com",
            phone: "08030000001",
          },
          selectedVendors,
          items: selectedCart.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
          })),
        }),
      });
      const json = (await res.json()) as ApiResponse;

      if (
        !res.ok ||
        json.isSuccess === false ||
        (!json.data && !json.purchaseReference && !json.PurchaseReference)
      ) {
        setCheckoutError(json.message || "Couldn't create payment. Please try again.");
        return;
      }

      const nextTransaction = normalizeTransaction(json);
      if (
        !nextTransaction.transactionId ||
        !nextTransaction.purchaseReference ||
        !nextTransaction.virtualAccount ||
        nextTransaction.purchaseAmountExpected <= 0
      ) {
        setCheckoutError("The payment service returned incomplete cart payment details.");
        return;
      }
      setTransaction(nextTransaction);
    } catch {
      setCheckoutError("Couldn't reach the payment service. Please try again.");
    } finally {
      setIsCreatingTransaction(false);
    }
  };

  const handleConfirmSent = async () => {
    if (!transaction) return;

    setCheckoutError(null);
    setIsCheckingStatus(true);
    try {
      const res = await fetch(`/api/transactions/${transaction.transactionId}`);
      const json = (await res.json()) as ApiResponse;
      if (
        !res.ok ||
        json.isSuccess === false ||
        (!json.data &&
          getValue(json, "status", "Status") === undefined &&
          !json.purchaseReference &&
          !json.PurchaseReference)
      ) {
        setCheckoutError(json.message || "Couldn't check payment status. Please try again.");
        return;
      }
      setTransaction(normalizeTransaction(json, transaction));
    } catch {
      setCheckoutError("Couldn't reach the payment service. Please try again.");
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleCancelPayment = async () => {
    if (!transaction || isCancelling) return;

    setCheckoutError(null);
    setIsCancelling(true);
    try {
      const res = await fetch(`/api/transactions/${transaction.transactionId}`, {
        method: "POST",
      });
      const json = (await res.json()) as ApiResponse;
      if (!res.ok || json.isSuccess === false) {
        setCheckoutError(json.message || "Couldn't cancel this cart. Please try again.");
        return;
      }
      setTransaction({ ...transaction, status: "Cancelled" });
    } catch {
      setCheckoutError("Couldn't reach the payment service. Please try again.");
    } finally {
      setIsCancelling(false);
    }
  };

  const handleClosePayment = () => {
    setTransaction(null);
    setCheckoutError(null);
  };

  return (
    <MarketplaceLayout wishlistCount={0}>
      {(isCreatingTransaction || isCheckingStatus || isCancelling) && <Loading />}
      <main className="min-h-screen bg-[#f7f8fa] p-4 text-[#20202a] md:p-6">
        <div className="mx-auto max-w-[1100px]">
          <button
            type="button"
            onClick={() => router.push("/marketplace/order-summary")}
            className="mb-5 text-sm font-medium text-pink-800"
          >
            Back to vendor selection
          </button>

          {!cart.length ? (
            <section className="rounded-2xl bg-white p-10 text-center shadow-sm">
              <p className="text-sm text-neutral-500">Your cart is empty.</p>
              <button
                type="button"
                onClick={() => router.push("/marketplace")}
                className="mt-5 rounded-lg bg-pink-800 px-5 py-2.5 text-sm font-semibold text-white"
              >
                Explore Marketplace
              </button>
            </section>
          ) : transaction ? (
            <PaymentDetails
              transaction={transaction}
              isCheckingStatus={isCheckingStatus}
              isCancelling={isCancelling}
              checkoutError={checkoutError}
              onCancel={handleCancelPayment}
              onClose={handleClosePayment}
              onConfirmSent={handleConfirmSent}
              copied={copied}
              onCopy={copyValue}
            />
          ) : (
            <div className="mx-auto max-w-xl rounded-2xl bg-white p-6 shadow-[0_5px_16px_rgba(31,35,45,0.08)] sm:p-8">
              <h1 className="text-xl font-bold">Review your escrow payment</h1>
              <p className="mt-1 text-sm text-neutral-500">
                One transfer will cover all selected vendors.
              </p>

              <div className="mt-6 space-y-4">
                {selectedCart.map((line) => (
                  <div key={line.product.id} className="flex justify-between gap-4 text-sm">
                    <span className="text-neutral-600">
                      {line.product.name} × {line.quantity}
                      <span className="block text-xs text-neutral-400">{line.product.vendor}</span>
                    </span>
                    <span className="font-medium">
                      {formatNaira(line.product.price * line.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="my-5 border-t border-neutral-200" />
              <div className="flex justify-between text-sm text-neutral-500">
                <span>Selected items</span>
                <span>{formatNaira(itemTotal)}</span>
              </div>
              <p className="mt-3 text-xs leading-5 text-neutral-500">
                Escrow fees are added per vendor. The exact amount to transfer and the
                single account number will be shown after the purchase is created.
              </p>
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                Demo vendor payout accounts are placeholders. Replace them with
                verified staging vendor accounts before testing payment creation.
              </p>

              {checkoutError && (
                <p className="mt-4 text-sm font-semibold text-red-600">{checkoutError}</p>
              )}
              <button
                type="button"
                onClick={handleProceedToCheckout}
                disabled={!selectedCart.length || isCreatingTransaction}
                className="mt-6 h-12 w-full rounded-lg bg-[#b5096e] text-sm font-bold text-white transition hover:bg-[#99085e] disabled:opacity-50"
              >
                {isCreatingTransaction ? "Setting up payment..." : "Pay with Escrow"}
              </button>
            </div>
          )}
        </div>
      </main>
    </MarketplaceLayout>
  );
}

function PaymentDetails({
  transaction,
  isCheckingStatus,
  isCancelling,
  checkoutError,
  onCancel,
  onClose,
  onConfirmSent,
  copied,
  onCopy,
}: {
  transaction: EscrowTransaction;
  isCheckingStatus: boolean;
  isCancelling: boolean;
  checkoutError: string | null;
  onCancel: () => void;
  onClose: () => void;
  onConfirmSent: () => void;
  copied: string | null;
  onCopy: (value: string, key: string) => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(9 * 60 + 36);
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setInterval(
      () => setSecondsLeft((current) => Math.max(current - 1, 0)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [secondsLeft]);

  const countdown = `${Math.floor(secondsLeft / 60)}:${(secondsLeft % 60)
    .toString()
    .padStart(2, "0")}`;
  const { virtualAccount, status } = transaction;
  const amountLabel = formatNaira(transaction.purchaseAmountExpected);
  const isAwaitingPayment = status === "AwaitingPayment";

  return (
    <section className="mx-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-[0_5px_16px_rgba(31,35,45,0.08)] sm:p-8">
      <div className="flex items-start justify-between border-b border-neutral-200 pb-5">
        <div>
          <h1 className="text-lg font-semibold">Escrow payment</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Purchase reference: {transaction.purchaseReference}
          </p>
        </div>
        <StatusPill status={status} />
      </div>

      {isAwaitingPayment && virtualAccount ? (
        <>
          <h2 className="mt-5 text-base font-semibold">
            Transfer the full cart amount to this account
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            This single payment covers {transaction.sellerTransactionCount} vendor
            transaction{transaction.sellerTransactionCount === 1 ? "" : "s"}.
          </p>

          <div className="mt-5 space-y-6 rounded-2xl bg-[#f5f5f5] p-6 text-sm text-[#687080]">
            <p>{virtualAccount.bankName}</p>
            <div>
              <p className="text-xs">ACCOUNT NAME</p>
              <p className="mt-1 font-medium text-[#20202a]">{virtualAccount.accountName}</p>
            </div>
            <CopyRow
              label="ACCOUNT NUMBER"
              value={virtualAccount.accountNumber}
              copied={copied === "account"}
              onCopy={() => onCopy(virtualAccount.accountNumber, "account")}
            />
            <CopyRow
              label="TOTAL CART AMOUNT"
              value={amountLabel}
              copied={copied === "amount"}
              onCopy={() => onCopy(amountLabel, "amount")}
            />
          </div>

          <p className="mt-6 text-center text-sm leading-relaxed text-neutral-600">
            This account is for the whole cart and expires in
            <br />
            <strong className="text-2xl font-medium text-[#00aa7d]">{countdown}</strong>
          </p>
        </>
      ) : (
        <div className="mt-6 rounded-2xl bg-[#f5f5f5] p-7 text-center">
          <p className="font-semibold text-[#20202a]">
            {status === "Confirmed" && "Payment confirmed — your order is being processed."}
            {status === "Delivered" && "Your order has been marked as delivered."}
            {status === "Completed" && "This transaction is complete."}
            {status === "PayoutFailed" && "Payout to a seller failed — support has been notified."}
            {status === "Cancelled" && "This cart and all vendor transactions were cancelled."}
            {status === "AwaitingPayment" && "Payment details are unavailable. Check the transaction status."}
            {status === "Unknown" && "The payment service returned an unrecognized status. Please check again or contact support."}
          </p>
          <p className="mt-2 text-sm text-neutral-500">
            Purchase reference: {transaction.purchaseReference}
          </p>
        </div>
      )}

      {checkoutError && (
        <p className="mt-4 text-center text-sm font-semibold text-red-600">{checkoutError}</p>
      )}

      {(isAwaitingPayment || status === "Unknown") && (
        <button
          onClick={onConfirmSent}
          disabled={isCheckingStatus}
          className="mt-6 h-12 w-full rounded-xl bg-[#b5096e] text-sm font-bold text-white hover:bg-[#99085e] disabled:opacity-60"
          type="button"
        >
          {isCheckingStatus
            ? "Checking payment..."
            : isAwaitingPayment
              ? "I've sent the money"
              : "Refresh payment status"}
        </button>
      )}

      {isAwaitingPayment ? (
        <button
          onClick={onCancel}
          disabled={isCancelling}
          type="button"
          className="mt-3 flex h-12 w-full items-center justify-center gap-3 rounded-xl border-2 border-[#737b89] text-sm font-medium disabled:opacity-60"
        >
          <X size={20} strokeWidth={1.5} />
          {isCancelling ? "Cancelling cart..." : "Cancel cart payment"}
        </button>
      ) : (
        <button
          onClick={onClose}
          type="button"
          className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-xl border-2 border-[#737b89] text-sm font-medium"
        >
          <X size={20} strokeWidth={1.5} />
          Close
        </button>
      )}
      {isAwaitingPayment && (
        <p className="mt-3 text-center text-xs text-neutral-500">
          Cancelling any vendor transaction cancels the entire cart before payment.
        </p>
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
        <span className="text-xs">{label}</span>
        <p className="mt-1 font-medium text-[#20202a]">{value}</p>
      </div>
      <button
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={onCopy}
        className="text-[#20202a]"
        type="button"
      >
        {copied ? <Check size={16} /> : <Copy size={16} strokeWidth={1.6} />}
      </button>
    </div>
  );
}
