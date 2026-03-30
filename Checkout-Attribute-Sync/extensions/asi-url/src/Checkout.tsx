import {
  render,
  useCartLines,
  useApplyAttributeChange,
  useEmail,
  useMetafields,
} from "@shopify/ui-extensions-react/checkout";
import { useEffect, useRef } from "react";

/**
 * Registers the checkout block extension.
 * This runs silently in the background — no visible UI.
 */
render("purchase.checkout.block.render", () => <App />);

function App() {
  const cartLines = useCartLines(); // get current items in cart
  const applyAttributeChange = useApplyAttributeChange(); // Shopify API to update checkout attributes
  const email = useEmail(); // current customer email

  // fetch custom metafields from "checkoutblocks" namespace
  const metafields = useMetafields({ namespace: "checkoutblocks" });

  // 🔒 Track if redirect_url is already set (prevent multiple writes)
  const hasSetProduct = useRef(false);

  // 🔒 Track last DOB value to avoid unnecessary writes
  const lastDob = useRef<string | null>(null);

  // ---------------------------------------------
  // SET REDIRECT URL BASED ON FIRST PRODUCT TYPE
  // ---------------------------------------------
  useEffect(() => {
    if (!cartLines || cartLines.length === 0) return;
    if (hasSetProduct.current) return;

    const firstLine = cartLines[0];
    const product = (firstLine.merchandise as any)?.product;
    const productType = product?.productType;

    if (productType) {
      // Redirect URL is dynamically built using product type
      const redirectUrl = `${productType}.asicourse.com`;

      applyAttributeChange({
        type: "updateAttribute",
        key: "redirect_url",
        value: redirectUrl,
      });

      console.log("✅ redirect_url set:", redirectUrl);
      hasSetProduct.current = true; // mark as set to prevent duplicates
    }
  }, [cartLines, applyAttributeChange]);

  // ---------------------------------------------
  // SYNC CUSTOMER EMAIL TO CHECKOUT ATTRIBUTE
  // ---------------------------------------------
  useEffect(() => {
    if (!email) return;

    applyAttributeChange({
      type: "updateAttribute",
      key: "customer_email",
      value: email,
    });

    console.log("✅ customer_email updated:", email);
  }, [email, applyAttributeChange]);

  // ---------------------------------------------
  // SYNC DATE OF BIRTH (DOB) FROM METAFIELDS
  // ---------------------------------------------
  useEffect(() => {
    if (!metafields || metafields.length === 0) return;

    // Find DOB metafield
    const dobField = metafields.find(
      (m) => m.key === "date_of_birth" && m.namespace === "checkoutblocks"
    );

    // Only update if value changed
    if (dobField?.value && dobField.value !== lastDob.current) {
      console.log("🎂 DOB updated:", dobField.value);

      applyAttributeChange({
        type: "updateAttribute",
        key: "dob",
        value: dobField.value,
      });

      lastDob.current = dobField.value; // save last value
    }
  }, [metafields, applyAttributeChange]);

  return null; // no UI
}