 Riset Pembayaran


1. Perbandingan payment gateway

Angka di bawah berasal dari situs pembanding pihak ketiga dan halaman gateway. Tarif bisa berubah, jadi verifikasi di halaman resmi masing-masing sebelum dipakai untuk produksi. Sebagian besar belum termasuk PPN 11%.

| Metode | Midtrans | DOKU | Xendit (tarif list) |
|---|---|---|---|
| Virtual Account | Rp4.000 | Rp4.000 (BCA Rp4.500) | Rp9.000 + Rp4.000 biaya proses |
| QRIS | 0,7% | 0,7%; 0% sampai Rp100.000 (keputusan BI berlaku 1 Okt 2026) | lebih mahal pada simulasi pembanding |
| GoPay | 2% | - | - |
| OVO / DANA | 1,5% | - | - |
| Kartu | 2,9% + Rp2.000 | 2,8% + Rp2.000 | - |
| Biaya bulanan | tidak ada | tidak ada (produk tertentu) | minimum USD 50 per laporan pembanding |

Catatan: biaya hanya dikenakan pada transaksi yang berhasil. Midtrans tidak memungut biaya setup atau integrasi.

2. Syarat usaha

- Midtrans: akun baru otomatis masuk mode Sandbox. Fitur sungguhan (Production) terbuka setelah aktivasi. Website atau aplikasi harus aktif, sesuai kategori bisnis, memuat informasi produk yang jelas, dan harga dalam Rupiah. Jika belum punya website, bisa memakai URL media sosial atau katalog produk. Dokumen legal bergantung pada jenis usaha.
- DOKU: mewajibkan upload dokumen legal sesuai tipe akun bisnis, misalnya NIB dan akta pendirian untuk badan usaha.
- Untuk proyek ini: integrasi memakai Sandbox. Go-live membutuhkan legalitas usaha nyata dari pemilik toko.

3. Plugin Medusa v2

Tidak ditemukan plugin resmi Midtrans, Xendit, atau DOKU untuk Medusa v2. Medusa hanya menyertakan Stripe sebagai provider resmi, dan processor lain memakai plugin komunitas atau custom payment provider. Plugin komunitas medusa-payment-doit ada, tetapi untuk doit.id, bukan Midtrans.

Keputusan: Midtrans, dibuat sebagai custom payment provider (extend `AbstractPaymentProvider`) dengan webhook notifikasi.

4. Status implementasi

| Metode | Status | Catatan |
|---|---|---|
| Transfer bank manual | Selesai | Tampil nomor rekening, upload bukti, verifikasi admin, auto-cancel |
| QRIS | Selesai (Sandbox) | QR sesuai nominal, hitung mundur 5 menit lalu QR berganti |
| COD | Selesai | Batas nilai Rp1.000.000 (checkout dan validasi backend) |
| Virtual Account bank | Rencana lanjutan | Belum ada di project |
| GoPay / e-wallet | Rencana lanjutan | Belum ada di project |
| Kartu kredit/debit | Rencana lanjutan | Belum ada di project |

VA, GoPay, dan kartu belum dibangun. Riset perbandingan sudah selesai, dan Midtrans dapat menambah channel tersebut lewat custom provider yang sama. VA bank paling masuk akal didahulukan karena biayanya paling murah dan alurnya mirip QRIS.

5. Transfer manual: verifikasi dan auto-cancel

- Alur: pembeli memilih transfer, melihat nomor rekening, mengunggah bukti, lalu order menunggu verifikasi admin.
- Verifikasi bukti dilakukan di Admin: [ISI SESUAI KODE: nama halaman/widget Admin].
- Auto-cancel: order yang tidak dibayar dibatalkan otomatis setelah batas waktu. Pengujian memakai 2 menit. Nilai produksi: [ISI: misalnya 24 jam] dan diatur lewat `.env`.

6. Aturan COD

- Batas nilai: Rp1.000.000. Di atas itu, COD nonaktif di checkout dan ditolak backend dengan pesan error.
- Kurir yang mendukung COD di Biteship: JNE, SiCepat, AnterAja, SAP, TIKI, ID Express. COD harus diaktifkan per kurir di akun Biteship. J&T muncul di tabel COD Biteship, tetapi daftar antar halaman tidak konsisten, jadi cek di dashboard.
- Risiko order ditolak: paket kembali dan ongkir jadi tanggungan penjual. Biaya retur berbeda per kurir: SiCepat gratis, JNE dan TIKI menagih 100% ongkos rute pulang untuk COD.
- Aturan yang diadopsi (mengacu praktik marketplace): pembeli tidak membuka paket sebelum membayar ke kurir. Jika menolak tanpa membuka paket, tidak perlu bayar. Jika sudah dibuka, bayar dulu lalu ajukan komplain lewat jalur resmi.
- Usulan: tandai pelanggan yang berulang kali menolak COD.

7. Variabel environment terkait

Lihat `apps/backend/.env.template`: [ISI SESUAI KODE: nama variabel Midtrans, batas COD, batas waktu auto-cancel]. Nilai rahasia tidak boleh masuk repo, saya kirim lewat zip