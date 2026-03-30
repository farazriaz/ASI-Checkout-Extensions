import React, { useEffect, useState, useRef } from "react";
import {
  render,
  useApi,
  useCartLines,
  BlockStack,
  Text,
  Banner,
  Select,
  InlineLayout,
  useBuyerJourneyIntercept,
  useApplyAttributeChange,
} from "@shopify/ui-extensions-react/checkout";

/**
 * Registers the Age Verification block inside Shopify Checkout
 * This section will appear dynamically if a restricted product is in cart
 */
render("Checkout::Dynamic::Render", () => <AgeVerificationExtension />);

function AgeVerificationExtension() {
  const { query } = useApi();
  const cartLines = useCartLines();
  const applyAttributeChange = useApplyAttributeChange();

  /**
   * State for selected DOB
   */
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");

  /**
   * Track if customer tried to proceed checkout (to show validation errors)
   */
  const [attemptedCheckout, setAttemptedCheckout] = useState(false);

  /**
   * Holds list of restricted products in cart with age rules
   * Example: [{ productId: '123', rule: '18+' }]
   */
  const [restrictions, setRestrictions] = useState<
    { productId: string; rule: string }[]
  >([]);

  /**
   * Keep track of last saved DOB to avoid duplicate attribute writes
   */
  const lastSavedDob = useRef<string | null>(null);

  // ---------------------------------------------
  // DEBUG: Check logged-in customer info
  // ---------------------------------------------
  useEffect(() => {
    async function checkCustomer() {
      try {
        const result = await query(`
          query {
            checkout {
              customer {
                id
                email
              }
            }
          }
        `);
        console.log("👤 Logged-in customer info:", result?.data?.checkout?.customer);
      } catch (err) {
        console.error("❌ Error fetching customer info:", err);
      }
    }
    checkCustomer();
  }, [query]);

  // ---------------------------------------------
  // Generate dropdown options for DOB
  // ---------------------------------------------
  const days = Array.from({ length: 31 }, (_, i) => ({
    label: String(i + 1),
    value: String(i + 1),
  }));

  const months = [
    "Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"
  ].map((m, i) => ({ label: m, value: String(i + 1) }));

  const years = Array.from({ length: 100 }, (_, i) => {
    const y = new Date().getFullYear() - i;
    return { label: String(y), value: String(y) };
  });

  // ---------------------------------------------
  // FETCH AGE RESTRICTIONS FROM PRODUCT METAFIELDS
  // ---------------------------------------------
  useEffect(() => {
    async function fetchRestrictions() {
      if (cartLines.length === 0) return setRestrictions([]);

      // Get product IDs from current cart
      const productIds = cartLines.map((line) => line.merchandise?.product?.id);

      // Fetch metafield for age restrictions
      const result = await query(
        `query getAgeRequirements($ids: [ID!]!) {
          nodes(ids: $ids) {
            ... on Product {
              id
              metafield(namespace: "custom", key: "Age_Verification_Requirement") {
                value
              }
            }
          }
        }`,
        { variables: { ids: productIds } }
      );

      // Only include products that actually have a restriction
      const fetchedRules =
        result?.data?.nodes
          ?.filter((p: any) => p?.metafield?.value?.trim())
          .map((p: any) => ({
            productId: p.id,
            rule: p.metafield.value.trim(),
          })) || [];

      console.log("🎯 Fetched age restrictions:", fetchedRules);
      setRestrictions(fetchedRules);
    }

    fetchRestrictions();
  }, [cartLines, query]);

  // ---------------------------------------------
  // AGE CALCULATION UTILITY
  // ---------------------------------------------
  function calculateAge(): number | null {
    if (!day || !month || !year) return null;

    const dob = new Date(Number(year), Number(month) - 1, Number(day));
    const today = new Date();

    let age = today.getFullYear() - dob.getFullYear();
    const m = today.getMonth() - dob.getMonth();
    const d = today.getDate() - dob.getDate();

    if (m < 0 || (m === 0 && d < 0)) {
      age--;
    }

    return age;
  }

  // ---------------------------------------------
  // VALIDATION AGAINST RESTRICTIONS
  // ---------------------------------------------
  function validateAge(): { valid: boolean; message?: string } {
    const age = calculateAge();

    if (!age) {
      return { valid: false, message: "Please select your full date of birth." };
    }

    // Check age against each restricted product rule
    for (const restriction of restrictions) {
      const rule = restriction.rule;
      if (rule === "18+") {
        if (age < 18) {
          return {
            valid: false,
            message: "Registrant must be over the age of 18 to proceed",
          };
        }
      } else if (rule === "14.5-17") {
        if (age < 14.5 || age >= 17.9) {
          return {
            valid: false,
            message: "The registrant must be between the ages of 14.5 and 17 to proceed",
          };
        }
      }
    }

    return { valid: true };
  }

  // ---------------------------------------------
  // WRITE DOB INTO CHECKOUT ATTRIBUTE
  // ---------------------------------------------
  useEffect(() => {
    if (!day || !month || !year) return;

    const dd = day.padStart(2, "0");
    const mm = month.padStart(2, "0");
    const dobIso = `${year}-${mm}-${dd}`;

    // Only update if DOB changed
    if (lastSavedDob.current === dobIso) return;

    console.log("📝 Writing checkout attribute customer_dob:", dobIso);

    applyAttributeChange({
      type: "updateAttribute",
      key: "customer_dob",
      value: dobIso,
    })
      .then((res) => {
        console.log("✅ checkout attribute set:", dobIso, res);
        lastSavedDob.current = dobIso;
      })
      .catch((err) => {
        console.error("❌ failed to set checkout attribute customer_dob:", err);
      });
  }, [day, month, year, applyAttributeChange]);

  // ---------------------------------------------
  // BLOCK CHECKOUT IF AGE INVALID
  // ---------------------------------------------
  useBuyerJourneyIntercept(({ canBlockProgress }) => {
    if (restrictions.length === 0) return { behavior: "allow" };

    const result = validateAge();
    if (!result.valid && canBlockProgress) {
      setAttemptedCheckout(true);
      console.log("⛔ Blocking checkout:", result.message);
      return { behavior: "block", reason: "Age restriction not met" };
    }
    return { behavior: "allow" };
  });

  const validation = validateAge();

  // ---------------------------------------------
  // RENDER DOB INPUT
  // ---------------------------------------------
  if (restrictions.length === 0) {
    console.log("🚫 No restricted products — hiding DOB field");
    return null; // nothing to show
  }

  // Show DOB selects and validation banner if needed
  return (
    <BlockStack spacing="loose">
      <Text size="medium" emphasis="bold">
        Please verify your age
      </Text>

      <InlineLayout spacing="tight">
        <Select label="Month" value={month} onChange={setMonth} options={months} />
        <Select label="Day" value={day} onChange={setDay} options={days} />
        <Select label="Year" value={year} onChange={setYear} options={years} />
      </InlineLayout>

      {attemptedCheckout && !validation.valid && (
        <Banner status="critical">{validation.message}</Banner>
      )}
    </BlockStack>
  );
}