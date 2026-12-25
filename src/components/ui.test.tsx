import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Button, IconButton, TextField } from "@/components/ui";

describe("ui primitives", () => {
  it("renders primary buttons with shared Tailwind token classes", () => {
    const html = renderToStaticMarkup(
      <Button icon={<span data-testid="icon" />} type="submit" variant="primary">
        Track URL
      </Button>,
    );

    expect(html).toContain("bg-accent");
    expect(html).toContain("rounded-control");
    expect(html).toContain("Track URL");
    expect(html).toContain('type="submit"');
  });

  it("renders distinct action button variants for URL and SKU tracking", () => {
    const urlHtml = renderToStaticMarkup(<Button variant="url">Track URL</Button>);
    const skuHtml = renderToStaticMarkup(<Button variant="sku">Track SKU</Button>);

    expect(urlHtml).toContain("bg-accent");
    expect(urlHtml).toContain("hover:bg-accent-strong");
    expect(urlHtml).not.toContain("from-accent");
    expect(skuHtml).toContain("bg-ink");
    expect(skuHtml).not.toBe(urlHtml);
  });

  it("renders text fields with labels, icons, and focus styles", () => {
    const html = renderToStaticMarkup(
      <TextField
        icon={<span aria-hidden="true">#</span>}
        label="SKU"
        name="identifier"
        placeholder="0375784"
      />,
    );

    expect(html).toContain("SKU");
    expect(html).toContain('name="identifier"');
    expect(html).toContain("focus:border-accent");
    expect(html).toContain("placeholder=\"0375784\"");
  });

  it("renders icon actions with reusable styling", () => {
    const iconHtml = renderToStaticMarkup(
      <IconButton title="Delete product" tone="danger" type="button">
        x
      </IconButton>,
    );

    expect(iconHtml).toContain("hover:text-danger");
    expect(iconHtml).toContain('title="Delete product"');
  });
});
