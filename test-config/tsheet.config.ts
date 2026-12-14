export default {
  testDir: "./tests",
  reporter: "json",
  use: { baseURL: "http://127.0.0.1:43197" },
  webServer: {
    command: "node server.mjs",
    url: "http://127.0.0.1:43197",
    timeout: 10_000,
  },
  projects: [
    { name: "small", use: { viewport: { width: 640, height: 480 } } },
    {
      name: "wide",
      use: {
        viewport: { width: 1024, height: 768 },
        locale: "de-DE",
        userAgent: "tsheet-wide/1.0",
      },
    },
  ],
};
