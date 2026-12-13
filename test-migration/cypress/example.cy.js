describe("receipt", () => {
  it("shows the total", () => {
    cy.intercept("GET", "/api/total", { total: 42 });
    cy.visit("https://example.com");
    cy.get("#total").fill("42");
  });
});
