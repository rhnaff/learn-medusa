import { MedusaContainer } from "@medusajs/framework/types";
import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows";

const BASE_URL = "https://api.sandbox.midtrans.com/v2";

export async function midtransRequest(
  path: string,
  method: "GET" | "POST" = "GET",
  body?: Record<string, unknown>,
): Promise<any> {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim();

  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum diisi di .env");
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();

  let result: any = {};
  try {
    result = JSON.parse(text);
  } catch {
    // balasan bukan JSON, teks aslinya dipakai di bawah
  }

  // Format tak dikenal: tampilkan status HTTP dan isi balasannya
  if (!result.status_code) {
    result.status_code = String(response.status);
    result.status_message = text.slice(0, 300);
  }

  return result;
}

export async function getOrderForQris(
  container: MedusaContainer,
  orderId: string,
): Promise<any> {
  const query = container.resolve("query");

  const { data } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "status",
      "metadata",
      "payment_collections.amount",
      "payment_collections.captured_amount",
      "payment_collections.payments.id",
      "payment_collections.payments.captured_at",
    ],
    filters: { id: orderId },
  });

  return data[0];
}

// Cek ke Midtrans. Kalau sudah dibayar, capture payment di Medusa.
export async function syncQrisPayment(
  container: MedusaContainer,
  order: any,
): Promise<boolean> {
  const collections = order.payment_collections ?? [];

  const alreadyCaptured = collections.some(
    (pc: any) => Number(pc.captured_amount ?? 0) > 0,
  );

  if (alreadyCaptured) {
    return true;
  }

  const midtransOrderId = order.metadata?.midtrans_order_id;

  if (!midtransOrderId) {
    return false;
  }

  const result = await midtransRequest(`/${midtransOrderId}/status`);

  if (result.transaction_status !== "settlement") {
    return false;
  }

  const payment = collections
    .flatMap((pc: any) => pc.payments ?? [])
    .find((p: any) => !p.captured_at);

  if (payment) {
    await capturePaymentWorkflow(container).run({
      input: { payment_id: payment.id },
    });
  }

  return true;
}
