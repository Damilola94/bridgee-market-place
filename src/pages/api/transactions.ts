import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { PRODUCTS } from "../../data/marketplace";

const PARTNER_API_BASE =
  process.env.BRIDGEE_API_BASE_URL ??
  "https://staging-api.usebridgee.com/escrow-service/api/v1/partner";
const PARTNER_API_KEY = process.env.BRIDGEE_API_KEY;
const SELLER_FEE = 10;

const DUMMY_SELLERS: Record<
  string,
  {
    externalId: string;
    name: string;
    email: string;
    phone: string;
    bankCode: string;
    accountNumber: string;
  }
> = Object.fromEntries(
  Array.from(new Set(PRODUCTS.map((product) => product.vendor))).map(
    (vendor) => {
      const vendorId = vendor.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      return [
        vendor,
        {
          externalId: `demo-${vendorId}`,
          name: vendor,
          email: `${vendorId}@example.com`,
          phone: "08030000002",
          bankCode: "035",
          accountNumber: "0000000000",
        },
      ];
    },
  ),
);

interface CartItemInput {
  productId: string;
  quantity: number;
}

interface CreatePurchaseRequest {
  partnerReference: string;
  buyer: {
    externalId?: string;
    name: string;
    email: string;
    phone: string;
  };
  selectedVendors: string[];
  items: CartItemInput[];
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      isSuccess: false,
      statusCode: "405",
      message: "Method not allowed.",
    });
  }

  if (!PARTNER_API_KEY) {
    return res.status(500).json({
      isSuccess: false,
      statusCode: "500",
      message: "Server is missing BRIDGEE_API_KEY.",
    });
  }

  const body = req.body as Partial<CreatePurchaseRequest>;
  if (
    !body ||
    typeof body.partnerReference !== "string" ||
    !body.buyer ||
    !body.buyer.name ||
    !body.buyer.email ||
    !body.buyer.phone ||
    !Array.isArray(body.selectedVendors) ||
    !Array.isArray(body.items) ||
    body.items.length === 0
  ) {
    return res.status(400).json({
      isSuccess: false,
      statusCode: "400",
      message: "A buyer, selected vendors, and cart items are required.",
    });
  }

  const selectedVendorSet = new Set(body.selectedVendors);
  const groupedItems = new Map<string, { name: string; quantity: number; unitPrice: number }[]>();

  for (const item of body.items) {
    if (
      !item ||
      typeof item.productId !== "string" ||
      !Number.isInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      return res.status(400).json({
        isSuccess: false,
        statusCode: "400",
        message: "Cart items must include a product and a positive whole-number quantity.",
      });
    }

    const product = PRODUCTS.find((entry) => entry.id === item.productId);
    if (!product || !selectedVendorSet.has(product.vendor)) {
      return res.status(400).json({
        isSuccess: false,
        statusCode: "400",
        message: "The cart includes a product from an unselected or unknown vendor.",
      });
    }

    const vendorItems = groupedItems.get(product.vendor) || [];
    vendorItems.push({
      name: product.name,
      quantity: item.quantity,
      unitPrice: product.price,
    });
    groupedItems.set(product.vendor, vendorItems);
  }

  if (
    groupedItems.size === 0 ||
    groupedItems.size !== selectedVendorSet.size ||
    Array.from(selectedVendorSet).some((vendor) => !DUMMY_SELLERS[vendor])
  ) {
    return res.status(400).json({
      isSuccess: false,
      statusCode: "400",
      message: "Select at least one vendor with items in the cart.",
    });
  }

  const sellers = Array.from(groupedItems.entries()).map(
    ([vendor, items], index) => ({
      reference: `${body.partnerReference}-${index + 1}`,
      seller: DUMMY_SELLERS[vendor],
      items,
      feeAmount: SELLER_FEE,
    }),
  );
  const payload =
    sellers.length === 1
      ? {
          partnerReference: body.partnerReference,
          buyer: body.buyer,
          seller: sellers[0].seller,
          items: sellers[0].items,
          feeAmount: sellers[0].feeAmount,
        }
      : {
          partnerReference: body.partnerReference,
          buyer: body.buyer,
          sellers,
        };

  try {
    const upstream = await fetch(
      `${PARTNER_API_BASE.replace(/\/+$/, "")}/transactions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": PARTNER_API_KEY,
          "Idempotency-Key": randomUUID(),
        },
        body: JSON.stringify(payload),
      },
    );
    const responseBody = await upstream.json().catch(() => null);

    if (!responseBody) {
      return res.status(upstream.status).json({
        isSuccess: false,
        statusCode: String(upstream.status),
        message: "Unexpected response from Bridgee.",
      });
    }

    return res.status(upstream.status).json(responseBody);
  } catch {
    return res.status(502).json({
      isSuccess: false,
      statusCode: "502",
      message: "Couldn't reach the Bridgee payment service.",
    });
  }
}
