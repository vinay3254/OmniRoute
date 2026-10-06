// src/app/(dashboard)/dashboard/model-compare/page.tsx
// Server component shell — delegates to the ModelCompareClient client component.

import ModelCompareClient from "./ModelCompareClient";

export const dynamic = "force-dynamic";

export default function ModelComparePage() {
  return <ModelCompareClient />;
}
