"use server"

import { sdk } from "@lib/config"
import { getAuthHeaders } from "./cookies"

export type QrisStatus = {
  canceled?: boolean
  paid?: boolean
  qr_url?: string
  expires_at?: number
  error?: string
}

export const getQris = async (orderId: string): Promise<QrisStatus> => {
  const headers = {
    ...(await getAuthHeaders()),
  }

  return sdk.client
    .fetch<QrisStatus>(`/store/orders/${orderId}/qris`, {
      method: "POST",
      headers,
      cache: "no-store",
    })
    .catch((err) => ({
      error: `QRIS gagal (${err?.status ?? "tanpa status"}): ${err?.message}`,
    }))
}
