import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { MedusaError } from "@medusajs/framework/utils"

// Batas nilai pesanan COD (rupiah). Ubah lewat .env: COD_MAX_AMOUNT
const COD_MAX_AMOUNT = Number(process.env.COD_MAX_AMOUNT ?? 1000000)

completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  const logger = container.resolve("logger")
  const query = container.resolve("query")

  // Ambil ulang data keranjang supaya total dan metadata pasti ada
  const { data } = await query.graph({
    entity: "cart",
    fields: ["id", "total", "metadata"],
    filters: { id: cart.id },
  })

  const current: any = data[0]
  const metadata: any = current?.metadata ?? cart?.metadata ?? {}
  const total = Number(current?.total ?? cart?.total ?? 0)

  logger.info(
    `[cod-limit] cek | pembayaran: ${String(
      metadata.payment_choice,
    )} | total: ${total} | batas: ${COD_MAX_AMOUNT}`,
  )

  if (metadata.payment_choice !== "cod") {
    return
  }

  if (total > COD_MAX_AMOUNT) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Pesanan COD maksimal Rp${COD_MAX_AMOUNT.toLocaleString(
        "id-ID",
      )}. Silakan pilih Transfer Bank atau QRIS.`,
    )
  }
})