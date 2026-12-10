"use client";

import Image from "next/image";
import { useMemo } from "react";
import { Product } from "../../../types/marketplace";
import { formatNaira } from "../../../data/marketplace";

interface OrderItem {
  product: Product;
  quantity: number;
}

interface OrderSummaryProps {
  items: OrderItem[];
  selectedVendors: string[];
  onToggleVendor: (vendor: string) => void;
  onContinue?: () => void;
}

export function OrderSummary({
  items,
  selectedVendors,
  onToggleVendor,
  onContinue,
}: OrderSummaryProps) {
  const vendors = useMemo(
    () =>
      items.reduce<Record<string, OrderItem[]>>((groups, item) => {
        groups[item.product.vendor] = [
          ...(groups[item.product.vendor] || []),
          item,
        ];
        return groups;
      }, {}),
    [items],
  );
  const selectedItems = items.filter((item) =>
    selectedVendors.includes(item.product.vendor),
  );
  const subtotal = selectedItems.reduce(
    (total, item) => total + item.product.price * item.quantity,
    0,
  );
  const estimatedFee = selectedVendors.length * 10;

  return (
    <div className="rounded-2xl border border-black/5 bg-white p-6">
      <h2 className="text-lg font-bold text-neutral-900">
        Choose Vendors
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Select the vendors to include in this one escrow payment.
      </p>

      <div className="mt-6 space-y-4">
        {Object.entries(vendors).map(([vendor, vendorItems]) => (
          <section key={vendor} className="rounded-xl border border-neutral-200 p-4">
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={selectedVendors.includes(vendor)}
                onChange={() => onToggleVendor(vendor)}
                className="h-4 w-4 accent-pink-800"
              />
              <span className="font-semibold text-neutral-900">{vendor}</span>
              <span className="ml-auto text-sm text-neutral-500">
                {formatNaira(
                  vendorItems.reduce(
                    (total, item) => total + item.product.price * item.quantity,
                    0,
                  ),
                )}
              </span>
            </label>
            <div className="mt-3 space-y-3 border-t border-neutral-100 pt-3">
              {vendorItems.map((item) => (
                <div key={item.product.id} className="flex items-center gap-3">
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-neutral-100">
                    <Image
                      src={`https://picsum.photos/seed/${item.product.seed}/150/150`}
                      alt={item.product.name}
                      fill
                      className="object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-semibold text-neutral-900">
                      {item.product.name}
                    </p>
                    <p className="mt-1 text-xs text-neutral-400">
                      Qty: {item.quantity}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-neutral-900">
                    {formatNaira(item.product.price * item.quantity)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="my-6 h-px bg-black/5" />

      <div className="space-y-3 text-sm">
        <div className="flex justify-between">
          <span className="text-neutral-500">Selected items</span>
          <span className="font-medium text-neutral-900">
            {formatNaira(subtotal)}
          </span>
        </div>

        <div className="flex justify-between">
          <span className="text-neutral-500">Estimated escrow fees</span>
          <span className="font-medium text-neutral-900">
            {formatNaira(estimatedFee)}
          </span>
        </div>
      </div>

      <div className="my-5 h-px bg-black/5" />

      <div className="flex items-center justify-between">
        <span className="text-base font-bold text-neutral-900">
          Estimated total
        </span>

        <span className="text-xl font-bold text-pink-800">
          {formatNaira(subtotal + estimatedFee)}
        </span>
      </div>

      {onContinue && (
        <button
          type="button"
          onClick={onContinue}
          disabled={selectedVendors.length === 0}
          className="mt-6 w-full rounded-xl bg-pink-800 py-3.5 text-sm font-semibold text-white hover:bg-pink-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Continue to Payment
        </button>
      )}
    </div>
  );
}