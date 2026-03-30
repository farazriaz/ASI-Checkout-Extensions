import React, { useEffect, useState } from "react";
import {
  reactExtension,
  useApi,
  useCartLines,
  BlockStack,
  Grid,
  View,
  Text,
  Button,
  Image,
  Divider,
} from "@shopify/ui-extensions-react/checkout";

/**
 * Converts number into price format for display (e.g. 10 → $10.00)
 */
function formatPrice(amount) {
  const num = parseFloat(amount);
  return `$${num.toFixed(2)}`;
}

/**
 * Registers this block inside Shopify Checkout
 * This section will appear as an "Add-on / Upsell" area
 */
export default reactExtension("purchase.checkout.block.render", () => (
  <AddonExtension />
));

function AddonExtension() {
  /**
   * Shopify tools:
   * - query → fetch product data (addons, affiliate info)
   * - applyCartLinesChange → add/remove items from cart
   */
  const { query, applyCartLinesChange } = useApi();

  /**
   * Current cart items in checkout
   */
  const cartLines = useCartLines();

  /**
   * Stores list of addon products (upsell items)
   */
  const [addons, setAddons] = useState([]);

  /**
   * Tracks which button is loading (for better UX)
   */
  const [loadingId, setLoadingId] = useState(null);

  /**
   * Affiliate name (optional branding or partner info)
   */
  const [affiliateName, setAffiliateName] = useState("");

  // ---------------------------------------------
  // FETCH ADDONS + AFFILIATE INFO
  // ---------------------------------------------
  useEffect(() => {
    async function fetchAddonsAndAffiliate() {
      /**
       * Get product ID from first item in cart
       * (Assumes addons are tied to main product)
       */
      const productId = cartLines[0]?.merchandise?.product?.id;

      if (!productId) {
        setAddons([]);
        setAffiliateName("");
        return;
      }

      try {
        /**
         * Step 1:
         * Fetch metafields from Shopify
         *
         * - addon_products → contains list of addon product IDs
         * - Affiliate_Name → optional label shown to customer
         */
        const resp = await query(
          `query productAddonMeta($id: ID!) {
            node(id: $id) {
              ... on Product {
                addonMetafield: metafield(namespace: "custom", key: "addon_products") {
                  value
                }
                affiliateName: metafield(namespace: "custom", key: "Affiliate_Name") {
                  value
                }
              }
            }
          }`,
          { variables: { id: productId } }
        );

        const node = resp?.data?.node;

        const addonValues = node?.addonMetafield?.value;
        const affiliateValue = node?.affiliateName?.value;

        /**
         * Save affiliate name (if exists)
         */
        setAffiliateName(affiliateValue || "");

        /**
         * If no addons configured → hide section
         */
        if (!addonValues) {
          setAddons([]);
          return;
        }

        /**
         * Convert stored JSON string into array of product IDs
         */
        const addonIds = JSON.parse(addonValues);

        /**
         * Step 2:
         * Fetch addon product details (title, image, price)
         */
        const addonResp = await query(
          `query addonProducts($ids: [ID!]!) {
            nodes(ids: $ids) {
              ... on Product {
                id
                title
                featuredImage {
                  url(transform: { maxWidth: 48, maxHeight: 48 })
                  altText
                }
                variants(first: 1) {
                  nodes {
                    id
                    title
                    price {
                      amount
                      currencyCode
                    }
                  }
                }
              }
            }
          }`,
          { variables: { ids: addonIds } }
        );

        /**
         * Save addon products to display in checkout
         */
        setAddons(addonResp?.data?.nodes || []);
      } catch (err) {
        console.error("Error fetching addons + affiliate name:", err);
        setAddons([]);
        setAffiliateName("");
      }
    }

    fetchAddonsAndAffiliate();
  }, [cartLines, query]);

  // ---------------------------------------------
  // ADD / REMOVE ADDON (USER ACTIONS)
  // ---------------------------------------------

  /**
   * Adds selected addon to cart
   * (Increases order value)
   */
  async function addAddon(variantId) {
    setLoadingId(variantId);

    await applyCartLinesChange({
      type: "addCartLine",
      merchandiseId: variantId,
      quantity: 1,
    });

    setLoadingId(null);
  }

  /**
   * Removes addon from cart
   * (Allows user to undo selection)
   */
  async function removeAddon(variantId) {
    const lineId = cartLines.find(
      (line) => line.merchandise.id === variantId
    )?.id;

    if (!lineId) return;

    setLoadingId(variantId);

    await applyCartLinesChange({
      type: "removeCartLine",
      id: lineId,
    });

    setLoadingId(null);
  }

  // ---------------------------------------------
  // UI RENDERING
  // ---------------------------------------------

  /**
   * If no addons exist → do not show section at all
   */
  if (addons.length === 0) return null;

  return (
    <BlockStack spacing="loose">

      {/* Optional Affiliate / Partner Label */}
      {affiliateName && (
        <View padding="tight" inlineAlignment="start">
          <Text size="medium" emphasis="bold">
            {affiliateName}
          </Text>
        </View>
      )}

      {/* Main Upsell Section */}
      <BlockStack
        spacing="tight"
        padding="extraLoose"
        cornerRadius="base"
        background="subdued"
      >
        <Text size="medium" emphasis="bold">
          Upgrade Your Experience
        </Text>

        <Divider />

        {addons.map((product) => {
          const variant = product.variants?.nodes?.[0];

          return (
            <Grid
              key={variant.id}
              columns={["auto", "1fr", "auto"]}
              spacing="loose"
              blockAlignment="center"
            >
              {/* Product Image */}
              <Image
                source={product.featuredImage?.url}
                description={product.featuredImage?.altText || product.title}
                width={48}
                height={48}
              />

              {/* Product Info */}
              <BlockStack spacing="extraTight" inlineAlignment="start">
                <Text size="medium">
                  Listen to Your Course | Audio Upgrade
                </Text>

                <Text size="medium" emphasis="bold">
                  {formatPrice(variant?.price.amount)}
                </Text>
              </BlockStack>

              {/* Add / Remove Button */}
              {cartLines.some(
                (line) => line.merchandise.id === variant.id
              ) ? (
                /**
                 * If already added → allow removal
                 */
                <Button
                  kind="plain"
                  appearance="monochrome"
                  loading={loadingId === variant.id}
                  onPress={() => removeAddon(variant.id)}
                >
                  Added to Cart
                </Button>
              ) : (
                /**
                 * Add button (primary upsell action)
                 */
                <View
                  padding="loose"
                  border="base"
                  borderWidth="medium"
                  cornerRadius="small"
                >
                  <Button
                    kind="plain"
                    appearance="monochrome"
                    loading={loadingId === variant.id}
                    onPress={() => addAddon(variant.id)}
                  >
                    <Text size="medium" emphasis="bold">
                      Add&nbsp;+
                    </Text>
                  </Button>
                </View>
              )}
            </Grid>
          );
        })}
      </BlockStack>
    </BlockStack>
  );
}