import { MedusaContainer } from "@medusajs/framework";
import { DEFAULT_REGION_STORE_POLICIES } from "../lib/region-store-policies";
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils";
import {
  createApiKeysWorkflow,
  createInventoryLevelsWorkflow,
  createProductCategoriesWorkflow,
  createProductOptionsWorkflow,
  createProductsWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  createStoresWorkflow,
  createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows";

// ====== PENGATURAN (ubah di sini) ======
const COUNTRY_CODE = "id";
// PPN dalam persen. Isi 0 kalau usaha belum memungut PPN (belum PKP).
const PPN_RATE = 11;
// Dipakai hanya kalau provider Biteship belum termuat saat seed berjalan.
const FLAT_SHIPPING_PRICE = 15000;
// Stok awal per variant (angka kecil supaya masalah stok terlihat saat uji).
const INITIAL_STOCK = 50;
// Alamat gudang: GANTI dengan alamat gudang sungguhan.
const WAREHOUSE = {
  name: "Gudang Utama Velora",
  address_1: "Jl. Velora Raya No. 12",
  city: "Jakarta Selatan",
  province: "DKI Jakarta",
  postal_code: "12130",
};
const COURIERS = [
  { code: "jne", name: "JNE" },
  { code: "jnt", name: "J&T Express" },
  { code: "sicepat", name: "SiCepat" },
];
// =======================================

const SIZES = ["S", "M", "L", "XL"];

const sizeVariants = (sku: string, price: number) =>
  SIZES.map((size) => ({
    title: size,
    sku: `${sku}-${size}`,
    options: { Ukuran: size },
    prices: [{ amount: price, currency_code: "idr" }],
  }));

export default async function initial_data_seed({
  container,
}: {
  container: MedusaContainer;
}) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER);
  const link = container.resolve(ContainerRegistrationKeys.LINK);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT,
  );

  const countries = [COUNTRY_CODE];

  logger.info("Seeding store data...");
  const {
    result: [defaultSalesChannel],
  } = await createSalesChannelsWorkflow(container).run({
    input: {
      salesChannelsData: [
        {
          name: "Default Sales Channel",
          description: "Created by Medusa",
        },
      ],
    },
  });

  const {
    result: [publishableApiKey],
  } = await createApiKeysWorkflow(container).run({
    input: {
      api_keys: [
        {
          title: "Default Publishable API Key",
          type: "publishable",
          created_by: "",
        },
      ],
    },
  });

  await linkSalesChannelsToApiKeyWorkflow(container).run({
    input: {
      id: publishableApiKey.id,
      add: [defaultSalesChannel.id],
    },
  });

  const {
    result: [store],
  } = await createStoresWorkflow(container).run({
    input: {
      stores: [
        {
          name: "Default Store",
          supported_currencies: [
            {
              currency_code: "idr",
              is_default: true,
              is_tax_inclusive: true,
            },
          ],
          default_sales_channel_id: defaultSalesChannel.id,
        },
      ],
    },
  });

  logger.info("Seeding region data...");
  const { result: regionResult } = await createRegionsWorkflow(container).run({
    input: {
      regions: [
        {
          name: "Indonesia",
          currency_code: "idr",
          countries,
          payment_providers: ["pp_system_default"],
          automatic_taxes: PPN_RATE > 0,
          is_tax_inclusive: true,
          metadata: DEFAULT_REGION_STORE_POLICIES,
        },
      ],
    },
  });
  const region = regionResult[0];
  logger.info("Finished seeding regions.");

  logger.info("Seeding tax regions...");
  await createTaxRegionsWorkflow(container).run({
    input: countries.map((country_code) => ({
      country_code,
      provider_id: "tp_system",
      ...(PPN_RATE > 0
        ? {
            default_tax_rate: {
              rate: PPN_RATE,
              code: "PPN",
              name: "PPN",
            },
          }
        : {}),
    })),
  });
  logger.info("Finished seeding tax regions.");

  logger.info("Seeding stock location data...");
  const { result: stockLocationResult } = await createStockLocationsWorkflow(
    container,
  ).run({
    input: {
      locations: [
        {
          name: WAREHOUSE.name,
          address: {
            address_1: WAREHOUSE.address_1,
            city: WAREHOUSE.city,
            province: WAREHOUSE.province,
            postal_code: WAREHOUSE.postal_code,
            country_code: COUNTRY_CODE.toUpperCase(),
          },
        },
      ],
    },
  });
  const stockLocation = stockLocationResult[0];

  // Jadikan gudang ini lokasi default toko.
  try {
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: { default_location_id: stockLocation.id },
      },
    });
  } catch (e: any) {
    logger.warn(
      `Default location tidak bisa diatur otomatis (${e?.message}). Atur manual di Settings > Store.`,
    );
  }

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_provider_id: "manual_manual",
    },
  });

  // Provider Biteship hanya ada kalau modulnya termuat (medusa-config.ts).
  const providers: any[] =
    await fulfillmentModuleService.listFulfillmentProviders();
  const biteship = providers.find((p) => String(p.id).includes("biteship"));

  if (biteship) {
    await link.create({
      [Modules.STOCK_LOCATION]: {
        stock_location_id: stockLocation.id,
      },
      [Modules.FULFILLMENT]: {
        fulfillment_provider_id: biteship.id,
      },
    });
  } else {
    logger.warn(
      "Provider Biteship tidak ditemukan. Dibuat ongkir flat sementara; hubungkan Biteship dan buat shipping option kurir lewat admin.",
    );
  }

  logger.info("Seeding fulfillment data...");
  // This is created by a migration script in core.
  const { data: shippingProfileResult } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  });
  const shippingProfile = shippingProfileResult[0];

  const fulfillmentSet = await fulfillmentModuleService.createFulfillmentSets({
    name: `${WAREHOUSE.name} delivery`,
    type: "shipping",
    service_zones: [
      {
        name: "Indonesia",
        geo_zones: [
          {
            country_code: COUNTRY_CODE,
            type: "country",
          },
        ],
      },
    ],
  });

  await link.create({
    [Modules.STOCK_LOCATION]: {
      stock_location_id: stockLocation.id,
    },
    [Modules.FULFILLMENT]: {
      fulfillment_set_id: fulfillmentSet.id,
    },
  });

  const rules = [
    { attribute: "enabled_in_store", value: "true", operator: "eq" },
    { attribute: "is_return", value: "false", operator: "eq" },
  ];

  const shippingOptions: any[] = biteship
    ? COURIERS.map((courier) => ({
        name: courier.name,
        price_type: "calculated",
        provider_id: biteship.id,
        service_zone_id: fulfillmentSet.service_zones[0].id,
        shipping_profile_id: shippingProfile.id,
        type: {
          label: "Reguler",
          description: "Tarif dihitung otomatis oleh Biteship.",
          code: `standard-${courier.code}`,
        },
        data: {
          id: `biteship-${courier.code}`,
          name: `${courier.name} (Biteship)`,
          courier: courier.code,
          is_return: false,
        },
        rules,
      }))
    : [
        {
          name: "Pengiriman Standar",
          price_type: "flat",
          provider_id: "manual_manual",
          service_zone_id: fulfillmentSet.service_zones[0].id,
          shipping_profile_id: shippingProfile.id,
          type: {
            label: "Reguler",
            description: "Dikirim dalam 2–3 hari.",
            code: "standard",
          },
          prices: [
            { currency_code: "idr", amount: FLAT_SHIPPING_PRICE },
            { region_id: region.id, amount: FLAT_SHIPPING_PRICE },
          ],
          rules,
        },
      ];

  await createShippingOptionsWorkflow(container).run({
    input: shippingOptions,
  });
  logger.info("Finished seeding fulfillment data.");

  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: {
      id: stockLocation.id,
      add: [defaultSalesChannel.id],
    },
  });
  logger.info("Finished seeding stock location data.");

  logger.info("Seeding product data...");

  const { result: categoryResult } = await createProductCategoriesWorkflow(
    container,
  ).run({
    input: {
      product_categories: [
        { name: "Kaos", is_active: true },
        { name: "Sweater", is_active: true },
        { name: "Celana", is_active: true },
        { name: "Celana Pendek", is_active: true },
      ],
    },
  });

  const { result: productOptionsResult } = await createProductOptionsWorkflow(
    container,
  ).run({
    input: {
      product_options: [
        { title: "Ukuran", values: ["S", "M", "L", "XL"] },
        { title: "Warna", values: ["Hitam", "Putih"] },
      ],
    },
  });
  const sizeOption = productOptionsResult.find((o) => o.title === "Ukuran")!;
  const colorOption = productOptionsResult.find((o) => o.title === "Warna")!;

  const IMG = "https://medusa-public-images.s3.eu-west-1.amazonaws.com";

  await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Kaos Medusa",
          category_ids: [categoryResult.find((cat) => cat.name === "Kaos")!.id],
          description:
            "Kaos berbahan katun berkualitas yang lembut dan nyaman digunakan. Cocok untuk melengkapi gaya kasual sehari-hari.",
          handle: "t-shirt",
          weight: 400,
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
          images: [
            { url: `${IMG}/tee-black-front.png` },
            { url: `${IMG}/tee-black-back.png` },
            { url: `${IMG}/tee-white-front.png` },
            { url: `${IMG}/tee-white-back.png` },
          ],
          options: [{ id: sizeOption.id }, { id: colorOption.id }],
          variants: SIZES.flatMap((size) =>
            [
              { color: "Hitam", code: "BLACK" },
              { color: "Putih", code: "WHITE" },
            ].map(({ color, code }) => ({
              title: `${size} / ${color}`,
              sku: `SHIRT-${size}-${code}`,
              options: { Ukuran: size, Warna: color },
              prices: [{ amount: 99000, currency_code: "idr" }],
            })),
          ),
          sales_channels: [{ id: defaultSalesChannel.id }],
        },
        {
          title: "Sweater Medusa",
          category_ids: [
            categoryResult.find((cat) => cat.name === "Sweater")!.id,
          ],
          description:
            "Sweater berbahan lembut dan nyaman dengan desain kasual yang stylish. Cocok digunakan untuk aktivitas sehari-hari.",
          handle: "sweatshirt",
          weight: 400,
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
          images: [
            { url: `${IMG}/sweatshirt-vintage-front.png` },
            { url: `${IMG}/sweatshirt-vintage-back.png` },
          ],
          options: [{ id: sizeOption.id }],
          variants: sizeVariants("SWEATSHIRT", 199000),
          sales_channels: [{ id: defaultSalesChannel.id }],
        },
        {
          title: "Celana Jogger Medusa",
          category_ids: [
            categoryResult.find((cat) => cat.name === "Celana")!.id,
          ],
          description:
            "Celana jogger berbahan nyaman dengan desain kasual yang stylish. Cocok dipadukan dengan berbagai outfit sehari-hari.",
          handle: "sweatpants",
          weight: 400,
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
          images: [
            { url: `${IMG}/sweatpants-gray-front.png` },
            { url: `${IMG}/sweatpants-gray-back.png` },
          ],
          options: [{ id: sizeOption.id }],
          variants: sizeVariants("SWEATPANTS", 179000),
          sales_channels: [{ id: defaultSalesChannel.id }],
        },
        {
          title: "Celana Pendek Medusa",
          category_ids: [
            categoryResult.find((cat) => cat.name === "Celana Pendek")!.id,
          ],
          description:
            "Celana pendek berbahan katun yang nyaman dan ringan. Cocok digunakan untuk aktivitas santai sehari-hari.",
          handle: "shorts",
          weight: 400,
          status: ProductStatus.PUBLISHED,
          shipping_profile_id: shippingProfile.id,
          images: [
            { url: `${IMG}/shorts-vintage-front.png` },
            { url: `${IMG}/shorts-vintage-back.png` },
          ],
          options: [{ id: sizeOption.id }],
          variants: sizeVariants("SHORTS", 129000),
          sales_channels: [{ id: defaultSalesChannel.id }],
        },
      ],
    },
  });
  logger.info("Finished seeding product data.");

  logger.info("Seeding inventory levels.");

  const { data: inventoryItems } = await query.graph({
    entity: "inventory_item",
    fields: ["id"],
  });

  await createInventoryLevelsWorkflow(container).run({
    input: {
      inventory_levels: inventoryItems.map((item) => ({
        location_id: stockLocation.id,
        stocked_quantity: INITIAL_STOCK,
        inventory_item_id: item.id,
      })),
    },
  });

  logger.info("Finished seeding inventory levels data.");
}
