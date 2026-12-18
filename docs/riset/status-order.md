Status Order: Versi Pelanggan dan Status Medusa

1. Pemetaan

Medusa v2 memisahkan tiga status: status (order), payment_status, dan fulfillment_status. Storefront menggabungkannya menjadi satu label yang mudah dipahami pelanggan. Nilai status dicocokkan dengan versi Medusa yang terpasang.

1. Menunggu Pembayaran : Order (Pending), Pembayaran (not_paid), atau (awaiting) transfer atau qris blm di bayar
2. Menunggu Verifikasi : transfer: bukti sudah diunggah, belum di setujui admin (di tandai di metadata)
3. Diproses : payment (captured) atau order COD dan fulfillment (not_fulfilled) atau (fulfilled) sedang di kemas
4. Dikirim : fulfillment (shipped)
5. Selesai : fullfillment (delivered) atau orde (completed)
6. Dibatalkan : order (canceled) termasuk auto cancel transfer yang tidak di bayar

2. Perbedaan per metode bayar

- Transfer: menunggu pembayaran, menunggu verifikasi, diproses lalu seterusnya. Tidak di bayar dalam batas waktu menjadi di batalkan
- Qris: Menunggu pembayaran, lalu otomatis diproses setelah notifikasi pembayaran masuk
- COD: langsung di proses (tidak ada tahap menunggu bayar) Pembayaran tercatat setelah kurir menyetor