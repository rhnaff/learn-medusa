"use client"


import { getQris, QrisStatus } from "@lib/data/qris"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"

const QrisPayment = ({ orderId }: { orderId: string }) => {
  const router = useRouter()
  const [data, setData] = useState<QrisStatus | null>(null)
  const [now, setNow] = useState(Date.now())
  const inFlight = useRef(false)
  const refreshed = useRef(false)

  const load = useCallback(async () => {
    // Cegah dua permintaan berjalan bersamaan (bisa membuat QR dobel)
    if (inFlight.current) return
    inFlight.current = true

    try {
      const result = await getQris(orderId)
      setData(result)

      if ((result.paid || result.canceled) && !refreshed.current) {
        refreshed.current = true
        router.refresh()
      }
    } finally {
      inFlight.current = false
    }
  }, [orderId, router])

  const finished = !!(data?.paid || data?.canceled)

  // Cek status pembayaran tiap 5 detik
  useEffect(() => {
    if (finished) return

    load()
    const poll = setInterval(load, 5000)

    return () => clearInterval(poll)
  }, [load, finished])

  // Jam untuk hitung mundur
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000)

    return () => clearInterval(tick)
  }, [])

  const remaining = data?.expires_at
    ? Math.max(0, Math.floor((data.expires_at - now) / 1000))
    : 0

  const expired = !!data?.expires_at && remaining === 0

  // Waktu habis: langsung minta QR baru
  useEffect(() => {
    if (expired && !finished) load()
  }, [expired, finished, load])

  const minutes = String(Math.floor(remaining / 60)).padStart(2, "0")
  const seconds = String(remaining % 60).padStart(2, "0")

  if (data?.paid) {
    return (
      <p className="border-t border-[#e9e6df] pt-4 text-sm font-medium">
        Pembayaran berhasil. Terima kasih!
      </p>
    )
  }

  if (data?.canceled) {
    return <p className="text-sm text-red-700">Pesanan sudah dibatalkan.</p>
  }

  return (
    <div className="flex flex-col items-center gap-y-3 border-t border-[#e9e6df] pt-4">
      {data?.qr_url && !expired ? (
        <>
          <img
            src={data.qr_url}
            alt="Kode QRIS pembayaran"
            className="h-64 w-64"
          />
          <p className="text-xs text-[#77746d]">QR berganti dalam</p>
          <p className="font-mono text-2xl font-semibold">
            {minutes}:{seconds}
          </p>
        </>
      ) : (
        <p className="text-sm text-[#77746d]">
          {data?.error ?? "Memuat QRIS..."}
        </p>
      )}
    </div>
  )
}

export default QrisPayment