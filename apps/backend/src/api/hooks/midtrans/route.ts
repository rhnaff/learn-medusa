import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { createHash } from "crypto";
import { getOrderForQris, syncQrisPayment } from "../../../lib/midtrans-qris";

// Dipanggil oleh server Midtrans setiap status transaksi berubah.
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const body = (req.body ?? {}) as Record<string, string>;
  const signatureKey = process.env.MIDTRANS_SIGNATURE_KEY?.trim();
  const logger = req.scope.resolve("logger");

  // Pastikan notifikasi benar dari Midtrans
  const expected = createHash("sha512")
    .update(
      `${body.order_id}${body.status_code}${body.gross_amount}${signatureKey}`,
    )
    .digest("hex");

  if (!signatureKey || body.signature_key !== expected) {
    logger.warn(
      `[midtrans] ditolak | key terisi: ${Boolean(signatureKey)} | order: ${body.order_id}`,
    );
    return res.status(403).json({ message: "Signature tidak valid" });
  }

  // Format order_id: VLR-<display_id>-<waktu>
  const match = /^VLR-(\d+)-\d+$/.exec(body.order_id ?? "");
  if (!match) {
    return res.json({ ignored: true });
  }

  const query = req.scope.resolve("query");
  const { data } = await query.graph({
    entity: "order",
    fields: ["id"],
    filters: { display_id: Number(match[1]) } as any,
  });

  if (!data[0]) {
    return res.json({ ignored: true });
  }

  const order = await getOrderForQris(req.scope, data[0].id);

  if (order.status === "canceled") {
    if (body.transaction_status === "settlement") {
      logger.error(
        `[midtrans] #${order.display_id} sudah batal tapi dibayar, perlu refund`,
      );
    }
    return res.json({ ok: true });
  }

  // Cek ulang ke API Midtrans memakai order_id dari notifikasi, lalu capture.
  // Kalau gagal, error dibiarkan supaya Midtrans mengirim ulang.
  const paid = await syncQrisPayment(req.scope, {
    ...order,
    metadata: { ...order.metadata, midtrans_order_id: body.order_id },
  });

  logger.info(`[midtrans] #${order.display_id} | lunas: ${paid}`);

  return res.json({ ok: true });
}
