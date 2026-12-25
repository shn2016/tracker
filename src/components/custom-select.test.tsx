import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CustomSelect } from "@/components/custom-select";

describe("CustomSelect", () => {
  it("renders a custom trigger and hidden form value", () => {
    const html = renderToStaticMarkup(
      <CustomSelect
        label="Sort"
        name="sort"
        options={[
          { value: "checked-desc", label: "Recently updated" },
          { value: "price-asc", label: "Price: low to high" },
        ]}
        value="price-asc"
      />,
    );

    expect(html).toContain('name="sort"');
    expect(html).toContain('type="hidden"');
    expect(html).toContain('value="price-asc"');
    expect(html).toContain("Price: low to high");
    expect(html).not.toContain("<select");
  });
});
