const routes = require("../../../frontend/src/router/routes");
const { RESERVED_EVENT_URLS } = require("../../lib/constants");

// The page of an event is /events/<url>. The frontend has pages of its own next to it, such as
// /events/new: an event with that URL could not be opened.
describe("Reserved event URLs", () => {
  const fixedSegments = routes
    .map((route) => route.path.split("/"))
    .filter(([, base, segment]) => base === "events" && segment && !segment.startsWith(":"))
    .map((segments) => segments[2]);

  test("should have every fixed page of the frontend", () => {
    expect(fixedSegments).toContain("new");
    // Is a page missing here? Add it to RESERVED_EVENT_URLS in lib/constants.js.
    expect(fixedSegments.filter((segment) => !RESERVED_EVENT_URLS.includes(segment))).toEqual([]);
  });
});
