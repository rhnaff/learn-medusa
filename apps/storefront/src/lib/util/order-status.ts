export type OrderStatusInfo = {
  label: string
  hint?: string
}

/**
 * Menghitung satu status versi pelanggan dari status order,
 * pembayaran, dan pengiriman Medusa, plus status bukti transfer.
 * `paymentInfo` = hasil retrievePaymentInfo (metadata order).
 */
export function orderStatus(
  order: any,
  paymentInfo?: Record<string, unknown> | null
): OrderStatusInfo {
  const metadata = (paymentInfo ?? order?.metadata ?? {}) as Record<
    string,
    unknown
  >
  const payment = order?.payment_status
  const fulfillment = order?.fulfillment_status
  const proof = metadata.payment_proof_status
  const note = metadata.payment_proof_note
  const isCod = metadata.payment_choice === "cod"

  if (order?.status === "canceled" || fulfillment === "canceled") {
    return { label: "Dibatalkan" }
  }

  // COD: status mengikuti pengiriman. Pembayaran tunai ke kurir saat tiba.
  if (isCod) {
    if (fulfillment === "delivered") return { label: "Selesai" }
    if (fulfillment === "shipped" || fulfillment === "partially_shipped") {
      return {
        label: "Dikirim",
        hint: "Siapkan uang tunai sesuai total pesanan untuk dibayar ke kurir.",
      }
    }
    return { label: "Diproses" }
  }

  // Selama pembayaran belum captured, status tetap menunggu pembayaran.
  if (payment !== "captured") {
    if (proof === "rejected") {
      return {
        label: "Menunggu pembayaran",
        hint: `Bukti ditolak${
          note ? `: ${String(note)}` : ""
        }. Silakan unggah ulang.`,
      }
    }
    if (proof === "pending") {
      return {
        label: "Menunggu pembayaran",
        hint: "Bukti diterima, menunggu verifikasi.",
      }
    }
    return {
      label: "Menunggu pembayaran",
      hint: "Silakan transfer lalu unggah bukti pembayaran.",
    }
  }

  if (fulfillment === "delivered") return { label: "Selesai" }
  if (fulfillment === "shipped" || fulfillment === "partially_shipped") {
    return { label: "Dikirim" }
  }
  return { label: "Diproses" }
}
