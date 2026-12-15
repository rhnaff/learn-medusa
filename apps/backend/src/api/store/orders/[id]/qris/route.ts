import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import {
  getOrderForQris,
  midtransRequest,
  syncQrisPayment,
} from "../../../../../lib/midtrans-qris";

const QR_LIFETIME_MS = 5 * 60 * 1000;

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const order = await getOrderForQris(req.scope, req.params.id);

  if (!order) {
    return res.status(404).json({ message: "Pesanan tidak ditemukan" });
  }

  if (order.status === "canceled") {
    return res.json({ canceled: true, paid: false });
  }

  if (order.metadata?.payment_choice === "cod") {
    return res.status(400).json({ message: "Pesanan COD tidak memakai QRIS" });
  }

  if (await syncQrisPayment(req.scope, order)) {
    return res.json({ canceled: false, paid: true });
  }

  const metadata = order.metadata ?? {};
  const amount = Math.round(
    Number(order.payment_collections?.[0]?.amount ?? 0),
  );
  const expiresAt = Number(metadata.qris_expires_at ?? 0);

  // QR lama masih berlaku, pakai itu
  if (metadata.qris_url && expiresAt > Date.now()) {
    return res.json({
      canceled: false,
      paid: false,
      qr_url: metadata.qris_url,
      expires_at: expiresAt,
      amount,
    });
  }

  // Matikan QR lama sebelum membuat yang baru
  if (metadata.midtrans_order_id) {
    await midtransRequest(`/${metadata.midtrans_order_id}/expire`, "POST");
  }

  const midtransOrderId = `VLR-${order.display_id}-${Date.now()}`;

  const charge = await midtransRequest("/charge", "POST", {
    payment_type: "qris",
    transaction_details: {
      order_id: midtransOrderId,
      gross_amount: amount,
    },
    qris: { acquirer: "gopay" },
  });

  const qrUrl = charge.actions?.find(
    (action: any) => action.name === "generate-qr-code",
  )?.url;

  if (!qrUrl) {
    const reason = `${charge.status_code} ${charge.status_message}`;

    req.scope.resolve("logger").error(`[qris] gagal: ${reason}`);

    return res.status(502).json({ message: `Midtrans menolak: ${reason}` });
  }

  const newExpiresAt = Date.now() + QR_LIFETIME_MS;

  await req.scope.resolve(Modules.ORDER).updateOrders(order.id, {
    metadata: {
      ...metadata,
      midtrans_order_id: midtransOrderId,
      qris_url: qrUrl,
      qris_expires_at: newExpiresAt,
    },
  });

  return res.json({
    canceled: false,
    paid: false,
    qr_url: qrUrl,
    expires_at: newExpiresAt,
    amount,
  });
}
