import { loadEnv, defineConfig } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
  },
  modules: [
    {
      resolve: "@medusajs/medusa/fulfillment",
      options: {
        providers: [
          {
            resolve: "@medusajs/medusa/fulfillment-manual",
            id: "manual",
          },
          {
            resolve: "./src/modules/biteship",
            id: "biteship",
            options: {
              apiKey: process.env.BITESHIP_API_KEY,
              originPostalCode: process.env.BITESHIP_ORIGIN_POSTAL_CODE,
              originContactName: process.env.BITESHIP_ORIGIN_CONTACT_NAME,
              originContactPhone: process.env.BITESHIP_ORIGIN_CONTACT_PHONE,
              originAddress: process.env.BITESHIP_ORIGIN_ADDRESS,
              defaultWeightGrams: Number(
                process.env.BITESHIP_DEFAULT_WEIGHT_GRAMS ?? 500,
              ),
              fallbackPrice: Number(
                process.env.BITESHIP_FALLBACK_PRICE ?? 20000,
              ),
            },
          },
        ],
      },
    },
  ],
});