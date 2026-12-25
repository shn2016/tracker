import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CheckDueProductsButton } from "@/components/check-due-products-button";

describe("CheckDueProductsButton", () => {
  it("renders a grouped due-product check action", () => {
    const html = renderToStaticMarkup(<CheckDueProductsButton dueCount={3} />);

    expect(html).toContain("Check due");
    expect(html).toContain("3 due");
    expect(html).toContain('type="submit"');
  });
});
