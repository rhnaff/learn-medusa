import { MedusaContainer } from "@medusajs/framework/types";
import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows";
import {
  getOrderForQris,
  midtransRequest,
  syncQrisPayment,
} from "../lib/midtrans-qris";

// ====== PENGATURAN UJI (ubah dua baris ini saja) ======
// true  = batas bayar 1 menit, job jalan tiap menit (hanya untuk uji)
// false = batas bayar 24 jam (atau ORDER_UNPAID_TTL_HOURS), job jalan tiap 15 menit
const TEST_MODE = true;

// true  = hanya mencatat order yang akan dibatalkan (aman)
// false = benar-benar membatalkan order
const DRY_RUN = false;
// =======================================================

const TTL_HOURS = TEST_MODE
  ? 1 / 60
  : Number(process.env.ORDER_UNPAID_TTL_HOURS ?? 24);

export default async function cancelUnpaidOrders(container: MedusaContainer) {
  const logger = container.resolve("logger");
  const query = container.resolve("query");

  const cutoff = new Date(Date.now() - TTL_HOURS * 60 * 60 * 1000);

  const { data: orders } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "status",
      "created_at",
      "metadata",
      "payment_collections.captured_amount",
    ],
    filters: {
      status: "pending",
      created_at: { $lt: cutoff },
    },
  });

  // Belum dibayar = tidak ada payment collection yang sudah ter-capture,
  // tidak sedang menunggu verifikasi bukti transfer, dan bukan COD
  // (COD memang baru dibayar saat barang tiba).
  const unpaid = orders.filter((order: any) => {
    const notCaptured = (order.payment_collections ?? []).every(
      (pc: any) => Number(pc.captured_amount ?? 0) === 0,
    );
    const proofPending = order.metadata?.payment_proof_status === "pending";
    const isCod = order.metadata?.payment_choice === "cod";
    // Bukti ditolak: batas waktu dihitung ulang dari waktu penolakan
    const recentlyRejected =
      order.metadata?.payment_proof_status === "rejected" &&
      new Date(order.metadata?.payment_proof_reviewed_at) > cutoff;
    return notCaptured && !proofPending && !isCod && !recentlyRejected;
  });

  logger.info(
    `[cancel-unpaid-orders] ${unpaid.length} order belum dibayar (dry run: ${DRY_RUN}, test mode: ${TEST_MODE})`,
  );

  for (const order of unpaid) {
    if (DRY_RUN) {
      logger.info(
        `[cancel-unpaid-orders] akan dibatalkan: #${order.display_id} (${order.id})`,
      );
      continue;
    }
    try {
      // Cek terakhir ke Midtrans, jaga-jaga kalau webhook tidak sampai
      const midtransId = order.metadata?.midtrans_order_id;
      if (midtransId) {
        const check = await midtransRequest(`/${midtransId}/status`);
        // Midtrans sedang bermasalah: jangan batalkan dulu
        if (Number(check.status_code) >= 500) continue;

        const full = await getOrderForQris(container, order.id);
        if (await syncQrisPayment(container, full)) continue;
        // Matikan QR supaya tidak bisa dibayar setelah order batal
        await midtransRequest(`/${midtransId}/expire`, "POST");
      }

      await cancelOrderWorkflow(container).run({
        input: { order_id: order.id },
      });
      logger.info(`[cancel-unpaid-orders] dibatalkan: #${order.display_id}`);
    } catch (e: any) {
      logger.error(
        `[cancel-unpaid-orders] gagal #${order.display_id}: ${e.message}`,
      );
    }
  }
}

export const config = {
  name: "cancel-unpaid-orders",
  schedule: TEST_MODE ? "* * * * *" : "*/15 * * * *",
};
