"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { uploadPaymentProof } from "@lib/data/payment-proof"

type Props = {
  orderId: string
  proofUrl?: string
  proofStatus?: string
  proofNote?: string
}

export default function PaymentProofUpload({
  orderId,
  proofUrl,
  proofStatus,
  proofNote,
}: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const isPending = proofStatus === "pending"
  const isRejected = proofStatus === "rejected"
  const isApproved = proofStatus === "approved"
  // Form tampil kalau belum ada bukti atau bukti sebelumnya ditolak.
  const canUpload = !isApproved && !isPending

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    setLoading(true)
    setMessage(null)

    const result = await uploadPaymentProof(orderId, new FormData(form))

    if (result.ok) {
      setMessage("Bukti berhasil diunggah.")
      form.reset()
      // Muat ulang data order supaya status terbaru tampil.
      router.refresh()
    } else {
      setMessage(result.message || "Upload gagal")
    }
    setLoading(false)
  }

  return (
    <div className="flex flex-col gap-y-3 border-t border-[#e9e6df] pt-4">
      <p className="text-[10px] uppercase tracking-[3px] text-[#a18d72]">
        Bukti transfer
      </p>

      {isPending && (
        <p className="text-sm text-[#77746d]">
          Bukti diterima, menunggu verifikasi admin.
        </p>
      )}

      {isRejected && (
        <div className="flex flex-col gap-1 border border-[#d9b8b0] bg-[#fbf3f1] p-3 text-sm">
          <span className="font-medium text-[#24231f]">Bukti ditolak</span>
          {proofNote && <span className="text-[#77746d]">{proofNote}</span>}
          <span className="text-[#77746d]">
            Silakan unggah bukti transfer yang baru.
          </span>
        </div>
      )}

      {proofUrl && (
        <a
          href={proofUrl}
          target="_blank"
          rel="noreferrer"
          className="w-fit text-sm underline"
        >
          {isRejected ? "Lihat bukti sebelumnya" : "Lihat bukti yang diunggah"}
        </a>
      )}

      {canUpload && (
        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <input
            type="file"
            name="file"
            accept="image/jpeg,image/png,image/webp"
            required
            className="text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-fit bg-[#292821] px-6 py-3 text-xs uppercase tracking-[3px] text-white disabled:opacity-50"
          >
            {loading
              ? "Mengunggah..."
              : isRejected
              ? "Unggah ulang bukti"
              : "Upload bukti"}
          </button>
        </form>
      )}

      {message && <p className="text-xs text-[#77746d]">{message}</p>}
    </div>
  )
}
