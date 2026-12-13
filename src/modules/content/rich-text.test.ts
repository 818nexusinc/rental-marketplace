import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RichText } from "./rich-text";

describe("RichText", () => {
  it("renders the safe subset and never raw HTML", () => {
    const html = renderToStaticMarkup(createElement(RichText, { text: "## Title\n\nHello **world** [help](/faq) <script>x</script>\n\n- one\n- two\n\n[bad](javascript:alert(1))" }));
    expect(html).toContain("<h2");
    expect(html).toContain("<strong>world</strong>");
    expect(html).toContain('href="/faq"');
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<li>one</li>");
    expect(html).not.toContain('href="javascript');
  });
});
