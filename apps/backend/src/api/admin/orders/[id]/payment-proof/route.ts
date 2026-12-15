import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  capturePaymentWorkflow,
  updateOrderWorkflow,
} from "@medusajs/medusa/core-flows"

type Body = { action?: "approve" | "reject"; note?: string }

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const { id } = req.params
  const { action, note } = (req.body ?? {}) as Body

  if (action !== "approve" && action !== "reject") {
    return res.status(400).json({ message: "action harus approve atau reject" })
  }

  const query = req.scope.resolve("query")
  const { data } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "metadata",
      "payment_collections.payments.id",
      "payment_collections.payments.captured_at",
    ],
    filters: { id },
  })
  const order: any = data[0]

  if (!order) {
    return res.status(404).json({ message: "Order tidak ditemukan" })
  }

  const metadata = (order.metadata ?? {}) as Record<string, unknown>
  if (metadata.payment_proof_status !== "pending") {
    return res
      .status(409)
      .json({ message: "Bukti ini tidak sedang menunggu verifikasi" })
  }

  if (action === "approve") {
    const payments = (order.payment_collections ?? []).flatMap(
      (pc: any) => pc?.payments ?? []
    )
    for (const payment of payments) {
      if (!payment.captured_at) {
        await capturePaymentWorkflow(req.scope).run({
          input: {
            payment_id: payment.id,
            captured_by: req.auth_context?.actor_id,
          },
        })
      }
    }
  }

  await updateOrderWorkflow(req.scope).run({
    input: {
      id,
      user_id: req.auth_context?.actor_id,
      metadata: {
        ...metadata,
        payment_proof_status: action === "approve" ? "approved" : "rejected",
        payment_proof_note: note ?? "",
        payment_proof_reviewed_at: new Date().toISOString(),
      },
    },
  })

  return res.json({ ok: true, status: action })
}