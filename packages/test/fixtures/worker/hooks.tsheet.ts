import { afterAll, afterEach, beforeAll, beforeEach, describe, test } from "@turbosheet/test";

const events: string[] = [];

describe("parent", () => {
  beforeAll(() => {
    events.push("parent beforeAll");
  });
  beforeEach(() => {
    events.push("parent beforeEach");
  });
  afterEach(() => {
    events.push("parent afterEach");
  });
  afterAll(() => {
    events.push("parent afterAll");
    console.log(`final:${events.join(",")}`);
  });

  describe("child", () => {
    beforeAll(() => {
      events.push("child beforeAll");
    });
    beforeEach(() => {
      events.push("child beforeEach");
    });
    afterEach(() => {
      events.push("child afterEach");
    });
    afterAll(() => {
      events.push("child afterAll");
    });

    test("observes hook order", () => {
      events.push("test");
      console.log(events.join(","));
    });
  });
});
