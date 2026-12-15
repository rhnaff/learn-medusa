import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils";
import type { FulfillmentOption, Logger } from "@medusajs/framework/types";

type InjectedDependencies = {
  logger: Logger;
};

type Options = {
  apiKey: string;
  originPostalCode: string;
  defaultWeightGrams?: number;
  fallbackPrice?: number;
};

const BASE_URL = "https://api.biteship.com";
const CACHE_TTL_MS = 10 * 60 * 1000;

// Kode kurir mengikuti contoh di dokumentasi Biteship.
// Starter hanya mengizinkan 3 kurir aktif, jadi mulai dengan tiga ini.
const COURIERS = [
  { code: "jne", name: "JNE" },
  { code: "jnt", name: "J&T Express" },
  { code: "sicepat", name: "SiCepat" },
];

const isPostalCode = (value: unknown): value is string =>
  typeof value === "string" && /^\d{5}$/.test(value.trim());

// Error dari Biteship. useFallback = true hanya kalau Biteship tidak bisa
// dihubungi atau sedang bermasalah (bukan karena data kita salah).
class BiteshipError extends Error {
  useFallback: boolean;

  constructor(message: string, useFallback = false) {
    super(message);
    this.useFallback = useFallback;
  }
}

class BiteshipFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "biteship";

  protected logger_: Logger;
  protected options_: Options;
  // Cache supaya tarif yang sama tidak diminta berulang (tiap request rates berbayar).
  protected cache_ = new Map<string, { price: number; expires: number }>();

  constructor({ logger }: InjectedDependencies, options: Options) {
    super();
    this.logger_ = logger;
    this.options_ = options;

    logger.info(
      `[biteship] provider dimuat | apiKey terisi: ${Boolean(
        options?.apiKey,
      )} | asal: ${options?.originPostalCode}`,
    );
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return COURIERS.map((courier) => ({
      id: `biteship-${courier.code}`,
      name: `${courier.name} (Biteship)`,
      courier: courier.code,
      is_return: false,
    }));
  }

  async canCalculate(): Promise<boolean> {
    return true;
  }

  async validateOption(): Promise<boolean> {
    return true;
  }

  async validateFulfillmentData(
    optionData: any,
    data: any,
    context: any,
  ): Promise<any> {
    return { ...(data ?? {}), courier: this.courierFrom(optionData) };
  }

  async calculatePrice(
    optionData: any,
    data: any,
    context: any,
  ): Promise<{
    calculated_amount: number;
    is_calculated_price_tax_inclusive: boolean;
  }> {
    const fallback = Number(this.options_.fallbackPrice ?? 20000);

    try {
      const price = await this.fetchPrice(optionData, context);

      return {
        calculated_amount: price,
        is_calculated_price_tax_inclusive: true,
      };
    } catch (e: any) {
      // Biteship tidak bisa dihubungi / error server: pakai harga cadangan
      if (e instanceof BiteshipError && e.useFallback) {
        this.logger_.warn(
          `[biteship] Biteship bermasalah, memakai harga cadangan Rp${fallback}: ${e.message}`,
        );

        return {
          calculated_amount: fallback,
          is_calculated_price_tax_inclusive: true,
        };
      }

      // Data bermasalah (kode pos ditolak, kurir belum aktif, dst.):
      // opsi ini dinonaktifkan di checkout, tidak diberi harga palsu.
      this.logger_.warn(
        `[biteship] tarif ${this.courierFrom(optionData)} tidak tersedia: ${e?.message}`,
      );

      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Tarif tidak tersedia: ${e?.message}`,
      );
    }
  }

  // Tahap 1: belum membuat pengiriman di Biteship. Fulfillment di admin
  // tetap bisa dibuat dan ditandai dikirim secara manual.
  async createFulfillment(): Promise<any> {
    return { data: {}, labels: [] };
  }

  async cancelFulfillment(): Promise<any> {
    return {};
  }

  async createReturnFulfillment(): Promise<any> {
    return { data: {}, labels: [] };
  }

  async getFulfillmentDocuments(): Promise<any> {
    return [];
  }

  async getReturnDocuments(): Promise<any> {
    return [];
  }

  async getShipmentDocuments(): Promise<any> {
    return [];
  }

  async retrieveDocuments(): Promise<any> {
    return;
  }

  // ---------- helper ----------

  protected courierFrom(optionData: any): string {
    return String(
      optionData?.courier ??
        String(optionData?.id ?? "").replace("biteship-", ""),
    );
  }

  protected async fetchPrice(optionData: any, context: any): Promise<number> {
    const courier = this.courierFrom(optionData);
    if (!courier)
      throw new BiteshipError(
        "kode kurir tidak ditemukan pada shipping option",
      );

    const destination = context?.shipping_address?.postal_code;
    if (!isPostalCode(destination)) {
      throw new BiteshipError(
        `kode pos tujuan tidak valid (${String(destination)})`,
      );
    }

    const fromLocation = context?.from_location?.address?.postal_code;
    const origin = isPostalCode(fromLocation)
      ? fromLocation.trim()
      : String(this.options_.originPostalCode ?? "");
    if (!isPostalCode(origin)) {
      throw new BiteshipError(
        "kode pos asal belum diisi (BITESHIP_ORIGIN_POSTAL_CODE)",
      );
    }

    const defaultWeight = Number(this.options_.defaultWeightGrams ?? 500);
    const items = (context?.items ?? [])
      .filter((item: any) => item?.requires_shipping !== false)
      .map((item: any) => {
        const quantity = Math.max(1, Number(item?.quantity ?? 1));
        const weight =
          Number(item?.variant?.weight ?? item?.product?.weight ?? 0) ||
          defaultWeight;
        return {
          name: String(item?.title ?? "Produk"),
          value: Math.round(Number(item?.unit_price ?? 0)),
          weight,
          quantity,
        };
      });

    if (items.length === 0)
      throw new BiteshipError("tidak ada item yang perlu dikirim");

    const cacheKey = JSON.stringify([
      courier,
      origin,
      destination.trim(),
      items,
    ]);
    const cached = this.cache_.get(cacheKey);
    if (cached && cached.expires > Date.now()) return cached.price;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    let response: Response;
    try {
      response = await fetch(`${BASE_URL}/v1/rates/couriers`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.options_.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          origin_postal_code: Number(origin),
          destination_postal_code: Number(destination.trim()),
          couriers: courier,
          items,
        }),
        signal: controller.signal,
      });
    } catch (e: any) {
      // Jaringan putus atau timeout: boleh pakai harga cadangan
      throw new BiteshipError(
        `Biteship tidak dapat dihubungi: ${e?.message}`,
        true,
      );
    } finally {
      clearTimeout(timer);
    }

    const body: any = await response.json().catch(() => ({}));

    if (!response.ok) {
      const serverProblem = response.status >= 500 || response.status === 429;

      throw new BiteshipError(
        `Biteship ${response.status}: ${body?.error ?? body?.message ?? "error"}`,
        serverProblem,
      );
    }

    const pricing: any[] = Array.isArray(body?.pricing) ? body.pricing : [];
    const forCourier = pricing.filter(
      (p) =>
        String(p?.courier_code ?? p?.company ?? "").toLowerCase() === courier,
    );
    const prices = forCourier
      .map((p) => Number(p?.price))
      .filter((n) => Number.isFinite(n) && n > 0);

    if (prices.length === 0) {
      throw new BiteshipError(
        `tidak ada tarif untuk kurir ${courier} pada rute ini`,
      );
    }

    // Sementara: ambil layanan termurah dari kurir itu.
    const price = Math.min(...prices);
    this.cache_.set(cacheKey, { price, expires: Date.now() + CACHE_TTL_MS });
    return price;
  }
}

export default BiteshipFulfillmentProviderService;
