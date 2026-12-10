import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";

const PARTNER_API_BASE =
  process.env.BRIDGEE_API_BASE_URL ??
  "https://staging-api.usebridgee.com/escrow-service/api/v1/partner";
const PARTNER_API_KEY = process.env.BRIDGEE_API_KEY;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const transactionId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!transactionId || (req.method !== "GET" && req.method !== "POST")) {
    res.setHeader("Allow", "GET, POST");
    return res.status(req.method === "GET" || req.method === "POST" ? 400 : 405).json({
      isSuccess: false,
      statusCode: req.method === "GET" || req.method === "POST" ? "400" : "405",
      message: "A transaction ID and a supported method are required.",
    });
  }

  if (!PARTNER_API_KEY) {
    return res.status(500).json({
      isSuccess: false,
      statusCode: "500",
      message: "Server is missing BRIDGEE_API_KEY.",
    });
  }

  const action = req.method === "POST" ? "/cancel" : "";
  const headers: Record<string, string> = {
    "X-Api-Key": PARTNER_API_KEY,
  };
  if (req.method === "POST") {
    headers["Idempotency-Key"] = randomUUID();
  }

  try {
    const upstream = await fetch(
      `${PARTNER_API_BASE.replace(/\/+$/, "")}/transactions/${encodeURIComponent(transactionId)}${action}`,
      { method: req.method, headers },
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
